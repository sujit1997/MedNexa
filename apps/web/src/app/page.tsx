'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Calendar, MapPin, Search, ShieldCheck, Ticket } from 'lucide-react';
import { apiFetch, formatInr, formatIstDate } from '@/lib/api';

interface PublicConference {
  id: string;
  title: string;
  slug: string;
  shortDescription: string;
  specialty: string;
  category: string;
  mode: string;
  city: string;
  state: string;
  venueName?: string;
  startsAt: string;
  endsAt: string;
  cmeAuthorized: boolean;
  isFeatured: boolean;
  organization: { name: string; verificationStatus: string };
  ticketCategories: { id: string; name: string; priceInPaise: number; earlyBirdPriceInPaise?: number }[];
}

export default function PublicDiscoveryPage() {
  const [conferences, setConferences] = useState<PublicConference[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [specialty, setSpecialty] = useState('');
  const [city, setCity] = useState('');
  const [mode, setMode] = useState('');
  const [openOnly, setOpenOnly] = useState(false);

  const loadConferences = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (specialty) params.set('specialty', specialty);
      if (city) params.set('city', city);
      if (mode) params.set('mode', mode);
      if (openOnly) params.set('openOnly', 'true');
      const data = await apiFetch<PublicConference[]>(`/conferences?${params.toString()}`);
      setConferences(data);
    } catch (e: any) {
      setError(e.message || 'Unable to load conferences. Ensure the API server is running.');
    } finally {
      setLoading(false);
    }
  }, [q, specialty, city, mode, openOnly]);

  useEffect(() => {
    loadConferences();
  }, [loadConferences]);

  return (
    <div className="space-y-8">
      {/* Hero */}
      <section className="rounded-2xl bg-gradient-to-br from-teal-800 via-teal-700 to-slate-900 p-6 text-white shadow-lg sm:p-10">
        <div className="max-w-3xl space-y-3">
          <span className="inline-flex items-center gap-1.5 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold uppercase tracking-wide text-teal-100">
            <ShieldCheck className="h-3.5 w-3.5" /> India-First Medical Conference Ecosystem
          </span>
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
            Discover Verified Medical Conferences, CMEs &amp; Workshops
          </h1>
          <p className="text-sm text-teal-100 sm:text-base">
            Replace Google Forms, manual UPI tracking, and scattered spreadsheets with instant
            registration, GST invoices, and QR check-in passes.
          </p>
        </div>

        {/* Search & Filter Bar */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            loadConferences();
          }}
          className="mt-6 grid grid-cols-1 gap-3 rounded-xl bg-white p-3 text-slate-900 shadow sm:grid-cols-5"
        >
          <div className="relative sm:col-span-2">
            <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
            <input
              type="text"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search specialty, title, or city..."
              className="w-full rounded-lg border border-slate-200 py-2 pl-9 pr-3 text-sm focus:border-teal-500 focus:outline-none"
            />
          </div>
          <select
            value={specialty}
            onChange={(e) => setSpecialty(e.target.value)}
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
          >
            <option value="">All Specialties</option>
            <option value="Cardiology">Cardiology</option>
            <option value="Oncology">Oncology</option>
            <option value="Pediatrics">Pediatrics</option>
            <option value="Neurology">Neurology</option>
            <option value="Orthopedics">Orthopedics</option>
          </select>
          <select
            value={mode}
            onChange={(e) => setMode(e.target.value)}
            className="rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
          >
            <option value="">All Formats</option>
            <option value="PHYSICAL">Physical</option>
            <option value="HYBRID">Hybrid</option>
            <option value="VIRTUAL">Virtual</option>
          </select>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={city}
              onChange={(e) => setCity(e.target.value)}
              placeholder="City"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm focus:border-teal-500 focus:outline-none"
            />
            <button
              type="submit"
              className="shrink-0 rounded-lg bg-teal-600 px-4 py-2 text-sm font-semibold text-white hover:bg-teal-700"
            >
              Filter
            </button>
          </div>
        </form>

        <label className="mt-3 inline-flex cursor-pointer items-center gap-2 text-xs text-teal-100">
          <input
            type="checkbox"
            checked={openOnly}
            onChange={(e) => setOpenOnly(e.target.checked)}
            className="rounded border-white/30"
          />
          Show conferences with open registration only
        </label>
      </section>

      {/* Conference Listing */}
      {error && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          {error}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-64 animate-pulse rounded-xl border border-slate-200 bg-white p-5" />
          ))}
        </div>
      ) : conferences.length === 0 ? (
        <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-slate-600">
          No published conferences matched your filters.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {conferences.map((conf) => {
            const minPrice =
              conf.ticketCategories.length > 0
                ? Math.min(
                    ...conf.ticketCategories.map((t) => t.earlyBirdPriceInPaise ?? t.priceInPaise),
                  )
                : 0;

            return (
              <article
                key={conf.id}
                className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 shadow-sm transition hover:shadow-md"
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-800">
                      {conf.specialty}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">
                        {conf.mode}
                      </span>
                      {conf.cmeAuthorized && (
                        <span className="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold text-indigo-700">
                          CME Authorized
                        </span>
                      )}
                    </div>
                  </div>

                  <Link href={`/events/${conf.slug}`} className="block group">
                    <h2 className="text-lg font-bold text-slate-900 group-hover:text-teal-700">
                      {conf.title}
                    </h2>
                  </Link>
                  <p className="line-clamp-2 text-sm text-slate-600">{conf.shortDescription}</p>

                  <div className="space-y-1.5 pt-1 text-xs text-slate-600">
                    <div className="flex items-center gap-2">
                      <Calendar className="h-3.5 w-3.5 text-teal-600" />
                      <span>{formatIstDate(conf.startsAt)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <MapPin className="h-3.5 w-3.5 text-teal-600" />
                      <span>
                        {conf.venueName ? `${conf.venueName}, ` : ''}
                        {conf.city}, {conf.state}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <ShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                      <span>{conf.organization.name}</span>
                    </div>
                  </div>
                </div>

                <div className="mt-5 flex items-center justify-between border-t border-slate-100 pt-4">
                  <div>
                    <div className="text-[11px] uppercase tracking-wider text-slate-500">
                      Starts from
                    </div>
                    <div className="text-base font-bold text-slate-900">
                      {minPrice === 0 ? 'Complimentary' : formatInr(minPrice)}
                    </div>
                  </div>
                  <Link
                    href={`/events/${conf.slug}`}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-600 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-700"
                  >
                    <Ticket className="h-3.5 w-3.5" /> View &amp; Register
                  </Link>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}
