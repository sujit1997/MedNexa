'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Building2, Download, PlusCircle, Send, ShieldAlert, CheckCircle2 } from 'lucide-react';
import { apiFetch, formatInr, formatIstDate, getStoredUser } from '@/lib/api';

export default function OrganizerPortalPage() {
  const [orgs, setOrgs] = useState<any[]>([]);
  const [conferences, setConferences] = useState<any[]>([]);
  const [overview, setOverview] = useState<any>(null);
  const [selectedConfId, setSelectedConfId] = useState('');
  const [registrations, setRegistrations] = useState<any[]>([]);
  const [reconciliation, setReconciliation] = useState<any>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [loading, setLoading] = useState(true);

  // Forms
  const [showOrgForm, setShowOrgForm] = useState(false);
  const [orgForm, setOrgForm] = useState({
    name: '',
    type: 'ASSOCIATION',
    addressLine1: '',
    city: '',
    state: '',
    pincode: '',
    authorizedRepName: '',
    authorizedRepDesignation: '',
    authorizedRepEmail: '',
    authorizedRepMobile: '',
    gstin: '',
  });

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
    venueName: '',
    startsAt: '2027-05-15T09:00:00+05:30',
    endsAt: '2027-05-16T18:00:00+05:30',
    registrationOpensAt: '2026-12-01T00:00:00+05:30',
    registrationClosesAt: '2027-05-14T23:59:00+05:30',
    refundPolicyText: '80% refund up to 72 hours before event start.',
    cancellationDeadlineHours: 72,
    cmeAuthorized: false,
  });

  const loadAll = useCallback(async () => {
    setLoading(true);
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
      if (myConfs.length > 0 && !selectedConfId) {
        setSelectedConfId(myConfs[0].id);
      }
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [selectedConfId]);

  useEffect(() => {
    if (!getStoredUser()) {
      setLoading(false);
      setError('Please sign in as an Organizer Admin to access the Organizer CRM.');
      return;
    }
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!selectedConfId) return;
    Promise.all([
      apiFetch(`/registrations/conference/${selectedConfId}`),
      apiFetch(`/payments/conference/${selectedConfId}/reconciliation`),
    ])
      .then(([regs, recon]) => {
        setRegistrations(regs);
        setReconciliation(recon);
      })
      .catch(() => {});
  }, [selectedConfId]);

  const createOrg = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    try {
      await apiFetch('/organizations', { method: 'POST', body: JSON.stringify(orgForm) });
      setShowOrgForm(false);
      setMessage('Organization submitted for Super Admin verification.');
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const createConference = async (e: React.FormEvent) => {
    e.preventDefault();
    if (orgs.length === 0) return;
    setError('');
    try {
      const created = await apiFetch(`/conferences/organization/${orgs[0].id}`, {
        method: 'POST',
        body: JSON.stringify(confForm),
      });
      // Create a default Delegate ticket category so it's immediately ready for review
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
      setMessage(`Conference "${created.title}" created in DRAFT state with default Delegate ticket.`);
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const submitConf = async (id: string) => {
    setError('');
    try {
      await apiFetch(`/conferences/${id}/submit`, { method: 'POST' });
      setMessage('Conference submitted for Super Admin approval.');
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const publishConf = async (id: string) => {
    setError('');
    try {
      await apiFetch(`/conferences/${id}/publish`, { method: 'POST' });
      setMessage('Conference is now PUBLISHED on the public website!');
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const reviewRefund = async (refundId: string, decision: 'APPROVED' | 'REJECTED') => {
    try {
      await apiFetch(`/payments/refunds/${refundId}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ decision }),
      });
      setMessage(`Refund ${decision.toLowerCase()}.`);
      await loadAll();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const exportCsv = async () => {
    if (!selectedConfId) return;
    const csv = await apiFetch<string>(`/registrations/conference/${selectedConfId}/export`);
    const blob = new Blob([csv], { type: 'text/csv' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `registrations-${selectedConfId}.csv`;
    a.click();
  };

  const activeOrg = orgs[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Organizer CRM</h1>
          <p className="text-sm text-slate-600">
            Onboard your medical organization, publish approved conferences, and track registrations &amp; GST settlements.
          </p>
        </div>
        <div className="flex gap-2">
          {orgs.length === 0 && (
            <button
              onClick={() => setShowOrgForm(!showOrgForm)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white"
            >
              <Building2 className="h-3.5 w-3.5" /> Onboard Organization
            </button>
          )}
          {activeOrg && (
            <button
              onClick={() => setShowConfForm(!showConfForm)}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-700"
            >
              <PlusCircle className="h-3.5 w-3.5" /> Create Conference
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-800">
          {error}{' '}
          {!getStoredUser() && (
            <Link href="/login" className="font-semibold underline">
              Login
            </Link>
          )}
        </div>
      )}
      {message && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
          {message}
        </div>
      )}

      {/* Organization Verification Status Banner (Workflow A) */}
      {activeOrg && (
        <div
          className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 ${
            activeOrg.verificationStatus === 'VERIFIED'
              ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
              : 'border-amber-200 bg-amber-50 text-amber-900'
          }`}
        >
          <div className="flex items-center gap-3">
            {activeOrg.verificationStatus === 'VERIFIED' ? (
              <CheckCircle2 className="h-5 w-5 text-emerald-600" />
            ) : (
              <ShieldAlert className="h-5 w-5 text-amber-600" />
            )}
            <div>
              <div className="text-sm font-bold">
                {activeOrg.name} · Verification: {activeOrg.verificationStatus}
              </div>
              <div className="text-xs">
                {activeOrg.verificationStatus === 'VERIFIED'
                  ? 'Organization verified. You can submit and publish medical conferences.'
                  : 'Unverified organizations cannot publish conferences. Super Admin review is pending.'}
              </div>
            </div>
          </div>
          <span className="rounded-full bg-white px-3 py-1 text-xs font-semibold shadow-sm">
            Plan: {activeOrg.subscriptionPlan}
          </span>
        </div>
      )}

      {/* KPI Cards (Section 5 of Roadmap) */}
      {overview && (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {[
            { label: 'Total / Upcoming Events', value: `${overview.totalEvents} / ${overview.upcomingEvents}` },
            { label: 'Paid Registrations', value: `${overview.totalPaidRegistrations} (${overview.registrationsToday} today)` },
            { label: 'Gross Revenue', value: formatInr(overview.grossRevenueInPaise) },
            { label: 'Attendance Rate', value: `${overview.attendanceRatePercent}%` },
          ].map((kpi) => (
            <div key={kpi.label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
              <div className="text-xs font-medium text-slate-500">{kpi.label}</div>
              <div className="mt-1 text-xl font-bold text-slate-900">{kpi.value}</div>
            </div>
          ))}
        </div>
      )}

      {/* Organization Onboarding Form */}
      {showOrgForm && (
        <form onSubmit={createOrg} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">Organization Onboarding (Workflow A)</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input required placeholder="Organization Name" value={orgForm.name} onChange={(e) => setOrgForm({ ...orgForm, name: e.target.value })} className="rounded-lg border p-2 text-sm" />
            <select value={orgForm.type} onChange={(e) => setOrgForm({ ...orgForm, type: e.target.value })} className="rounded-lg border p-2 text-sm">
              <option value="ASSOCIATION">Medical Association</option>
              <option value="HOSPITAL">Hospital</option>
              <option value="MEDICAL_COLLEGE">Medical College</option>
              <option value="EVENT_COMPANY">Event Company</option>
            </select>
            <input required placeholder="Address Line 1" value={orgForm.addressLine1} onChange={(e) => setOrgForm({ ...orgForm, addressLine1: e.target.value })} className="rounded-lg border p-2 text-sm" />
            <input required placeholder="City" value={orgForm.city} onChange={(e) => setOrgForm({ ...orgForm, city: e.target.value })} className="rounded-lg border p-2 text-sm" />
            <input required placeholder="State" value={orgForm.state} onChange={(e) => setOrgForm({ ...orgForm, state: e.target.value })} className="rounded-lg border p-2 text-sm" />
            <input required placeholder="6-digit Pincode" value={orgForm.pincode} onChange={(e) => setOrgForm({ ...orgForm, pincode: e.target.value })} className="rounded-lg border p-2 text-sm" />
            <input required placeholder="Authorized Rep Name" value={orgForm.authorizedRepName} onChange={(e) => setOrgForm({ ...orgForm, authorizedRepName: e.target.value })} className="rounded-lg border p-2 text-sm" />
            <input required placeholder="Rep Designation" value={orgForm.authorizedRepDesignation} onChange={(e) => setOrgForm({ ...orgForm, authorizedRepDesignation: e.target.value })} className="rounded-lg border p-2 text-sm" />
            <input required type="email" placeholder="Rep Email" value={orgForm.authorizedRepEmail} onChange={(e) => setOrgForm({ ...orgForm, authorizedRepEmail: e.target.value })} className="rounded-lg border p-2 text-sm" />
            <input required placeholder="Rep 10-digit Mobile" value={orgForm.authorizedRepMobile} onChange={(e) => setOrgForm({ ...orgForm, authorizedRepMobile: e.target.value })} className="rounded-lg border p-2 text-sm" />
          </div>
          <button type="submit" className="rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white">Submit Organization for Verification</button>
        </form>
      )}

      {/* Create Conference Form */}
      {showConfForm && (
        <form onSubmit={createConference} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-base font-bold text-slate-900">Create New Conference</h2>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input required placeholder="Conference Title" value={confForm.title} onChange={(e) => setConfForm({ ...confForm, title: e.target.value })} className="rounded-lg border p-2 text-sm" />
            <input required placeholder="Specialty (e.g. Cardiology)" value={confForm.specialty} onChange={(e) => setConfForm({ ...confForm, specialty: e.target.value })} className="rounded-lg border p-2 text-sm" />
            <input required placeholder="City" value={confForm.city} onChange={(e) => setConfForm({ ...confForm, city: e.target.value })} className="rounded-lg border p-2 text-sm" />
            <input required placeholder="State" value={confForm.state} onChange={(e) => setConfForm({ ...confForm, state: e.target.value })} className="rounded-lg border p-2 text-sm" />
            <input required placeholder="Short Summary (min 10 chars)" value={confForm.shortDescription} onChange={(e) => setConfForm({ ...confForm, shortDescription: e.target.value })} className="rounded-lg border p-2 text-sm sm:col-span-2" />
            <textarea required rows={3} placeholder="Full Description (min 20 chars)" value={confForm.description} onChange={(e) => setConfForm({ ...confForm, description: e.target.value })} className="rounded-lg border p-2 text-sm sm:col-span-2" />
          </div>
          <button type="submit" className="rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white">Save Draft Conference</button>
        </form>
      )}

      {/* Conferences Table */}
      {!loading && (
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="mb-3 text-base font-bold text-slate-900">Your Conferences</h2>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2 pr-3">Title</th>
                  <th className="py-2 pr-3">City &amp; Dates</th>
                  <th className="py-2 pr-3">Status</th>
                  <th className="py-2 pr-3">Registrations</th>
                  <th className="py-2">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {conferences.map((c) => (
                  <tr key={c.id} className={selectedConfId === c.id ? 'bg-teal-50/40' : ''}>
                    <td className="py-3 pr-3 font-semibold text-slate-900">
                      <button onClick={() => setSelectedConfId(c.id)} className="text-left hover:text-teal-700">
                        {c.title}
                      </button>
                    </td>
                    <td className="py-3 pr-3 text-slate-600">
                      {c.city} · {formatIstDate(c.startsAt)}
                    </td>
                    <td className="py-3 pr-3">
                      <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-slate-800">
                        {c.status}
                      </span>
                    </td>
                    <td className="py-3 pr-3">{c._count?.registrations ?? 0}</td>
                    <td className="flex flex-wrap gap-2 py-3">
                      {c.status === 'DRAFT' && (
                        <button
                          onClick={() => submitConf(c.id)}
                          className="inline-flex items-center gap-1 rounded bg-indigo-600 px-2.5 py-1 font-semibold text-white"
                        >
                          <Send className="h-3 w-3" /> Submit
                        </button>
                      )}
                      {c.status === 'APPROVED' && (
                        <button
                          onClick={() => publishConf(c.id)}
                          className="rounded bg-emerald-600 px-2.5 py-1 font-semibold text-white"
                        >
                          Publish Live
                        </button>
                      )}
                      {c.status === 'PUBLISHED' && (
                        <Link href={`/events/${c.slug}`} className="font-semibold text-teal-700 underline">
                          Public Page
                        </Link>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Selected Conference Registrations & Financial Reconciliation */}
      {selectedConfId && reconciliation && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:col-span-2">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Registrations ({registrations.length})
              </h3>
              <button
                onClick={exportCsv}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Download className="h-3.5 w-3.5" /> Export CSV
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b text-slate-500">
                  <tr>
                    <th className="py-2">Reg #</th>
                    <th className="py-2">Attendee</th>
                    <th className="py-2">Category</th>
                    <th className="py-2">Status</th>
                    <th className="py-2 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {registrations.map((r) => (
                    <tr key={r.id}>
                      <td className="py-2 font-mono">{r.registrationNumber}</td>
                      <td className="py-2">{r.attendees?.[0]?.fullName}</td>
                      <td className="py-2">{r.ticketCategory?.name}</td>
                      <td className="py-2">{r.status}</td>
                      <td className="py-2 text-right font-semibold">{formatInr(r.totalPayableInPaise)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h3 className="text-base font-bold text-slate-900">Financial Reconciliation</h3>
            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-600">Gross Collected</span>
                <span className="font-bold">{formatInr(reconciliation.grossCollectedInPaise)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">GST Collected</span>
                <span>{formatInr(reconciliation.gstCollectedInPaise)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Platform Fees</span>
                <span>{formatInr(reconciliation.platformFeesInPaise)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Gateway Fees</span>
                <span>{formatInr(reconciliation.gatewayFeesInPaise)}</span>
              </div>
              <div className="flex justify-between border-t pt-2 text-sm font-bold text-emerald-700">
                <span>Organizer Net Share</span>
                <span>{formatInr(reconciliation.organizerNetInPaise)}</span>
              </div>
            </div>

            {overview?.pendingRefunds?.length > 0 && (
              <div className="border-t pt-3">
                <div className="mb-2 text-xs font-bold text-amber-800">
                  Pending Refund Requests ({overview.pendingRefunds.length})
                </div>
                {overview.pendingRefunds.map((req: any) => (
                  <div key={req.id} className="mb-2 rounded-lg border bg-amber-50/60 p-2.5 text-xs">
                    <div className="font-semibold">{req.registration.registrationNumber}</div>
                    <div className="text-slate-600">{req.reason}</div>
                    <div className="mt-2 flex gap-2">
                      <button
                        onClick={() => reviewRefund(req.id, 'APPROVED')}
                        className="rounded bg-emerald-600 px-2 py-1 text-[11px] font-semibold text-white"
                      >
                        Approve Refund
                      </button>
                      <button
                        onClick={() => reviewRefund(req.id, 'REJECTED')}
                        className="rounded bg-red-600 px-2 py-1 text-[11px] font-semibold text-white"
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
