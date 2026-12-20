'use client';

import { SUPPLIER_RESULT_LABELS } from '@greenforce/shared';
import { RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Alert, ErrorState, Skeleton } from '@/components/ui/feedback';
import { Input } from '@/components/ui/field';
import { Table, Td } from '@/components/ui/table';
import { useAdminSuppliers, useIntegrations, useLinkEcovadis, useSyncEcovadis } from '@/lib/admin-queries';
import { useCan } from '@/lib/access';
import { formatDate } from '@/lib/format';

function EcovadisLink({ supplierId, current }: { supplierId: string; current: string | null }) {
  const link = useLinkEcovadis();
  const [value, setValue] = useState(current ?? '');
  return (
    <form
      className="flex gap-1.5"
      onSubmit={(event) => {
        event.preventDefault();
        link.mutate({ supplierId, ecovadisId: value.trim() || null });
      }}
    >
      <Input
        aria-label="EcoVadis company id"
        placeholder="EcoVadis id"
        value={value}
        onChange={(event) => setValue(event.target.value)}
        className="h-8 w-36 text-xs"
      />
      <Button
        type="submit"
        size="sm"
        variant="secondary"
        loading={link.isPending}
        disabled={value.trim() === (current ?? '')}
      >
        Save
      </Button>
    </form>
  );
}

export default function SuppliersPage() {
  const suppliers = useAdminSuppliers();
  const integrations = useIntegrations();
  const sync = useSyncEcovadis();
  const canManage = useCan('admin.manage');
  const configured = integrations.data?.ecovadis.configured ?? false;

  return (
    <div className="space-y-4">
      <Alert tone={configured ? 'info' : 'warning'}>
        {integrations.data?.ecovadis.note ?? 'Loading EcoVadis status…'} EcoVadis rates companies; GreenForce
        never enters ratings by hand.
      </Alert>
      <Card>
        <CardHeader
          title="Suppliers & ratings"
          description="GreenForce qualification plus the supplier's EcoVadis company rating."
          action={
            canManage && (
              <Button
                size="sm"
                variant="secondary"
                icon={<RefreshCw className="size-4" aria-hidden />}
                loading={sync.isPending}
                disabled={!configured}
                onClick={() => sync.mutate()}
              >
                Sync EcoVadis
              </Button>
            )
          }
        />
        {sync.data && (
          <p className="px-5 pt-3 text-sm text-muted">
            Updated {sync.data.updated} rating(s)
            {sync.data.failed.length ? `, ${sync.data.failed.length} failed` : ''}.
          </p>
        )}
        {suppliers.isPending && <Skeleton className="m-5 h-32" />}
        {suppliers.isError && <ErrorState error={suppliers.error} onRetry={() => suppliers.refetch()} />}
        {suppliers.data && (
          <Table
            headers={[
              'Supplier',
              'GreenForce',
              'Documentation',
              'EcoVadis',
              'Themes',
              'Use',
              canManage ? 'EcoVadis link' : '',
            ]}
            minWidth="60rem"
          >
            {suppliers.data.map((supplier) => (
              <tr key={supplier.id}>
                <Td>
                  <p className="font-medium">{supplier.name}</p>
                  <p className="text-xs text-muted">{supplier.country}</p>
                </Td>
                <Td>
                  <p className="tabular-nums">{supplier.ratingScore}/100</p>
                  <p className="text-xs text-muted">{SUPPLIER_RESULT_LABELS[supplier.result]}</p>
                </Td>
                <Td>
                  <Badge tone={supplier.counted ? 'success' : 'danger'}>
                    {supplier.counted ? 'valid' : 'expired'} {formatDate(supplier.documentationValidTo)}
                  </Badge>
                </Td>
                <Td>
                  {supplier.esg ? (
                    <>
                      <p className="font-medium tabular-nums">{supplier.esg.overallScore}/100</p>
                      <p className="text-xs text-muted">
                        {supplier.esg.medal ?? 'no medal'} · until {formatDate(supplier.esg.validUntil)}
                      </p>
                    </>
                  ) : (
                    <Badge tone="outline">
                      {supplier.ecovadisLinked ? 'Linked — not fetched' : 'Not rated'}
                    </Badge>
                  )}
                </Td>
                <Td className="text-xs text-muted">
                  {supplier.esg
                    ? `ENV ${supplier.esg.themes.environment ?? '—'} · LAB ${supplier.esg.themes.laborHumanRights ?? '—'} · ETH ${supplier.esg.themes.ethics ?? '—'} · SUP ${supplier.esg.themes.sustainableProcurement ?? '—'}`
                    : '—'}
                </Td>
                <Td className="text-xs text-muted">
                  {supplier.materials} materials · {supplier.projects} selections
                </Td>
                <Td>
                  {canManage && <EcovadisLink supplierId={supplier.id} current={supplier.ecovadisId} />}
                </Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </div>
  );
}
