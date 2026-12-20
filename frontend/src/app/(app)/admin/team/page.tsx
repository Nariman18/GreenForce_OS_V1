'use client';

import { ROLE_LABELS } from '@greenforce/shared';
import { Badge } from '@/components/ui/badge';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { ErrorState, Skeleton } from '@/components/ui/feedback';
import { Table, Td } from '@/components/ui/table';
import { useTeam } from '@/lib/admin-queries';

export default function TeamPage() {
  const team = useTeam();
  if (team.isPending) return <Skeleton className="h-40" />;
  if (team.isError) return <ErrorState error={team.error} onRetry={() => team.refetch()} />;
  return (
    <div className="space-y-6">
      <Card>
        <CardHeader title="Team" description="Green Wave reviewers and their open assignments." />
        <Table headers={['Name', 'Role', 'Email', 'Open assignments']}>
          {team.data.members.map((member) => (
            <tr key={member.id}>
              <Td className="font-medium">{member.name}</Td>
              <Td>
                <Badge tone="outline">{ROLE_LABELS[member.role]}</Badge>
              </Td>
              <Td className="text-muted">{member.email}</Td>
              <Td className="tabular-nums">{member.openAssignments}</Td>
            </tr>
          ))}
        </Table>
      </Card>
      <Card>
        <CardHeader title="Your permissions" />
        <CardBody className="flex flex-wrap gap-1.5">
          {team.data.permissions.map((permission) => (
            <Badge key={permission} tone="brand">
              {permission}
            </Badge>
          ))}
        </CardBody>
      </Card>
    </div>
  );
}
