'use client';

import { ROLE_LABELS } from '@greenforce/shared';
import { ClipboardCheck, FolderKanban, LogOut, Menu, Plus, RotateCcw, Settings2, X } from 'lucide-react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { useCan, useIsStaff } from '@/lib/access';
import { cn } from '@/lib/cn';
import { useHealth, useLogout, useMe, useResetDemo } from '@/lib/queries';
import { useUiStore } from '@/store/ui-store';
import { ConfirmAction } from './confirm-action';
import { Logo } from './logo';
import { Badge } from './ui/badge';
import { Button, ButtonLink } from './ui/button';

/**
 * Admin menu (CTO feedback P1-06): destructive demo tools live here, behind a confirmation, only for Green Wave
 * admins in demo mode — never as a button in the main bar.
 */
function AdminMenu() {
  const reset = useResetDemo();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (event: MouseEvent) => {
      if (!ref.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  return (
    <div ref={ref} className="relative">
      <Button
        variant="ghost"
        size="sm"
        icon={<Settings2 className="size-4" aria-hidden />}
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen(!open)}
      >
        Admin
      </Button>
      {open && (
        <div className="absolute right-0 z-40 mt-2 w-80 rounded-card border border-line bg-surface p-4 shadow-lg">
          <p className="text-sm font-medium">Demo data</p>
          <p className="mt-1 text-xs text-muted">
            Restores the seeded organisations, projects and catalog. Every project, document and passport
            created since is deleted.
          </p>
          <div className="mt-3">
            <ConfirmAction
              label="Reset demo data…"
              question="Delete all changes?"
              confirmLabel="Reset"
              variant="danger"
              icon={<RotateCcw className="size-4" aria-hidden />}
              pending={reset.isPending}
              onConfirm={(done) =>
                reset.mutate(undefined, {
                  onSuccess: () => {
                    done();
                    setOpen(false);
                    router.push('/');
                  },
                })
              }
            />
          </div>
          {reset.isError && <p className="mt-2 text-xs text-rose-700">{reset.error.message}</p>}
        </div>
      )}
    </div>
  );
}

function NavLink({
  href,
  active,
  icon,
  children,
}: {
  href: string;
  active: boolean;
  icon: ReactNode;
  children: ReactNode;
}) {
  return (
    <Link
      href={href}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium',
        active ? 'bg-pine-50 text-pine-800' : 'text-muted hover:text-ink',
      )}
    >
      {icon}
      {children}
    </Link>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { data: user } = useMe();
  const { data: health } = useHealth();
  const logout = useLogout();
  const staff = useIsStaff();
  const canCreate = useCan('project.edit');
  const canResetDemo = useCan('demo.reset') && Boolean(health?.demoMode);
  const mobileNavOpen = useUiStore((state) => state.mobileNavOpen);
  const setMobileNavOpen = useUiStore((state) => state.setMobileNavOpen);

  useEffect(() => setMobileNavOpen(false), [pathname, setMobileNavOpen]);

  const signOut = () => logout.mutate(undefined, { onSettled: () => router.replace('/login') });
  const consoleActive = pathname.startsWith('/admin');
  const projectsActive = !consoleActive && (pathname === '/' || pathname.startsWith('/projects/'));

  const links = (
    <>
      {staff && (
        <NavLink
          href="/admin"
          active={consoleActive}
          icon={<ClipboardCheck className="size-4" aria-hidden />}
        >
          Review console
        </NavLink>
      )}
      <NavLink href="/" active={projectsActive} icon={<FolderKanban className="size-4" aria-hidden />}>
        Projects
      </NavLink>
    </>
  );

  const actions = (
    <>
      {canResetDemo && <AdminMenu />}
      {user && (
        <div className="flex items-center gap-3 border-line md:border-l md:pl-3">
          <div className="text-right leading-tight">
            <p className="text-sm font-medium">{user.name}</p>
            <p className="text-xs text-muted">
              {ROLE_LABELS[user.role]} · {user.organization.name}
            </p>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={signOut}
            loading={logout.isPending}
            aria-label="Sign out"
          >
            <LogOut className="size-4" aria-hidden />
          </Button>
        </div>
      )}
    </>
  );

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="no-print sticky top-0 z-30 border-b border-line bg-surface/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4 sm:px-6">
          <Link href={staff ? '/admin' : '/'} aria-label="GreenForce OS home">
            <Logo />
          </Link>
          {health?.demoMode && (
            <Badge tone="warning" className="hidden sm:inline-flex">
              Demo environment
            </Badge>
          )}
          <nav aria-label="Main" className="ml-4 hidden items-center gap-1 md:flex">
            {links}
          </nav>
          <div className="ml-auto hidden items-center gap-3 md:flex">
            {canCreate && (
              <ButtonLink href="/projects/new" size="sm" icon={<Plus className="size-4" aria-hidden />}>
                New project
              </ButtonLink>
            )}
            {actions}
          </div>
          <button
            type="button"
            className="ml-auto rounded-lg p-2 text-muted hover:bg-stone-100 md:hidden"
            aria-label={mobileNavOpen ? 'Close menu' : 'Open menu'}
            aria-expanded={mobileNavOpen}
            onClick={() => setMobileNavOpen(!mobileNavOpen)}
          >
            {mobileNavOpen ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
        {mobileNavOpen && (
          <div className="space-y-3 border-t border-line px-4 py-4 md:hidden">
            <nav aria-label="Main (mobile)" className="flex flex-col gap-1">
              {links}
            </nav>
            {canCreate && (
              <ButtonLink
                href="/projects/new"
                className="w-full"
                icon={<Plus className="size-4" aria-hidden />}
              >
                New project
              </ButtonLink>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">{actions}</div>
          </div>
        )}
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 sm:px-6 sm:py-8">{children}</main>
      <footer className="no-print border-t border-line py-5 text-center text-xs text-muted">
        GreenForce OS MVP
      </footer>
    </div>
  );
}
