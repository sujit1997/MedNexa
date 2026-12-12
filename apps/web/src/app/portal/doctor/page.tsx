'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { QrCode, Receipt, RefreshCw } from 'lucide-react';
import { apiFetch, formatInr, formatIstDate, getStoredUser } from '@/lib/api';

interface RegistrationItem {
  id: string;
  registrationNumber: string;
  status: string;
  quantity: number;
  totalPayableInPaise: number;
  conference: {
    id: string;
    title: string;
    slug: string;
    city: string;
    startsAt: string;
    venueName?: string;
    cmeAuthorized: boolean;
  };
  ticketCategory: { name: string };
  tickets: {
    id: string;
    ticketNumber: string;
    qrToken: string;
    status: string;
  }[];
  invoice?: {
    invoiceNumber: string;
    taxableAmountInPaise: number;
    gstAmountInPaise: number;
    totalAmountInPaise: number;
  };
  paymentOrders: { providerOrderId: string; status: string }[];
}

export default function DoctorPortalPage() {
  const [registrations, setRegistrations] = useState<RegistrationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [qrModal, setQrModal] = useState<{
    ticketNumber: string;
    qrToken: string;
    qrDataUrl: string;
    conferenceTitle: string;
    attendeeName: string;
  } | null>(null);

  const loadData = async () => {
    setLoading(true);
    try {
      const data = await apiFetch<RegistrationItem[]>('/registrations/mine');
      setRegistrations(data);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!getStoredUser()) {
      setLoading(false);
      setError('Please sign in to view your Doctor Portal.');
      return;
    }
    loadData();
  }, []);

  const openQr = async (ticketId: string) => {
    try {
      const res = await apiFetch(`/registrations/tickets/${ticketId}/qr`);
      setQrModal(res);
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

  const requestRefund = async (registrationId: string) => {
    const reason = window.prompt('Enter cancellation / refund reason:');
    if (!reason) return;
    try {
      await apiFetch(`/registrations/${registrationId}/refund-request`, {
        method: 'POST',
        body: JSON.stringify({ reason }),
      });
      await loadData();
    } catch (e: any) {
      setError(e.message);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Doctor &amp; Attendee Portal</h1>
          <p className="text-sm text-slate-600">
            Manage conference registrations, digital QR passes, GST invoices, and cancellations.
          </p>
        </div>
        <Link
          href="/"
          className="rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700"
        >
          Discover More Conferences
        </Link>
      </div>

      {error && (
        <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
          {error}{' '}
          {!getStoredUser() && (
            <Link href="/login" className="font-semibold underline">
              Go to Login
            </Link>
          )}
        </div>
      )}

      {loading ? (
        <div className="py-12 text-center text-slate-500">Loading registrations...</div>
      ) : registrations.length === 0 && !error ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-600">
          You have not registered for any conferences yet.
        </div>
      ) : (
        <div className="space-y-4">
          {registrations.map((reg) => (
            <div
              key={reg.id}
              className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
            >
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded bg-slate-100 px-2 py-0.5 font-mono text-xs text-slate-700">
                      {reg.registrationNumber}
                    </span>
                    <span
                      className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                        reg.status === 'CONFIRMED'
                          ? 'bg-emerald-50 text-emerald-700'
                          : reg.status === 'PENDING_PAYMENT'
                            ? 'bg-amber-50 text-amber-700'
                            : 'bg-slate-100 text-slate-700'
                      }`}
                    >
                      {reg.status}
                    </span>
                  </div>
                  <Link
                    href={`/events/${reg.conference.slug}`}
                    className="mt-2 block text-lg font-bold text-slate-900 hover:text-teal-700"
                  >
                    {reg.conference.title}
                  </Link>
                  <div className="mt-1 text-xs text-slate-600">
                    {formatIstDate(reg.conference.startsAt)} · {reg.conference.city} ·{' '}
                    {reg.ticketCategory.name} ({reg.quantity}x)
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-lg font-bold text-slate-900">
                    {formatInr(reg.totalPayableInPaise)}
                  </div>
                  {reg.invoice && (
                    <div className="mt-1 flex items-center justify-end gap-1 text-xs text-slate-500">
                      <Receipt className="h-3.5 w-3.5" /> {reg.invoice.invoiceNumber}
                    </div>
                  )}
                </div>
              </div>

              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4">
                {reg.tickets.map((t) => (
                  <button
                    key={t.id}
                    onClick={() => openQr(t.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-700"
                  >
                    <QrCode className="h-3.5 w-3.5" />
                    QR Ticket ({t.ticketNumber}) · {t.status}
                  </button>
                ))}

                {reg.status === 'PENDING_PAYMENT' && (
                  <button
                    onClick={() => retryPayment(reg.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-700"
                  >
                    <RefreshCw className="h-3.5 w-3.5" /> Complete Payment Now
                  </button>
                )}

                {reg.status === 'CONFIRMED' && (
                  <button
                    onClick={() => requestRefund(reg.id)}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Request Cancellation &amp; Refund
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* QR Pass Modal */}
      {qrModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-white p-6 text-center shadow-xl">
            <div className="text-xs font-semibold uppercase tracking-wider text-teal-700">
              MedNexa Entry Pass
            </div>
            <h3 className="mt-1 text-base font-bold text-slate-900">{qrModal.conferenceTitle}</h3>
            <p className="text-xs text-slate-600">{qrModal.attendeeName}</p>
            <img
              src={qrModal.qrDataUrl}
              alt={qrModal.ticketNumber}
              className="mx-auto my-4 h-52 w-52 rounded-xl border border-slate-200 p-2"
            />
            <div className="rounded-lg bg-slate-50 p-2 font-mono text-xs text-slate-700">
              <div>{qrModal.ticketNumber}</div>
              <div className="mt-1 break-all text-[10px] text-slate-500">{qrModal.qrToken}</div>
            </div>
            <button
              onClick={() => setQrModal(null)}
              className="mt-4 w-full rounded-lg bg-slate-900 py-2 text-xs font-semibold text-white"
            >
              Close Pass
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
