'use client';

import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { Calendar, CheckCircle2, Clock, MapPin, ShieldCheck, UserCheck } from 'lucide-react';
import { calculateRegistrationPricing } from '@mednexa/shared';
import { apiFetch, formatInr, formatIstDate, getStoredUser } from '@/lib/api';

interface ConferenceDetail {
  id: string;
  title: string;
  slug: string;
  shortDescription: string;
  description: string;
  specialty: string;
  category: string;
  mode: string;
  city: string;
  state: string;
  venueName?: string;
  venueAddress?: string;
  startsAt: string;
  endsAt: string;
  refundPolicyText: string;
  cancellationDeadlineHours: number;
  cmeAuthorized: boolean;
  cmeAccreditationNote?: string;
  organization: { name: string; type: string; verificationStatus: string };
  speakers: { id: string; fullName: string; designation: string; institution: string; bio?: string }[];
  agendaItems: {
    id: string;
    dayNumber: number;
    title: string;
    trackName?: string;
    hallName?: string;
    speakerNames?: string;
    startsAt: string;
    endsAt: string;
  }[];
  ticketCategories: {
    id: string;
    name: string;
    attendeeCategory: string;
    description?: string;
    priceInPaise: number;
    earlyBirdPriceInPaise?: number;
    earlyBirdEndsAt?: string;
    memberPriceInPaise?: number;
    gstRatePercent: number;
    seatLimit: number;
    seatsReserved: number;
    isWorkshopAddon: boolean;
    isComplimentary: boolean;
  }[];
}

