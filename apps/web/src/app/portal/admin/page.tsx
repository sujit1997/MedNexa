'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, ShieldCheck, XCircle } from 'lucide-react';
import { apiFetch, formatInr, formatIstDate, getStoredUser } from '@/lib/api';

export default function SuperAdminPage() {
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');

  const loadOverview = useCallback(async () => {
    setError('');
    try {
      const res = await apiFetch('/admin/overview');
      setData(res);
    } catch (e: any) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    if (!getStoredUser()) {
      setError('Please sign in as Super Admin to view the platform governance console.');
      return;
    }
    loadOverview();
  }, [loadOverview]);

  const reviewOrg = async (orgId: string, decision: 'VERIFIED' | 'CORRECTION_REQUESTED' | 'REJECTED') => {
    let reason: string | undefined;
    if (decision !== 'VERIFIED') {
      reason = window.prompt(`Enter reason for ${decision}:`) || undefined;
      if (!reason) return;
    }
    try {
      await apiFetch(`/organizations/${orgId}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ decision, reason }),
      });
      setMessage(`Organization marked ${decision}.`);
      await loadOverview();
    } catch (e: any) {
      setError(e.message);
    }
  };

  const reviewConf = async (confId: string, decision: 'APPROVED' | 'CORRECTION_REQUESTED') => {
    const notes =
      decision === 'CORRECTION_REQUESTED'
        ? window.prompt('Enter correction notes:') || 'Corrections needed'
        : 'Approved for publication';
    try {
      await apiFetch(`/conferences/${confId}/review`, {
        method: 'PATCH',
        body: JSON.stringify({ decision, notes }),
      });
      setMessage(`Conference marked ${decision}.`);
      await loadOverview();
    } catch (e: any) {
      setError(e.message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Super Admin CRM</h1>
        <p className="text-sm text-slate-600">
          Platform governance, organization verification, conference publication approvals, and immutable audit logs.
        </p>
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

          {/* Organization Verification Queue */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-3 flex items-center gap-2 text-base font-bold text-slate-900">
              <ShieldCheck className="h-4 w-4 text-teal-600" /> Organizer Verification Queue
            </h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b text-slate-500">
                  <tr>
                    <th className="py-2">Organization</th>
                    <th className="py-2">Type &amp; City</th>
                    <th className="py-2">GSTIN / PAN</th>
                    <th className="py-2">Status</th>
                    <th className="py-2">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data.organizations.map((org: any) => (
                    <tr key={org.id}>
                      <td className="py-3 font-semibold text-slate-900">{org.name}</td>
                      <td className="py-3 text-slate-600">
                        {org.type} · {org.city}, {org.state}
                      </td>
                      <td className="py-3 font-mono">{org.gstin || 'N/A'}</td>
                      <td className="py-3">
                        <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold">
                          {org.verificationStatus}
                        </span>
                      </td>
                      <td className="flex flex-wrap gap-2 py-3">
                        {org.verificationStatus === 'UNDER_REVIEW' && (
                          <>
                            <button
                              onClick={() => reviewOrg(org.id, 'VERIFIED')}
                              className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1 font-semibold text-white"
                            >
                              <CheckCircle2 className="h-3 w-3" /> Verify
                            </button>
                            <button
                              onClick={() => reviewOrg(org.id, 'CORRECTION_REQUESTED')}
                              className="rounded bg-amber-600 px-2.5 py-1 font-semibold text-white"
                            >
                              Request Correction
                            </button>
                            <button
                              onClick={() => reviewOrg(org.id, 'REJECTED')}
                              className="inline-flex items-center gap-1 rounded bg-red-600 px-2.5 py-1 font-semibold text-white"
                            >
                              <XCircle className="h-3 w-3" /> Reject
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Conference Approval Queue */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-base font-bold text-slate-900">Conference Approval Queue</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b text-slate-500">
                  <tr>
                    <th className="py-2">Conference</th>
                    <th className="py-2">Organizer</th>
                    <th className="py-2">Status</th>
                    <th className="py-2">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {data.conferences.map((c: any) => (
                    <tr key={c.id}>
                      <td className="py-3 font-semibold">{c.title}</td>
                      <td className="py-3">{c.organization.name}</td>
                      <td className="py-3">{c.status}</td>
                      <td className="flex gap-2 py-3">
                        {c.status === 'SUBMITTED' && (
                          <>
                            <button
                              onClick={() => reviewConf(c.id, 'APPROVED')}
                              className="rounded bg-emerald-600 px-2.5 py-1 font-semibold text-white"
                            >
                              Approve
                            </button>
                            <button
                              onClick={() => reviewConf(c.id, 'CORRECTION_REQUESTED')}
                              className="rounded bg-amber-600 px-2.5 py-1 font-semibold text-white"
                            >
                              Return for Correction
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Audit Logs */}
          <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <h2 className="mb-3 text-base font-bold text-slate-900">Recent Audit Logs</h2>
            <div className="space-y-2 text-xs">
              {data.auditLogs.slice(0, 12).map((log: any) => (
                <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
                  <div>
                    <span className="font-mono font-semibold text-teal-800">{log.action}</span> ·{' '}
                    <span className="text-slate-600">
                      {log.entityType} ({log.entityId.slice(0, 8)}…)
                    </span>
                  </div>
                  <div className="text-slate-500">
                    {log.actor?.email || 'system'} · {formatIstDate(log.createdAt)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
