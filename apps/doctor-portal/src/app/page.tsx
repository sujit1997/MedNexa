'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { LogOut, QrCode, Receipt, RefreshCw } from 'lucide-react';
import { apiFetch, clearSession, formatInr, formatIstDate, getStoredUser } from '@/lib/api';

export default function DoctorHomePage() {
  const [user, setUser] = useState(getStoredUser());
  const [registrations, setRegistrations] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [qrModal, setQrModal] = useState<any>(null);

  const loadData = async () => {
    setLoading(true);
    setError('');
    try {
      setRegistrations(await apiFetch('/registrations/mine'));
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const current = getStoredUser();
    setUser(current);
    if (!current) {
      setLoading(false);
      return;
    }
    loadData();
  }, []);

  const openQr = async (ticketId: string) => {
    try {
      setQrModal(await apiFetch(`/registrations/tickets/${ticketId}/qr`));
    } catch (e: any) {
      setError(e.message);
    }
  };

  const retryPayment = async (registrationId: string) => {
    try {
      const order = await apiFetch(`/payments/orders/${registrationId}/retry`, { method: 'POST' });
      await apiFetch('/payments/simulate', {
        method: 'POST',
        body: JSON.stringify({ providerOrderId: order.providerOrderId, outcome: 'SUCCESS' }),
      });
      await loadData();
    } catch (e: any) {
      setError(e.message);
    }
  };

  if (!user) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-sm">
        <h1 className="text-2xl font-bold text-slate-900">MedNexa Doctor Portal</h1>
        <p className="mt-2 text-sm text-slate-600">
          Sign in to access your confirmed registrations, QR entry passes, and GST invoices.
        </p>
        <div className="mt-6 flex justify-center gap-3">
          <Link href="/login" className="rounded-lg bg-teal-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-700">
            Doctor Sign In
          </Link>
          <Link href="/discover" className="rounded-lg border border-slate-300 px-5 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
            Browse Conferences
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-gradient-to-r from-teal-700 to-slate-900 p-6 text-white shadow">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-teal-200">Doctor Workspace</p>
          <h1 className="mt-1 text-2xl font-bold">{user.fullName}</h1>
          <p className="text-xs text-teal-100">{user.email}</p>
        </div>
        <div className="flex gap-2">
          <Link href="/discover" className="rounded-lg bg-white/15 px-4 py-2 text-xs font-semibold text-white hover:bg-white/25">
            Discover Events
          </Link>
          <button
            onClick={() => {
              clearSession();
              setUser(null);
              setRegistrations([]);
            }}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white px-4 py-2 text-xs font-semibold text-slate-900"
          >
            <LogOut className="h-3.5 w-3.5" /> Logout
          </button>
        </div>
      </div>

      {error && <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">{error}</div>}

      {loading ? (
        <div className="py-12 text-center text-sm text-slate-500">Loading your registrations...</div>
      ) : registrations.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-600">
          No registrations found yet. <Link href="/discover" className="font-semibold text-teal-700 underline">Browse published conferences</Link>.
        </div>
      ) : (
        <div className="space-y-4">
          {registrations.map((reg) => (
            <div key={reg.id} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">{reg.registrationNumber}</span>
                    <span className="rounded-full bg-emerald-50 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">{reg.status}</span>
                  </div>
                  <h2 className="mt-2 text-lg font-bold text-slate-900">{reg.conference.title}</h2>
                  <p className="mt-1 text-xs text-slate-600">
                    {formatIstDate(reg.conference.startsAt)} · {reg.conference.city} · {reg.ticketCategory.name} ({reg.quantity}x)
                  </p>
                </div>
                <div className="text-right">
                  <div className="text-lg font-bold text-slate-900">{formatInr(reg.totalPayableInPaise)}</div>
                  {reg.invoice && (
                    <div className="mt-1 flex items-center justify-end gap-1 text-xs text-slate-500">
                      <Receipt className="h-3.5 w-3.5" /> {reg.invoice.invoiceNumber}
                    </div>
                  )}
                </div>
              </div>
              <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-100 pt-4">
                {reg.tickets.map((t: any) => (
                  <button
                    key={t.id}
                    onClick={() => openQr(t.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
                  >
                    <QrCode className="h-3.5 w-3.5" /> QR Ticket ({t.ticketNumber})
                  </button>
                ))}
                {reg.status === 'PENDING_PAYMENT' && (
                  <button
                    onClick={() => retryPayment(reg.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Complete Payment
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {qrModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-xl">
            <div className="text-xs font-semibold uppercase tracking-wider text-teal-700">MedNexa Entry Pass</div>
            <h3 className="mt-1 text-base font-bold text-slate-900">{qrModal.conferenceTitle}</h3>
            <p className="text-xs text-slate-600">{qrModal.attendeeName}</p>
            <img src={qrModal.qrDataUrl} alt={qrModal.ticketNumber} className="mx-auto my-4 h-52 w-52 rounded-xl border p-2" />
            <div className="rounded-lg bg-slate-50 p-2 font-mono text-xs text-slate-700">{qrModal.ticketNumber}</div>
            <button onClick={() => setQrModal(null)} className="mt-4 w-full rounded-lg bg-slate-900 py-2 text-xs font-semibold text-white">
              Close Pass
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
