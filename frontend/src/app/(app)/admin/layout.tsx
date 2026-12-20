'use client';

import { ShieldAlert } from 'lucide-react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import type { ReactNode } from 'react';
import { EmptyState, PageSkeleton } from '@/components/ui/feedback';
import { useIsStaff } from '@/lib/access';
import { cn } from '@/lib/cn';
import { useMe } from '@/lib/queries';

const SECTIONS = [
  { href: '/admin', label: 'Overview' },
  { href: '/admin/queue', label: 'Review queue' },
  { href: '/admin/clients', label: 'Clients' },
  { href: '/admin/suppliers', label: 'Suppliers & ratings' },
  { href: '/admin/coverage', label: 'EU coverage' },
  { href: '/admin/rules', label: 'Rule library' },
  { href: '/admin/audit', label: 'Audit log' },
  { href: '/admin/team', label: 'Team' },
];

/** Green Wave review console (CTO feedback §3). The API enforces staff permissions; this only shapes navigation. */
export default function AdminLayout({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const me = useMe();
  const staff = useIsStaff();

  if (me.isPending) return <PageSkeleton />;
  if (!staff) {
    return (
      <EmptyState
        icon={ShieldAlert}
        title="Green Wave staff only"
        description="The review console is for Green Wave reviewers and administrators."
      />
    );
  }

  const active = (href: string) =>
    href === '/admin'
      ? pathname === href
      : pathname.startsWith(href) || (href === '/admin/queue' && pathname.startsWith('/admin/submissions'));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Review console</h1>
        <p className="mt-1 text-sm text-muted">
          Green Wave review of client submissions, network and governance.
        </p>
      </div>
      <nav aria-label="Review console" className="overflow-x-auto border-b border-line">
        <ul className="flex min-w-max gap-1">
          {SECTIONS.map((section) => (
            <li key={section.href}>
              <Link
                href={section.href}
                aria-current={active(section.href) ? 'page' : undefined}
                className={cn(
                  'block border-b-2 px-3 py-2.5 text-sm font-medium',
                  active(section.href)
                    ? 'border-pine-600 text-pine-800'
                    : 'border-transparent text-muted hover:text-ink',
                )}
              >
                {section.label}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
      {children}
    </div>
  );
}
