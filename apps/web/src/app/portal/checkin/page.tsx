'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { AlertTriangle, CheckCircle2, QrCode, Search, XCircle } from 'lucide-react';
import { apiFetch, formatIstDate, getStoredUser } from '@/lib/api';

export default function CheckinPortalPage() {
  const [conferences, setConferences] = useState<any[]>([]);
  const [selectedConfId, setSelectedConfId] = useState('');
  const [counterName, setCounterName] = useState('Desk A — Main Hall');
  const [qrInput, setQrInput] = useState('');
  const [scanResult, setScanResult] = useState<any>(null);
  const [dashboard, setDashboard] = useState<any>(null);
  const [lookupQuery, setLookupQuery] = useState('');
  const [lookupResults, setLookupResults] = useState<any[]>([]);
  const [error, setError] = useState('');

  const loadDashboard = useCallback(async (confId: string) => {
    if (!confId) return;
    try {
      const dash = await apiFetch(`/checkin/conference/${confId}/dashboard`);
      setDashboard(dash);
    } catch (e: any) {
      setError(e.message);
    }
  }, []);

  useEffect(() => {
    if (!getStoredUser()) {
      setError('Please sign in as Check-in Staff or Organizer to operate the check-in desk.');
      return;
    }
    apiFetch('/checkin/assigned-conferences')
      .then((list) => {
        setConferences(list);
        if (list.length > 0) {
          setSelectedConfId(list[0].id);
          loadDashboard(list[0].id);
        }
      })
      .catch((e) => setError(e.message));
  }, [loadDashboard]);

  const handleScan = async (tokenOverride?: string) => {
    const token = (tokenOverride ?? qrInput).trim();
    if (!selectedConfId || !token) return;
    setError('');
    try {
      const res = await apiFetch('/checkin/scan', {
        method: 'POST',
        body: JSON.stringify({
          conferenceId: selectedConfId,
          qrOrTicket: token,
          counterName,
        }),
      });
      setScanResult(res);
      if (!tokenOverride) setQrInput('');
      await loadDashboard(selectedConfId);
    } catch (e: any) {
      setError(e.message);
    }
  };

  const handleLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedConfId) return;
    try {
      const rows = await apiFetch(
        `/checkin/conference/${selectedConfId}/lookup?q=${encodeURIComponent(lookupQuery)}`,
      );
      setLookupResults(rows);
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Event-Day QR Check-in Desk</h1>
        <p className="text-sm text-slate-600">
          Validate QR passes, prevent duplicate counter scans, and monitor live conference attendance.
        </p>
      </div>

      {error && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          {error}{' '}
          {!getStoredUser() && (
            <Link href="/login" className="font-semibold underline">
              Login
            </Link>
          )}
        </div>
      )}

      {conferences.length > 0 && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          {/* Scanner & Manual Lookup */}
          <div className="space-y-5 lg:col-span-2">
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Active Conference
                  </label>
                  <select
                    value={selectedConfId}
                    onChange={(e) => {
                      setSelectedConfId(e.target.value);
                      loadDashboard(e.target.value);
                    }}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  >
                    {conferences.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.title} ({c.city})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-slate-700">
                    Counter Name
                  </label>
                  <input
                    value={counterName}
                    onChange={(e) => setCounterName(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
                  />
                </div>
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  handleScan();
                }}
                className="mt-4 flex gap-2"
              >
                <div className="relative flex-1">
                  <QrCode className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    value={qrInput}
                    onChange={(e) => setQrInput(e.target.value)}
                    placeholder="Scan QR token (MNX-...) or enter Ticket Number (TKT-...)"
                    className="w-full rounded-lg border border-slate-300 py-2 pl-9 pr-3 font-mono text-sm focus:border-teal-600 focus:outline-none"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-lg bg-teal-600 px-5 py-2 text-sm font-semibold text-white hover:bg-teal-700"
                >
                  Validate &amp; Check In
                </button>
              </form>

              {scanResult && (
                <div
                  className={`mt-4 flex items-start gap-3 rounded-xl border p-4 ${
                    scanResult.valid
                      ? 'border-emerald-300 bg-emerald-50 text-emerald-900'
                      : scanResult.result === 'DUPLICATE_SCAN'
                        ? 'border-amber-300 bg-amber-50 text-amber-900'
                        : 'border-red-300 bg-red-50 text-red-900'
                  }`}
                >
                  {scanResult.valid ? (
                    <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-emerald-600" />
                  ) : scanResult.result === 'DUPLICATE_SCAN' ? (
                    <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
                  ) : (
                    <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
                  )}
                  <div className="text-sm">
                    <div className="font-bold">
                      {scanResult.result}: {scanResult.message}
                    </div>
                    {scanResult.attendee && (
                      <div className="mt-1 text-xs">
                        Attendee: <strong>{scanResult.attendee.fullName}</strong> (
                        {scanResult.attendee.category}) · Ticket {scanResult.ticketNumber} ·{' '}
                        {scanResult.ticketCategory}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Manual Attendee Lookup */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <h2 className="text-base font-bold text-slate-900">Manual Attendee Lookup</h2>
              <form onSubmit={handleLookup} className="mt-3 flex gap-2">
                <div className="relative flex-1">
                  <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
                  <input
                    value={lookupQuery}
                    onChange={(e) => setLookupQuery(e.target.value)}
                    placeholder="Search by doctor name, email, mobile, or TKT-..."
                    className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="rounded-lg border border-slate-300 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  Lookup
                </button>
              </form>

              {lookupResults.length > 0 && (
                <div className="mt-4 divide-y rounded-xl border border-slate-200">
                  {lookupResults.map((t) => (
                    <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-xs">
                      <div>
                        <div className="font-semibold text-slate-900">
                          {t.attendee.fullName} ({t.ticketNumber})
                        </div>
                        <div className="text-slate-500">
                          {t.attendee.email} · {t.registration.ticketCategory.name} · Status:{' '}
                          <strong>{t.status}</strong>
                        </div>
                      </div>
                      <button
                        onClick={() => handleScan(t.qrToken)}
                        className="rounded-lg bg-teal-600 px-3 py-1.5 font-semibold text-white hover:bg-teal-700"
                      >
                        Check In Now
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Live Attendance Dashboard */}
          <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="text-base font-bold text-slate-900">Live Attendance</h2>
            {dashboard ? (
              <>
                <div className="rounded-xl bg-teal-50 p-4">
                  <div className="text-xs font-semibold text-teal-800">Checked In</div>
                  <div className="mt-1 text-3xl font-bold text-teal-900">
                    {dashboard.checkedInCount} / {dashboard.totalValidTickets}
                  </div>
                  <div className="mt-1 text-xs text-teal-700">
                    {dashboard.attendanceRatePercent}% attendance rate
                  </div>
                </div>

                <div>
                  <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                    Recent Scans
                  </h3>
                  <div className="space-y-2">
                    {dashboard.recentScans.map((s: any) => (
                      <div key={s.id} className="rounded-lg border border-slate-100 p-2.5 text-xs">
                        <div className="flex items-center justify-between">
                          <span className="font-semibold">{s.ticket?.attendee?.fullName || s.scannedToken}</span>
                          <span
                            className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${
                              s.result === 'SUCCESS'
                                ? 'bg-emerald-100 text-emerald-800'
                                : 'bg-amber-100 text-amber-800'
                            }`}
                          >
                            {s.result}
                          </span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-500">
                          {s.counterName} · {formatIstDate(s.scannedAt)}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </>
            ) : (
              <div className="text-xs text-slate-500">Select a conference to view live stats.</div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
