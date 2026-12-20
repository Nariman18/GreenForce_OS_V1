'use client';

import {
  JURISDICTION_LABELS,
  PROJECT_REVIEW_STATE_LABELS,
  PROJECT_REVIEW_STATES,
  type ProjectSummary,
} from '@greenforce/shared';
import { ArrowRight, Building2, MapPin, Plus } from 'lucide-react';
import Link from 'next/link';
import { ReviewStateBadge } from '@/components/review-status';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/feedback';
import { Ring } from '@/components/ui/progress';
import { WorkflowStrip } from '@/components/workflow-steps';
import { useCan, useIsStaff } from '@/lib/access';
import { cn } from '@/lib/cn';
import { formatDate } from '@/lib/format';
import { useProjects } from '@/lib/queries';
import { type ProjectStatusFilter, useUiStore } from '@/store/ui-store';

function ProjectCard({ project }: { project: ProjectSummary }) {
  return (
    <Link href={`/projects/${project.id}`} className="group block focus-visible:outline-none">
      <Card className="h-full p-5 transition-shadow group-hover:shadow-md group-focus-visible:ring-2 group-focus-visible:ring-pine-500">
        <div className="flex items-start gap-4">
          <div className="min-w-0 flex-1">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              <Badge tone="brand">{JURISDICTION_LABELS[project.jurisdiction]}</Badge>
              <ReviewStateBadge state={project.review.state} />
            </div>
            <h3 className="font-semibold leading-snug group-hover:text-pine-800">{project.name}</h3>
            <p className="mt-1 flex items-start gap-1 text-sm text-muted">
              <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden />
              {project.address}
            </p>
            <p className="mt-1 font-mono text-xs text-muted">{project.greenforceId}</p>
          </div>
          <Ring value={project.readiness.overall} label="Readiness" />
        </div>
        <div className="mt-4 flex items-center justify-between border-t border-line pt-3 text-sm">
          {project.openIssues > 0 ? (
            <span className="font-medium text-amber-800">{project.openIssues} open actions</span>
          ) : (
            <span className="font-medium text-pine-700">No open actions</span>
          )}
          <span className="flex items-center gap-1 text-muted">
            Updated {formatDate(project.updatedAt)}
            <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
          </span>
        </div>
      </Card>
    </Link>
  );
}

const FILTERS: { value: ProjectStatusFilter; label: string }[] = [
  { value: 'all', label: 'All' },
  ...PROJECT_REVIEW_STATES.map((state) => ({ value: state, label: PROJECT_REVIEW_STATE_LABELS[state] })),
];

export default function DashboardPage() {
  const projects = useProjects();
  const canCreate = useCan('project.edit');
  const staff = useIsStaff();
  const filter = useUiStore((state) => state.projectStatusFilter);
  const setFilter = useUiStore((state) => state.setProjectStatusFilter);

  const count = (value: ProjectStatusFilter) =>
    projects.data?.filter((project) => value === 'all' || project.review.state === value).length ?? 0;
  const visible =
    projects.data?.filter((project) => filter === 'all' || project.review.state === filter) ?? [];

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Projects</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            {staff
              ? 'Every client project, read-only. Reviews happen in the review console.'
              : 'Every project starts from an address. GreenForce determines which rules apply, what proof you need and what to fix — then Green Wave verifies it into a sealed compliance passport.'}
          </p>
        </div>
        {canCreate && (
          <ButtonLink href="/projects/new" icon={<Plus className="size-4" aria-hidden />}>
            New project
          </ButtonLink>
        )}
      </div>

      <WorkflowStrip />

      {projects.isSuccess && projects.data.length > 0 && (
        <div role="group" aria-label="Filter by review status" className="flex flex-wrap gap-2">
          {FILTERS.map((option) => (
            <button
              key={option.value}
              type="button"
              aria-pressed={filter === option.value}
              onClick={() => setFilter(option.value)}
              className={cn(
                'rounded-full px-3 py-1.5 text-sm font-medium ring-1 transition-colors',
                filter === option.value
                  ? 'bg-pine-700 text-white ring-pine-700'
                  : 'bg-surface text-muted ring-line hover:text-ink',
              )}
            >
              {option.label} <span className="tabular-nums opacity-75">{count(option.value)}</span>
            </button>
          ))}
        </div>
      )}

      {projects.isPending && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2].map((key) => (
            <Skeleton key={key} className="h-44" />
          ))}
        </div>
      )}
      {projects.isError && <ErrorState error={projects.error} onRetry={() => projects.refetch()} />}
      {projects.isSuccess && projects.data.length === 0 && (
        <EmptyState
          icon={Building2}
          title="No projects yet"
          description="Search an address in Denmark or Germany to create your first project and its GreenForce ID."
          action={canCreate ? <ButtonLink href="/projects/new">Start a project</ButtonLink> : undefined}
        />
      )}
      {projects.isSuccess && projects.data.length > 0 && visible.length === 0 && (
        <p className="text-sm text-muted">No projects with this status.</p>
      )}
      {visible.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {visible.map((project) => (
            <ProjectCard key={project.id} project={project} />
          ))}
        </div>
      )}
    </div>
  );
}
