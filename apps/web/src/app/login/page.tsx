'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { apiFetch, saveSession } from '@/lib/api';

const DEMO_ACCOUNTS = [
  { label: 'Doctor (Dr. Ananya)', email: 'dr.ananya@mednexa.in', redirect: '/portal/doctor' },
  { label: 'Organizer Admin (ISCC)', email: 'organizer@cardiosoc.in', redirect: '/portal/organizer' },
  { label: 'Check-in Staff', email: 'desk@cardiosoc.in', redirect: '/portal/checkin' },
  { label: 'Super Admin', email: 'admin@mednexa.in', redirect: '/portal/admin' },
];

export default function LoginPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const performLogin = async (idValue: string, pwdValue: string, redirectPath?: string) => {
    setLoading(true);
    setError('');
    try {
      const res = await apiFetch('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier: idValue, password: pwdValue }),
      });
      saveSession(res.accessToken, res.user);
      if (redirectPath) {
        router.push(redirectPath);
      } else if (res.user.primaryRole === 'SUPER_ADMIN') {
        router.push('/portal/admin');
      } else if (res.user.primaryRole === 'CHECKIN_STAFF') {
        router.push('/portal/checkin');
      } else if (res.user.primaryRole === 'ORGANIZER_ADMIN') {
        router.push('/portal/organizer');
      } else {
        router.push('/portal/doctor');
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-md space-y-6 py-8">
      <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h1 className="text-xl font-bold text-slate-900">Sign in to MedNexa Events</h1>
        <p className="mt-1 text-xs text-slate-500">
          Access your Doctor Portal, Organizer CRM, Check-in Desk, or Super Admin Console.
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            performLogin(identifier, password);
          }}
          className="mt-5 space-y-4"
        >
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">
              Email or 10-digit Mobile
            </label>
            <input
              required
              type="text"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="doctor@hospital.in or 9800000003"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-700">Password</label>
            <input
              required
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm"
            />
          </div>

          {error && <div className="text-xs font-medium text-red-600">{error}</div>}

          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-lg bg-teal-600 py-2.5 text-sm font-semibold text-white hover:bg-teal-700 disabled:opacity-50"
          >
            {loading ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <p className="mt-4 text-center text-xs text-slate-600">
          New to MedNexa?{' '}
          <Link href="/register" className="font-semibold text-teal-700 hover:underline">
            Create an account
          </Link>
        </p>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <div className="text-xs font-semibold uppercase tracking-wider text-slate-500">
          Seeded UAT Demo Accounts (Password: MedNexa@2026)
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2">
          {DEMO_ACCOUNTS.map((acc) => (
            <button
              key={acc.email}
              disabled={loading}
              onClick={() => performLogin(acc.email, 'MedNexa@2026', acc.redirect)}
              className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-2 text-left text-xs hover:bg-slate-50"
            >
              <span className="font-semibold text-slate-800">{acc.label}</span>
              <span className="text-slate-500">{acc.email}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