export default function EventDetailPage() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const [conf, setConf] = useState<ConferenceDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Registration form state
  const [selectedTicketId, setSelectedTicketId] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [couponCode, setCouponCode] = useState('');
  const [isMember, setIsMember] = useState(false);
  const [consent, setConsent] = useState(false);
  const [attendeeName, setAttendeeName] = useState('');
  const [attendeeEmail, setAttendeeEmail] = useState('');
  const [attendeeMobile, setAttendeeMobile] = useState('');
  const [medicalRegNo, setMedicalRegNo] = useState('');
  const [institution, setInstitution] = useState('');

  // Checkout / Payment simulation state (Workflow B)
  const [submitting, setSubmitting] = useState(false);
  const [checkoutOrder, setCheckoutOrder] = useState<{
    registrationId: string;
    registrationNumber: string;
    providerOrderId: string;
    amountInPaise: number;
  } | null>(null);
  const [paymentMessage, setPaymentMessage] = useState('');

  useEffect(() => {
    const user = getStoredUser();
    if (user) {
      setAttendeeName(user.fullName);
      setAttendeeEmail(user.email);
    }

    apiFetch<ConferenceDetail>(`/conferences/slug/${params.slug}`)
      .then((data) => {
        setConf(data);
        if (data.ticketCategories.length > 0) {
          setSelectedTicketId(data.ticketCategories[0].id);
        }
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false));
  }, [params.slug]);

  if (loading) return <div className="py-12 text-center text-slate-500">Loading conference details...</div>;
  if (error || !conf) {
    return (
      <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-red-800">
        {error || 'Conference not found'}
      </div>
    );
  }

  const selectedTicket = conf.ticketCategories.find((t) => t.id === selectedTicketId);
  const unitPrice = selectedTicket
    ? selectedTicket.isComplimentary
      ? 0
      : isMember && selectedTicket.memberPriceInPaise != null
        ? selectedTicket.memberPriceInPaise
        : selectedTicket.earlyBirdPriceInPaise != null
          ? selectedTicket.earlyBirdPriceInPaise
          : selectedTicket.priceInPaise
    : 0;

  const pricing = selectedTicket
    ? calculateRegistrationPricing({
        unitPriceInPaise: unitPrice,
        quantity,
        gstRatePercent: selectedTicket.gstRatePercent,
      })
    : null;

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    const user = getStoredUser();
    if (!user) {
      router.push('/login');
      return;
    }
    if (!selectedTicket) return;

    setSubmitting(true);
    setError('');
    setPaymentMessage('');
    try {
      const attendees = Array.from({ length: quantity }).map((_, idx) => ({
        fullName: idx === 0 ? attendeeName : `${attendeeName} (Delegate ${idx + 1})`,
        email: attendeeEmail,
        mobile: attendeeMobile || '9800000003',
        category: selectedTicket.attendeeCategory,
        institution,
        medicalRegistrationNo: medicalRegNo,
        specialty: conf.specialty,
      }));

      const res = await apiFetch('/registrations', {
        method: 'POST',
        body: JSON.stringify({
          conferenceId: conf.id,
          ticketCategoryId: selectedTicket.id,
          quantity,
          couponCode: couponCode || undefined,
          isAssociationMember: isMember,
          consentAccepted: consent,
          attendees,
        }),
      });

      if (res.paymentOrder) {
        setCheckoutOrder({
          registrationId: res.registration.id,
          registrationNumber: res.registration.registrationNumber,
          providerOrderId: res.paymentOrder.providerOrderId,
          amountInPaise: res.paymentOrder.amountInPaise,
        });
      } else {
        setPaymentMessage(
          `Complimentary registration ${res.registration.registrationNumber} confirmed! View your QR ticket in the Doctor Portal.`,
        );
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const simulatePayment = async (outcome: 'SUCCESS' | 'PENDING' | 'FAILED') => {
    if (!checkoutOrder) return;
    setSubmitting(true);
    setPaymentMessage('');
    try {
      const res = await apiFetch('/payments/simulate', {
        method: 'POST',
        body: JSON.stringify({
          providerOrderId: checkoutOrder.providerOrderId,
          outcome,
        }),
      });
      if (res.status === 'PAID') {
        setPaymentMessage(
          `Payment successful! Registration ${checkoutOrder.registrationNumber} is CONFIRMED and ${res.tickets?.length ?? 1} QR ticket(s) issued. Visit Doctor Portal to view your QR pass.`,
        );
        setCheckoutOrder(null);
      } else if (res.status === 'PENDING') {
        setPaymentMessage(
          'Payment is PENDING bank verification. Notice that no ticket is issued while payment is pending.',
        );
      } else {
        setPaymentMessage('Payment FAILED. You can retry payment right below.');
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
      {/* Left 2 Columns: Event Info, Speakers, Agenda */}
      <div className="space-y-6 lg:col-span-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-teal-50 px-3 py-1 text-xs font-semibold text-teal-800">
              {conf.specialty}
            </span>
            <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
              {conf.category} · {conf.mode}
            </span>
            {conf.organization.verificationStatus === 'VERIFIED' && (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                <ShieldCheck className="h-3.5 w-3.5" /> Verified Organizer
              </span>
            )}
          </div>

          <h1 className="mt-3 text-2xl font-bold text-slate-900 sm:text-3xl">{conf.title}</h1>
          <p className="mt-2 text-slate-600">{conf.shortDescription}</p>

          <div className="mt-5 grid grid-cols-1 gap-3 rounded-xl bg-slate-50 p-4 text-sm sm:grid-cols-2">
            <div className="flex items-start gap-2.5">
              <Calendar className="mt-0.5 h-4 w-4 text-teal-600" />
              <div>
                <div className="font-semibold text-slate-900">Dates (IST)</div>
                <div className="text-slate-600">
                  {formatIstDate(conf.startsAt)} – {formatIstDate(conf.endsAt)}
                </div>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <MapPin className="mt-0.5 h-4 w-4 text-teal-600" />
              <div>
                <div className="font-semibold text-slate-900">Venue</div>
                <div className="text-slate-600">
                  {conf.venueName || conf.city}, {conf.city}, {conf.state}
                </div>
              </div>
            </div>
          </div>

          {conf.cmeAuthorized && conf.cmeAccreditationNote && (
            <div className="mt-4 rounded-lg border border-indigo-200 bg-indigo-50 p-3 text-xs font-medium text-indigo-900">
              <strong>CME Authorization:</strong> {conf.cmeAccreditationNote}
            </div>
          )}

          <div className="mt-6 space-y-2">
            <h2 className="text-lg font-bold text-slate-900">About this Conference</h2>
            <p className="whitespace-pre-line text-sm leading-relaxed text-slate-700">
              {conf.description}
            </p>
          </div>
        </div>

        {/* Speakers */}
        {conf.speakers.length > 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="mb-4 text-lg font-bold text-slate-900">Faculty &amp; Keynote Speakers</h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              {conf.speakers.map((s) => (
                <div key={s.id} className="rounded-xl border border-slate-100 bg-slate-50 p-4">
                  <div className="flex items-center gap-2 font-semibold text-slate-900">
                    <UserCheck className="h-4 w-4 text-teal-600" />
                    {s.fullName}
                  </div>
                  <div className="text-xs font-medium text-teal-700">{s.designation}</div>
                  <div className="text-xs text-slate-500">{s.institution}</div>
                  {s.bio && <p className="mt-2 text-xs text-slate-600">{s.bio}</p>}
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Agenda */}
        {conf.agendaItems.length > 0 && (
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
            <h2 className="mb-4 text-lg font-bold text-slate-900">Scientific Agenda</h2>
            <div className="space-y-3">
              {conf.agendaItems.map((item) => (
                <div
                  key={item.id}
                  className="flex flex-col justify-between gap-2 rounded-xl border border-slate-100 p-4 sm:flex-row sm:items-center"
                >
                  <div>
                    <div className="flex items-center gap-2 text-xs font-semibold text-teal-700">
                      <span>Day {item.dayNumber}</span>
                      {item.trackName && <span>· {item.trackName}</span>}
                      {item.hallName && <span>· {item.hallName}</span>}
                    </div>
                    <div className="mt-0.5 font-semibold text-slate-900">{item.title}</div>
                    {item.speakerNames && (
                      <div className="text-xs text-slate-600">Speakers: {item.speakerNames}</div>
                    )}
                  </div>
                  <div className="flex shrink-0 items-center gap-1 text-xs font-medium text-slate-500">
                    <Clock className="h-3.5 w-3.5" />
                    {formatIstDate(item.startsAt)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Right Column: Registration & Payment Checkout */}
      <aside className="space-y-4">
        <div className="sticky top-20 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <h2 className="text-lg font-bold text-slate-900">Conference Registration</h2>
          <p className="mt-1 text-xs text-slate-500">
            Organized by {conf.organization.name}
          </p>

          {paymentMessage && (
            <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-900">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
                <div>
                  <p>{paymentMessage}</p>
                  <Link
                    href="/portal/doctor"
                    className="mt-2 inline-block font-semibold text-emerald-700 underline"
                  >
                    Open Doctor Portal →
                  </Link>
                </div>
              </div>
            </div>
          )}

          {checkoutOrder ? (
            <div className="mt-5 space-y-4 rounded-xl border border-teal-200 bg-teal-50/50 p-4">
              <div>
                <div className="text-xs font-semibold uppercase text-teal-800">
                  Payment Gateway Checkout
                </div>
                <div className="mt-1 text-sm font-bold text-slate-900">
                  Order: {checkoutOrder.providerOrderId}
                </div>
                <div className="text-xs text-slate-600">
                  Registration: {checkoutOrder.registrationNumber}
                </div>
                <div className="mt-2 text-xl font-bold text-teal-800">
                  {formatInr(checkoutOrder.amountInPaise)}
                </div>
              </div>

              <div className="space-y-2">
                <p className="text-xs text-slate-600">
                  Simulate UPI / Card / NetBanking callback (Workflow B):
                </p>
                <button
                  disabled={submitting}
                  onClick={() => simulatePayment('SUCCESS')}
                  className="w-full rounded-lg bg-emerald-600 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
                >
                  Simulate Payment Success (Issue QR Ticket)
                </button>
                <button
                  disabled={submitting}
                  onClick={() => simulatePayment('PENDING')}
                  className="w-full rounded-lg border border-amber-400 bg-amber-50 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                >
                  Simulate Pending State (No Ticket Issued)
                </button>
                <button
                  disabled={submitting}
                  onClick={() => simulatePayment('FAILED')}
                  className="w-full rounded-lg border border-red-300 bg-red-50 py-2 text-xs font-semibold text-red-700 hover:bg-red-100"
                >
                  Simulate Payment Failure
                </button>
              </div>
            </div>
          ) : (
            <form onSubmit={handleRegister} className="mt-4 space-y-4">
              <div>
                <label className="mb-1.5 block text-xs font-semibold text-slate-700">
                  Select Ticket Category
                </label>
                <div className="space-y-2">
                  {conf.ticketCategories.map((tc) => {
                    const remaining = tc.seatLimit - tc.seatsReserved;
                    const price = tc.earlyBirdPriceInPaise ?? tc.priceInPaise;
                    return (
                      <label
                        key={tc.id}
                        className={`flex cursor-pointer items-start justify-between rounded-xl border p-3 text-xs transition ${
                          selectedTicketId === tc.id
                            ? 'border-teal-600 bg-teal-50/50'
                            : 'border-slate-200 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-start gap-2">
                          <input
                            type="radio"
                            name="ticketCategory"
                            value={tc.id}
                            checked={selectedTicketId === tc.id}
                            onChange={() => setSelectedTicketId(tc.id)}
                            className="mt-0.5"
                          />
                          <div>
                            <div className="font-semibold text-slate-900">{tc.name}</div>
                            {tc.description && <div className="text-slate-500">{tc.description}</div>}
                            <div className="mt-0.5 text-[11px] text-slate-500">
                              {remaining} seats remaining
                            </div>
                          </div>
                        </div>
                        <div className="text-right font-bold text-slate-900">
                          {tc.isComplimentary ? 'Free' : formatInr(price)}
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Quantity</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={quantity}
                    onChange={(e) => setQuantity(Math.max(1, Number(e.target.value)))}
                    className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-700">Coupon Code</label>
                  <input
                    type="text"
                    placeholder="e.g. CARDIO10"
                    value={couponCode}
                    onChange={(e) => setCouponCode(e.target.value)}
                    className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm uppercase"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 text-xs text-slate-700">
                <input
                  type="checkbox"
                  checked={isMember}
                  onChange={(e) => setIsMember(e.target.checked)}
                />
                Apply Association Member Rate (if eligible)
              </label>

              <div className="space-y-2 border-t border-slate-100 pt-3">
                <input
                  required
                  type="text"
                  placeholder="Doctor / Attendee Full Name"
                  value={attendeeName}
                  onChange={(e) => setAttendeeName(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                />
                <input
                  required
                  type="email"
                  placeholder="Email Address"
                  value={attendeeEmail}
                  onChange={(e) => setAttendeeEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                />
                <input
                  required
                  type="tel"
                  placeholder="10-digit Mobile (e.g. 9800000003)"
                  value={attendeeMobile}
                  onChange={(e) => setAttendeeMobile(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                />
                <input
                  type="text"
                  placeholder="Medical Council Reg. No. (optional)"
                  value={medicalRegNo}
                  onChange={(e) => setMedicalRegNo(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                />
                <input
                  type="text"
                  placeholder="Hospital / Institution"
                  value={institution}
                  onChange={(e) => setInstitution(e.target.value)}
                  className="w-full rounded-lg border border-slate-200 px-3 py-1.5 text-sm"
                />
              </div>

              {pricing && (
                <div className="space-y-1 rounded-xl bg-slate-50 p-3 text-xs">
                  <div className="flex justify-between text-slate-600">
                    <span>Base ({quantity}x)</span>
                    <span>{formatInr(pricing.baseAmountInPaise)}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span>GST ({selectedTicket?.gstRatePercent ?? 18}%)</span>
                    <span>{formatInr(pricing.gstAmountInPaise)}</span>
                  </div>
                  <div className="flex justify-between border-t border-slate-200 pt-1.5 text-sm font-bold text-slate-900">
                    <span>Total Payable</span>
                    <span>{formatInr(pricing.totalPayableInPaise)}</span>
                  </div>
                </div>
              )}

              <label className="flex items-start gap-2 text-[11px] text-slate-600">
                <input
                  type="checkbox"
                  checked={consent}
                  onChange={(e) => setConsent(e.target.checked)}
                  className="mt-0.5"
                />
                <span>
                  I accept the event refund policy ({conf.refundPolicyText}) and consent to data
                  processing under DPDP Act 2023.
                </span>
              </label>

              {error && <div className="text-xs font-medium text-red-600">{error}</div>}

              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg bg-teal-600 py-2.5 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
              >
                {submitting ? 'Processing...' : 'Proceed to Registration & Payment'}
              </button>
            </form>
          )}
        </div>
      </aside>
    </div>
  );
}
