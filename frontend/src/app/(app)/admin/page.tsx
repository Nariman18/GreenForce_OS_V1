'use client';

import {
  AlarmClock,
  CheckCircle2,
  Hourglass,
  Inbox,
  MessageSquareWarning,
  Timer,
  TriangleAlert,
} from 'lucide-react';
import { Kpi } from '@/components/admin/kpi';
import { QueueTable } from '@/components/admin/queue-table';
import { Badge } from '@/components/ui/badge';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { ErrorState, Skeleton } from '@/components/ui/feedback';
import { WorkflowStrip } from '@/components/workflow-steps';
import { useAdminOverview, useIntegrations, useQueue } from '@/lib/admin-queries';
import { formatDateTime, formatNumber } from '@/lib/format';

export default function AdminOverviewPage() {
  const overview = useAdminOverview();
  const queue = useQueue('action');
  const integrations = useIntegrations();
  const data = overview.data;

  return (
    <div className="space-y-6">
      <WorkflowStrip current="review" />
      {overview.isError && <ErrorState error={overview.error} onRetry={() => overview.refetch()} />}
      {data ? (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4 xl:grid-cols-7">
          <Kpi label="New" value={data.awaitingReview} icon={Inbox} />
          <Kpi label="In review" value={data.inReview} icon={Hourglass} />
          <Kpi label="Waiting on client" value={data.waitingOnClient} icon={MessageSquareWarning} />
          <Kpi
            label="At risk (< 60 h)"
            value={data.atRisk}
            icon={AlarmClock}
            tone={data.atRisk ? 'warning' : 'neutral'}
          />
          <Kpi
            label="Overdue"
            value={data.overdue}
            icon={TriangleAlert}
            tone={data.overdue ? 'danger' : 'neutral'}
          />
          <Kpi
            label="Approved this month"
            value={data.approvedThisMonth}
            icon={CheckCircle2}
            tone="success"
          />
          <Kpi
            label="Median decision"
            value={data.medianDecisionHours === null ? '—' : `${formatNumber(data.medianDecisionHours, 1)} h`}
            icon={Timer}
            hint="target: 5 business days"
          />
        </div>
      ) : (
        !overview.isError && <Skeleton className="h-24" />
      )}

      <Card>
        <CardHeader
          title="Needs action"
          description="Open submissions, earliest deadline first."
          action={
            <ButtonLink href="/admin/queue" variant="secondary" size="sm">
              Full queue
            </ButtonLink>
          }
        />
        {queue.isPending && <Skeleton className="m-5 h-24" />}
        {queue.isError && <ErrorState error={queue.error} onRetry={() => queue.refetch()} />}
        {queue.data && <QueueTable items={queue.data} empty="Nothing waiting for review." />}
      </Card>

      {integrations.data && (
        <Card>
          <CardHeader title="Data sources & seal" />
          <CardBody className="grid gap-4 md:grid-cols-3">
            <div className="space-y-1 text-sm">
              <p className="flex items-center gap-2 font-medium">
                EPREL <Badge tone="success">Live</Badge>
              </p>
              <p className="text-muted">{integrations.data.eprel.note}</p>
            </div>
            <div className="space-y-1 text-sm">
              <p className="flex items-center gap-2 font-medium">
                EcoVadis{' '}
                <Badge tone={integrations.data.ecovadis.configured ? 'success' : 'warning'}>
                  {integrations.data.ecovadis.configured ? 'Connected' : 'Not configured'}
                </Badge>
              </p>
              <p className="text-muted">{integrations.data.ecovadis.note}</p>
              {integrations.data.ecovadis.lastSyncAt && (
                <p className="text-xs text-muted">
                  Last sync {formatDateTime(integrations.data.ecovadis.lastSyncAt)}
                </p>
              )}
            </div>
            <div className="space-y-1 text-sm">
              <p className="flex items-center gap-2 font-medium">
                Passport seal{' '}
                <Badge tone="brand">
                  {integrations.data.seal.level === 'QUALIFIED' ? 'Qualified' : 'Advanced'}
                </Badge>
              </p>
              <p className="text-muted">{integrations.data.seal.note}</p>
              <p className="font-mono text-xs text-muted">{integrations.data.seal.keyId}</p>
            </div>
          </CardBody>
        </Card>
      )}
    </div>
  );
}
