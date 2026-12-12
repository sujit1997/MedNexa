'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { clearSession, getStoredUser, SessionUser } from '@/lib/api';

export function Navbar() {
  const [user, setUser] = useState<SessionUser | null>(null);
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    const sync = () => setUser(getStoredUser());
    sync();
    window.addEventListener('mednexa-auth-changed', sync);
    return () => window.removeEventListener('mednexa-auth-changed', sync);
  }, []);

  const logout = () => {
    clearSession();
    router.push('/login');
  };

  const navLink = (href: string, label: string) => {
    const active = pathname === href || (href !== '/' && pathname?.startsWith(href));
    return (
      <Link
        href={href}
        className={`rounded-md px-3 py-1.5 text-sm font-medium transition ${
          active
            ? 'bg-teal-50 text-teal-800'
            : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
        }`}
      >
        {label}
      </Link>
    );
  };

  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2">
            <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-teal-600 text-sm font-bold text-white">
              M
            </span>
            <div>
              <span className="text-lg font-bold tracking-tight text-slate-900">MedNexa</span>
              <span className="ml-1.5 rounded bg-teal-100 px-1.5 py-0.5 text-[11px] font-semibold text-teal-800">
                EVENTS
              </span>
            </div>
          </Link>

          <nav className="hidden items-center gap-1 md:flex">
            {navLink('/', 'Discover Conferences')}
            {navLink('/portal/doctor', 'Doctor Portal')}
            {navLink('/portal/organizer', 'Organizer CRM')}
            {navLink('/portal/checkin', 'QR Check-in')}
            {navLink('/portal/admin', 'Super Admin')}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          {user ? (
            <>
              <div className="hidden text-right sm:block">
                <div className="text-xs font-semibold text-slate-900">{user.fullName}</div>
                <div className="text-[11px] font-medium text-teal-700">{user.primaryRole}</div>
              </div>
              <button
                onClick={logout}
                className="rounded-md border border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                Logout
              </button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="rounded-md px-3 py-1.5 text-sm font-semibold text-slate-700 hover:bg-slate-100"
              >
                Login
              </Link>
              <Link
                href="/register"
                className="rounded-md bg-teal-600 px-3.5 py-1.5 text-sm font-semibold text-white hover:bg-teal-700"
              >
                Register
              </Link>
            </>
          )}
        </div>
      </div>

      <nav className="flex gap-1 overflow-x-auto border-t border-slate-100 px-4 py-2 md:hidden">
        {navLink('/', 'Discover')}
        {navLink('/portal/doctor', 'Doctor')}
        {navLink('/portal/organizer', 'Organizer')}
        {navLink('/portal/checkin', 'Check-in')}
        {navLink('/portal/admin', 'Admin')}
      </nav>
    </header>
  );
}
