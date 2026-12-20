'use client';

import Link from 'next/link';
import { Card, CardHeader } from '@/components/ui/card';
import { ErrorState, Skeleton } from '@/components/ui/feedback';
import { Table, Td } from '@/components/ui/table';
import { useAuditLog } from '@/lib/admin-queries';
import { formatDateTime } from '@/lib/format';

/** Every action across projects and governance; review actions carry the locked snapshot's fingerprint. */
export default function AuditPage() {
  const audit = useAuditLog(200);
  return (
    <Card>
      <CardHeader
        title="Audit log"
        description="Latest 200 events. Review actions are logged with the snapshot hash."
      />
      {audit.isPending && <Skeleton className="m-5 h-40" />}
      {audit.isError && <ErrorState error={audit.error} onRetry={() => audit.refetch()} />}
      {audit.data && (
        <Table headers={['When', 'Who', 'Event', 'Project', 'Snapshot']} minWidth="56rem">
          {audit.data.map((event) => (
            <tr key={event.id}>
              <Td className="whitespace-nowrap text-xs text-muted">{formatDateTime(event.createdAt)}</Td>
              <Td>{event.actor}</Td>
              <Td>
                <p>{event.summary}</p>
                <p className="font-mono text-[11px] text-muted">{event.type}</p>
              </Td>
              <Td>
                {event.projectId ? (
                  <Link href={`/projects/${event.projectId}`} className="text-pine-800 hover:underline">
                    {event.projectName}
                  </Link>
                ) : (
                  <span className="text-muted">Governance</span>
                )}
              </Td>
              <Td className="font-mono text-[11px] text-muted">
                {event.snapshotFingerprint ? `${event.snapshotFingerprint.slice(0, 16)}…` : '—'}
              </Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  );
}
