'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Download, LogOut, PlusCircle, Send, ShieldAlert } from 'lucide-react';
import { apiFetch, clearSession, formatInr, formatIstDate, getStoredUser } from '@/lib/api';

export default function OrganizerDashboardPage() {
  const [user, setUser] = useState(getStoredUser());
  const [orgs, setOrgs] = useState<any[]>([]);
  const [conferences, setConferences] = useState<any[]>([]);
  const [overview, setOverview] = useState<any>(null);
  const [selectedConfId, setSelectedConfId] = useState('');
  const [registrations, setRegistrations] = useState<any[]>([]);
  const [reconciliation, setReconciliation] = useState<any>(null);
  const [showConfForm, setShowConfForm] = useState(false);
  const [confForm, setConfForm] = useState({
    title: '',
    shortDescription: '',
    description: '',
    specialty: 'Cardiology',
    category: 'NATIONAL',
    mode: 'HYBRID',
    city: 'Hyderabad',
    state: 'Telangana',
    startsAt: '2027-10-15T09:00:00+05:30',
    endsAt: '2027-10-16T18:00:00+05:30',
    registrationOpensAt: '2026-12-01T00:00:00+05:30',
    registrationClosesAt: '2027-10-14T23:59:00+05:30',
    refundPolicyText: '80% refund up to 72 hours before event start.',
    cancellationDeadlineHours: 72,
    cmeAuthorized: false,
  });
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadAll = useCallback(async () => {
    setError('');
    try {
      const [myOrgs, myConfs, kpis] = await Promise.all([
        apiFetch('/organizations/mine'),
        apiFetch('/conferences/organizer/list'),
        apiFetch('/analytics/organizer'),
      ]);
      setOrgs(myOrgs);
      setConferences(myConfs);
      setOverview(kpis);
      if (myConfs.length > 0 && !selectedConfId) setSelectedConfId(myConfs[0].id);
    } catch (e: any) {
      setError(e.message);
    }
  }, [selectedConfId]);

  useEffect(() => {
    const current = getStoredUser();
    setUser(current);
    if (!current) return;
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!selectedConfId) return;
    Promise.all([
      apiFetch(`/registrations/conference/${selectedConfId}`),
      apiFetch(`/payments/conference/${selectedConfId}/reconciliation`),
    ])
      .then(([r, recon]) => {
        setRegistrations(r);
        setReconciliation(recon);
      })
      .catch(() => {});
  }, [selectedConfId]);

  const createConference = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orgs[0]) return;
    try {
      const created = await apiFetch(`/conferences/organization/${orgs[0].id}`, {
        method: 'POST',
        body: JSON.stringify(confForm),
      });
      await apiFetch(`/conferences/${created.id}/tickets`, {
        method: 'POST',
        body: JSON.stringify({
          name: 'Doctor Delegate',
          attendeeCategory: 'DOCTOR',
          priceInPaise: 350000,
          gstRatePercent: 18,
          seatLimit: 200,
          isWorkshopAddon: false,
          isComplimentary: false,
        }),
      });
      setShowConfForm(false);
      setMessage(`Created draft conference "${created.title}".`);
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const submitConf = async (id: string) => {
    await apiFetch(`/conferences/${id}/submit`, { method: 'POST' });
    setMessage('Conference submitted for Super Admin review.');
    await loadAll();
  };

  const publishConf = async (id: string) => {
    await apiFetch(`/conferences/${id}/publish`, { method: 'POST' });
    setMessage('Conference published live!');
    await loadAll();
  };

  const exportCsv = async () => {
    if (!selectedConfId) return;
    const csv = await apiFetch<string>(`/registrations/conference/${selectedConfId}/export`);
    const blob = new Blob([csv], { type: 'text/csv' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `registrations-${selectedConfId}.csv`;
    a.click();
  };

  if (!user) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
        <h1 className="text-2xl font-bold text-slate-900">MedNexa Organizer Portal</h1>
        <p className="mt-2 text-sm text-slate-600">Sign in to manage organizations, conferences, registrations, and payouts.</p>
        <Link href="/login" className="mt-6 inline-block rounded-lg bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700">
          Organizer Sign In
        </Link>
      </div>
    );
  }

  const activeOrg = orgs[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-gradient-to-r from-indigo-700 to-slate-900 p-6 text-white shadow">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-indigo-200">Organizer Workspace</p>
          <h1 className="mt-1 text-2xl font-bold">{user.fullName}</h1>
          <p className="text-xs text-indigo-100">{user.email}</p>
        </div>
        <div className="flex gap-2">
          {activeOrg && (
            <button onClick={() => setShowConfForm(!showConfForm)} className="inline-flex items-center gap-1.5 rounded-lg bg-white/15 px-4 py-2 text-xs font-semibold text-white hover:bg-white/25">
              <PlusCircle className="h-3.5 w-3.5" /> Create Conference
            </button>
          )}
          <button
            onClick={() => {
              clearSession();
              setUser(null);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-slate-900"
          >
            <LogOut className="h-3.5 w-3.5" /> Logout
          </button>
        </div>
      </div>

      {error && <div className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</div>}
      {message && <div className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">{message}</div>}

      {activeOrg && (
        <div className={`flex items-center gap-3 rounded-xl border p-4 text-sm ${activeOrg.verificationStatus === 'VERIFIED' ? 'border-emerald-200 bg-emerald-50 text-emerald-900' : 'border-amber-200 bg-amber-50 text-amber-900'}`}>
          {activeOrg.verificationStatus === 'VERIFIED' ? <CheckCircle2 className="h-5 w-5 text-emerald-600" /> : <ShieldAlert className="h-5 w-5 text-amber-600" />}
          <span><strong>{activeOrg.name}</strong> · Verification: {activeOrg.verificationStatus} · Plan: {activeOrg.subscriptionPlan}</span>
        </div>
      )}

      {overview && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {[
            { label: 'Total / Upcoming', value: `${overview.totalEvents} / ${overview.upcomingEvents}` },
            { label: 'Paid Registrations', value: `${overview.totalPaidRegistrations}` },
            { label: 'Gross Revenue', value: formatInr(overview.grossRevenueInPaise) },
            { label: 'Attendance Rate', value: `${overview.attendanceRatePercent}%` },
          ].map((k) => (
            <div key={k.label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs text-slate-500">{k.label}</div>
              <div className="mt-1 text-xl font-bold text-slate-900">{k.value}</div>
            </div>
          ))}
        </div>
      )}

      {showConfForm && (
        <form onSubmit={createConference} className="space-y-3 rounded-2xl border bg-white p-6 shadow-sm">
          <h2 className="text-base font-bold">New Conference Draft</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input required placeholder="Conference Title" value={confForm.title} onChange={(e) => setConfForm({ ...confForm, title: e.target.value })} className="rounded-lg border p-2 text-sm" />
            <input required placeholder="Specialty" value={confForm.specialty} onChange={(e) => setConfForm({ ...confForm, specialty: e.target.value })} className="rounded-lg border p-2 text-sm" />
            <input required placeholder="City" value={confForm.city} onChange={(e) => setConfForm({ ...confForm, city: e.target.value })} className="rounded-lg border p-2 text-sm" />
            <input required placeholder="State" value={confForm.state} onChange={(e) => setConfForm({ ...confForm, state: e.target.value })} className="rounded-lg border p-2 text-sm" />
            <input required placeholder="Short Summary" value={confForm.shortDescription} onChange={(e) => setConfForm({ ...confForm, shortDescription: e.target.value })} className="rounded-lg border p-2 text-sm sm:col-span-2" />
            <textarea required rows={3} placeholder="Full Description" value={confForm.description} onChange={(e) => setConfForm({ ...confForm, description: e.target.value })} className="rounded-lg border p-2 text-sm sm:col-span-2" />
          </div>
          <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white">Save Draft</button>
        </form>
      )}

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm overflow-x-auto">
        <h2 className="mb-3 text-base font-bold">Conferences ({conferences.length})</h2>
        <table className="w-full text-left text-xs">
          <thead className="border-b text-slate-500">
            <tr>
              <th className="py-2 pr-3">Title</th>
              <th className="py-2 pr-3">City &amp; Dates</th>
              <th className="py-2 pr-3">Status</th>
              <th className="py-2 pr-3">Regs</th>
              <th className="py-2">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {conferences.map((c) => (
              <tr key={c.id} className={selectedConfId === c.id ? 'bg-indigo-50/40' : ''}>
                <td className="py-3 pr-3 font-semibold">
                  <button onClick={() => setSelectedConfId(c.id)} className="text-left hover:text-indigo-700">{c.title}</button>
                </td>
                <td className="py-3 pr-3 text-slate-600">{c.city} · {formatIstDate(c.startsAt)}</td>
                <td className="py-3 pr-3"><span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold">{c.status}</span></td>
                <td className="py-3 pr-3">{c._count?.registrations ?? 0}</td>
                <td className="py-3 flex gap-2">
                  {c.status === 'DRAFT' && <button onClick={() => submitConf(c.id)} className="inline-flex items-center gap-1 rounded bg-indigo-600 px-2.5 py-1 text-white font-semibold"><Send className="h-3 w-3" /> Submit</button>}
                  {c.status === 'APPROVED' && <button onClick={() => publishConf(c.id)} className="rounded bg-emerald-600 px-2.5 py-1 text-white font-semibold">Publish</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {reconciliation && (
        <div className="grid grid-cols-1 gap-5 lg:grid-cols-3">
          <div className="rounded-2xl border bg-white p-5 shadow-sm lg:col-span-2">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-bold">Registrations ({registrations.length})</h3>
              <button onClick={exportCsv} className="inline-flex items-center gap-1 rounded-lg border px-3 py-1.5 text-xs font-semibold"><Download className="h-3.5 w-3.5" /> CSV</button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b text-slate-500"><tr><th className="py-2">Reg #</th><th className="py-2">Attendee</th><th className="py-2">Status</th><th className="py-2 text-right">Amount</th></tr></thead>
                <tbody className="divide-y">
                  {registrations.map((r) => (
                    <tr key={r.id}><td className="py-2 font-mono">{r.registrationNumber}</td><td className="py-2">{r.attendees?.[0]?.fullName}</td><td className="py-2">{r.status}</td><td className="py-2 text-right font-semibold">{formatInr(r.totalPayableInPaise)}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
          <div className="rounded-2xl border bg-white p-5 shadow-sm space-y-2 text-xs">
            <h3 className="text-base font-bold text-slate-900">Financial Reconciliation</h3>
            <div className="flex justify-between"><span>Gross</span><strong>{formatInr(reconciliation.grossCollectedInPaise)}</strong></div>
            <div className="flex justify-between"><span>GST</span><span>{formatInr(reconciliation.gstCollectedInPaise)}</span></div>
            <div className="flex justify-between"><span>Platform Fee</span><span>{formatInr(reconciliation.platformFeesInPaise)}</span></div>
            <div className="flex justify-between border-t pt-2 text-sm font-bold text-emerald-700"><span>Net Share</span><span>{formatInr(reconciliation.organizerNetInPaise)}</span></div>
          </div>
        </div>
      )}
    </div>
  );
}
