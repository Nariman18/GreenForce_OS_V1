import Link from 'next/link';
import type { ReactNode } from 'react';
import { Logo } from '@/components/logo';

/** Shell for public passport pages: no navigation, no session. */
export default function PublicLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="no-print border-b border-line bg-surface">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
          <Link href="/" aria-label="GreenForce OS">
            <Logo />
          </Link>
          <span className="text-sm text-muted">Passport verification</span>
        </div>
      </header>
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-6 sm:px-6 sm:py-8">{children}</main>
    </div>
  );
}
