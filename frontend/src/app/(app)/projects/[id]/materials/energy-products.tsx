'use client';

import { Plug, Trash2 } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Alert, ErrorState, Skeleton } from '@/components/ui/feedback';
import { Input } from '@/components/ui/field';
import { formatDateTime } from '@/lib/format';
import { useAddProduct, useProducts, useRemoveProduct } from '@/lib/queries';

/**
 * Energy-related products (heat pumps, ventilation units, lighting) by EPREL registration number, looked up live in
 * the EU energy-label database. Their classes feed the EU core and the operational-energy pillar.
 */
export function EnergyProducts({ projectId, editable }: { projectId: string; editable: boolean }) {
  const products = useProducts(projectId);
  const add = useAddProduct(projectId);
  const remove = useRemoveProduct(projectId);
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [label, setLabel] = useState('');

  const submit = (event: FormEvent) => {
    event.preventDefault();
    add.mutate(
      { registrationNumber: registrationNumber.trim(), label: label.trim() },
      {
        onSuccess: () => {
          setRegistrationNumber('');
          setLabel('');
        },
      },
    );
  };

  return (
    <Card>
      <CardHeader
        title="Energy-labelled products (EPREL)"
        description="Installed equipment with an EU energy label, looked up live in the EPREL database by registration number."
        action={<Plug className="size-4 text-muted" aria-hidden />}
      />
      <CardBody className="space-y-4">
        {products.isPending && <Skeleton className="h-16" />}
        {products.isError && <ErrorState error={products.error} onRetry={() => products.refetch()} />}
        {products.data?.length === 0 && (
          <p className="text-sm text-muted">No energy-labelled products listed yet.</p>
        )}
        {products.data && products.data.length > 0 && (
          <ul className="divide-y divide-line rounded-lg border border-line">
            {products.data.map((item) => (
              <li key={item.id} className="flex flex-wrap items-center gap-3 px-3 py-2.5 text-sm">
                <div className="min-w-0 flex-1">
                  <p className="font-medium">{item.label}</p>
                  <p className="text-xs text-muted">
                    EPREL {item.registrationNumber}
                    {item.product &&
                      ` · ${item.product.productGroupName ?? item.product.productGroup} · ${item.product.supplierOrTrademark ?? ''} ${item.product.modelIdentifier ?? ''}`}
                    {item.product && ` · fetched ${formatDateTime(item.product.fetchedAt)}`}
                  </p>
                  {item.lookupError && <p className="text-xs text-amber-800">{item.lookupError}</p>}
                </div>
                {item.product?.energyClass ? (
                  <Badge tone="brand">
                    Class {item.product.energyClass}
                    <span className="font-normal text-muted">
                      {' '}
                      ({item.product.scale[0]}–{item.product.scale.at(-1)})
                    </span>
                  </Badge>
                ) : (
                  <Badge tone="outline">No energy class</Badge>
                )}
                {item.product && (
                  <a
                    href={item.product.url}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-pine-700 underline"
                  >
                    EPREL record
                  </a>
                )}
                {editable && (
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Remove ${item.label}`}
                    loading={remove.isPending && remove.variables === item.id}
                    onClick={() => remove.mutate(item.id)}
                  >
                    <Trash2 className="size-4" />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
        {editable && (
          <form onSubmit={submit} className="flex flex-col gap-2 sm:flex-row">
            <Input
              aria-label="EPREL registration number"
              placeholder="EPREL registration number"
              inputMode="numeric"
              value={registrationNumber}
              onChange={(event) => setRegistrationNumber(event.target.value)}
              className="sm:w-56"
            />
            <Input
              aria-label="Product description"
              placeholder="What is it, e.g. “Heat pump, plant room”"
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              className="sm:flex-1"
            />
            <Button
              type="submit"
              loading={add.isPending}
              disabled={!registrationNumber.trim() || label.trim().length < 2}
            >
              Look up & add
            </Button>
          </form>
        )}
        {add.isError && <Alert tone="danger">{add.error.message}</Alert>}
      </CardBody>
    </Card>
  );
}
