'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, LogOut, ShieldCheck, XCircle } from 'lucide-react';
import { apiFetch, clearSession, formatInr, formatIstDate, getStoredUser } from '@/lib/api';

export default function AdminDashboardPage() {
  const [user, setUser] = useState(getStoredUser());
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadOverview = useCallback(async () => {
    setError('');
    try {
      setData(await apiFetch('/admin/overview'));
    } catch (e: any) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    const current = getStoredUser();
    setUser(current);
    if (!current) return;
    loadOverview();
  }, [loadOverview]);

  const reviewOrg = async (orgId: string, decision: 'VERIFIED' | 'CORRECTION_REQUESTED' | 'REJECTED') => {
    let reason: string | undefined;
    if (decision !== 'VERIFIED') {
      reason = window.prompt(`Reason for ${decision}:`) || undefined;
      if (!reason) return;
    }
    await apiFetch(`/organizations/${orgId}/review`, {
      method: 'PATCH',
      body: JSON.stringify({ decision, reason }),
    });
    setMessage(`Organization marked ${decision}.`);
    await loadOverview();
  };

  const reviewConf = async (confId: string, decision: 'APPROVED' | 'CORRECTION_REQUESTED') => {
    const notes =
      decision === 'CORRECTION_REQUESTED'
        ? window.prompt('Correction notes:') || 'Corrections required'
        : 'Approved for publication';
    await apiFetch(`/conferences/${confId}/review`, {
      method: 'PATCH',
      body: JSON.stringify({ decision, notes }),
    });
    setMessage(`Conference marked ${decision}.`);
    await loadOverview();
  };

  if (!user) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
        <h1 className="text-2xl font-bold text-slate-900">MedNexa Super Admin Portal</h1>
        <p className="mt-2 text-sm text-slate-600">Sign in to govern organizations, conference approvals, and audit trails.</p>
        <Link href="/login" className="mt-6 inline-block rounded-lg bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-800">
          Admin Sign In
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-gradient-to-r from-slate-900 to-slate-800 p-6 text-white shadow">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-amber-300">Platform Governance</p>
          <h1 className="mt-1 text-2xl font-bold">{user.fullName}</h1>
          <p className="text-xs text-slate-300">{user.email}</p>
        </div>
        <button
          onClick={() => {
            clearSession();
            setUser(null);
            setData(null);
          }}
          className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-slate-900"
        >
          <LogOut className="h-3.5 w-3.5" /> Logout
        </button>
      </div>

      {error && <div className="rounded-xl bg-red-50 p-4 text-sm text-red-700">{error}</div>}
      {message && <div className="rounded-xl bg-emerald-50 p-4 text-sm text-emerald-800">{message}</div>}

      {data && (
        <>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
            {[
              { label: 'Users', value: data.kpis.totalUsers },
              { label: 'Organizations', value: data.kpis.totalOrganizations },
              { label: 'Conferences', value: data.kpis.totalConferences },
              { label: 'Gross GMV', value: formatInr(data.kpis.totalGmvInPaise) },
              { label: 'Platform Fees', value: formatInr(data.kpis.platformRevenueInPaise) },
            ].map((k) => (
              <div key={k.label} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="text-xs text-slate-500">{k.label}</div>
                <div className="mt-1 text-lg font-bold text-slate-900">{k.value}</div>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border bg-white p-5 shadow-sm overflow-x-auto">
            <h2 className="mb-3 flex items-center gap-2 text-base font-bold">
              <ShieldCheck className="h-4 w-4 text-teal-600" /> Organization Verification Queue
            </h2>
            <table className="w-full text-left text-xs">
              <thead className="border-b text-slate-500">
                <tr><th className="py-2">Organization</th><th className="py-2">Type &amp; City</th><th className="py-2">GSTIN</th><th className="py-2">Status</th><th className="py-2">Actions</th></tr>
              </thead>
              <tbody className="divide-y">
                {data.organizations.map((org: any) => (
                  <tr key={org.id}>
                    <td className="py-3 font-semibold">{org.name}</td>
                    <td className="py-3 text-slate-600">{org.type} · {org.city}, {org.state}</td>
                    <td className="py-3 font-mono">{org.gstin || 'N/A'}</td>
                    <td className="py-3"><span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold">{org.verificationStatus}</span></td>
                    <td className="py-3 flex gap-2">
                      {org.verificationStatus === 'UNDER_REVIEW' && (
                        <>
                          <button onClick={() => reviewOrg(org.id, 'VERIFIED')} className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 text-white font-semibold"><CheckCircle2 className="h-3 w-3" /> Verify</button>
                          <button onClick={() => reviewOrg(org.id, 'REJECTED')} className="inline-flex items-center gap-1 rounded bg-red-600 px-2.5 py-1 text-white font-semibold"><XCircle className="h-3 w-3" /> Reject</button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-2xl border bg-white p-5 shadow-sm overflow-x-auto">
            <h2 className="mb-3 text-base font-bold">Conference Approval Queue</h2>
            <table className="w-full text-left text-xs">
              <thead className="border-b text-slate-500">
                <tr><th className="py-2">Conference</th><th className="py-2">Organizer</th><th className="py-2">Status</th><th className="py-2">Actions</th></tr>
              </thead>
              <tbody className="divide-y">
                {data.conferences.map((c: any) => (
                  <tr key={c.id}>
                    <td className="py-3 font-semibold">{c.title}</td>
                    <td className="py-3">{c.organization.name}</td>
                    <td className="py-3"><span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold">{c.status}</span></td>
                    <td className="py-3 flex gap-2">
                      {c.status === 'SUBMITTED' && (
                        <>
                          <button onClick={() => reviewConf(c.id, 'APPROVED')} className="rounded bg-emerald-600 px-2.5 py-1 text-white font-semibold">Approve</button>
                          <button onClick={() => reviewConf(c.id, 'CORRECTION_REQUESTED')} className="rounded bg-amber-600 px-2.5 py-1 text-white font-semibold">Return</button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="rounded-2xl border bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-base font-bold">Audit Logs</h2>
            <div className="space-y-2 text-xs">
              {data.auditLogs.slice(0, 12).map((log: any) => (
                <div key={log.id} className="flex flex-wrap justify-between border-b pb-2">
                  <span><strong className="font-mono text-slate-900">{log.action}</strong> · {log.entityType}</span>
                  <span className="text-slate-500">{log.actor?.email || 'system'} · {formatIstDate(log.createdAt)}</span>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
