'use client';

import { useEffect, useState } from 'react';
import { Calendar, MapPin, ShieldCheck } from 'lucide-react';
import { apiFetch, formatInr, formatIstDate } from '@/lib/api';

export default function DiscoverEventsPage() {
  const [conferences, setConferences] = useState<any[]>([]);
  const [error, setError] = useState('');

  useEffect(() => {
    apiFetch('/conferences')
      .then(setConferences)
      .catch((e) => setError(e.message));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Published Medical Conferences</h1>
        <p className="text-sm text-slate-600">Explore upcoming CMEs, national summits, and workshops.</p>
      </div>
      {error && <div className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800">{error}</div>}
      <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
        {conferences.map((c) => {
          const minPrice = c.ticketCategories?.length
            ? Math.min(...c.ticketCategories.map((t: any) => t.earlyBirdPriceInPaise ?? t.priceInPaise))
            : 0;
          return (
            <div key={c.id} className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="rounded-full bg-teal-50 px-2.5 py-0.5 text-xs font-semibold text-teal-800">{c.specialty}</span>
                  <span className="rounded bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-700">{c.mode}</span>
                </div>
                <h2 className="text-base font-bold text-slate-900">{c.title}</h2>
                <p className="line-clamp-2 text-xs text-slate-600">{c.shortDescription}</p>
                <div className="space-y-1 pt-1 text-xs text-slate-600">
                  <div className="flex items-center gap-1.5"><Calendar className="h-3.5 w-3.5 text-teal-600" /> {formatIstDate(c.startsAt)}</div>
                  <div className="flex items-center gap-1.5"><MapPin className="h-3.5 w-3.5 text-teal-600" /> {c.city}, {c.state}</div>
                  {c.cmeAuthorized && <div className="flex items-center gap-1.5 text-indigo-700 font-medium"><ShieldCheck className="h-3.5 w-3.5" /> CME Authorized</div>}
                </div>
              </div>
              <div className="mt-4 flex items-center justify-between border-t pt-3">
                <span className="text-sm font-bold text-slate-900">{minPrice === 0 ? 'Complimentary' : formatInr(minPrice)}</span>
                <span className="text-xs font-semibold text-teal-700">{c.organization?.name}</span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
