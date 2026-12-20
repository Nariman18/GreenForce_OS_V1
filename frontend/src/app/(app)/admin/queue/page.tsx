'use client';

import type { QueueQuery } from '@greenforce/shared';
import { useState } from 'react';
import { QueueTable } from '@/components/admin/queue-table';
import { Card } from '@/components/ui/card';
import { ErrorState, Skeleton } from '@/components/ui/feedback';
import { useQueue } from '@/lib/admin-queries';
import { cn } from '@/lib/cn';

const TABS: { value: QueueQuery['tab']; label: string; empty: string }[] = [
  { value: 'action', label: 'Needs action', empty: 'Nothing waiting for review.' },
  { value: 'new', label: 'New', empty: 'No new submissions.' },
  { value: 'in_review', label: 'In review', empty: 'Nothing in review.' },
  { value: 'resubmitted', label: 'Resubmitted', empty: 'No resubmissions waiting.' },
  { value: 'waiting', label: 'Waiting on client', empty: 'No submissions are waiting on a client.' },
  { value: 'decided', label: 'Decided', empty: 'No decisions yet.' },
];

export default function QueuePage() {
  const [tab, setTab] = useState<QueueQuery['tab']>('action');
  const queue = useQueue(tab);
  const current = TABS.find((entry) => entry.value === tab)!;

  return (
    <div className="space-y-4">
      <div role="tablist" aria-label="Queue" className="flex flex-wrap gap-2">
        {TABS.map((entry) => (
          <button
            key={entry.value}
            type="button"
            role="tab"
            aria-selected={tab === entry.value}
            onClick={() => setTab(entry.value)}
            className={cn(
              'rounded-full px-3 py-1.5 text-sm font-medium ring-1',
              tab === entry.value
                ? 'bg-pine-700 text-white ring-pine-700'
                : 'bg-surface text-muted ring-line hover:text-ink',
            )}
          >
            {entry.label}
          </button>
        ))}
      </div>
      <Card role="tabpanel">
        {queue.isPending && <Skeleton className="m-5 h-32" />}
        {queue.isError && <ErrorState error={queue.error} onRetry={() => queue.refetch()} />}
        {queue.data && <QueueTable items={queue.data} empty={current.empty} />}
      </Card>
    </div>
  );
}
