'use client';

import { CLIENT_TIER_LABELS } from '@greenforce/shared';
import { Badge } from '@/components/ui/badge';
import { Card, CardHeader } from '@/components/ui/card';
import { ErrorState, Skeleton } from '@/components/ui/feedback';
import { Table, Td } from '@/components/ui/table';
import { useOrganizations } from '@/lib/admin-queries';

export default function ClientsPage() {
  const organizations = useOrganizations();
  return (
    <Card>
      <CardHeader
        title="Clients"
        description="Client organisations by engagement tier (Seed · Sprout · Bloom)."
      />
      {organizations.isPending && <Skeleton className="m-5 h-24" />}
      {organizations.isError && (
        <ErrorState error={organizations.error} onRetry={() => organizations.refetch()} />
      )}
      {organizations.data && (
        <Table
          headers={[
            'Organisation',
            'Tier',
            'Country',
            'Members',
            'Projects',
            'In review',
            'Verified passports',
          ]}
        >
          {organizations.data.map((org) => (
            <tr key={org.id}>
              <Td className="font-medium">
                {org.name}
                {org.kind === 'GREEN_WAVE' && (
                  <Badge tone="brand" className="ml-2">
                    Green Wave
                  </Badge>
                )}
              </Td>
              <Td>{org.tier ? <Badge tone="outline">{CLIENT_TIER_LABELS[org.tier]}</Badge> : '—'}</Td>
              <Td>{org.country ?? '—'}</Td>
              <Td className="tabular-nums">{org.members}</Td>
              <Td className="tabular-nums">{org.projects}</Td>
              <Td className="tabular-nums">{org.inReview}</Td>
              <Td className="tabular-nums">{org.verifiedPassports}</Td>
            </tr>
          ))}
        </Table>
      )}
    </Card>
  );
}
