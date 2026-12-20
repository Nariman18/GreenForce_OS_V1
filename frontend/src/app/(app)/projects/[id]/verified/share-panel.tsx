'use client';

import type { PassportShare } from '@greenforce/shared';
import { Copy, Eye, Link2, XCircle } from 'lucide-react';
import { type FormEvent, useState } from 'react';
import { ConfirmAction } from '@/components/confirm-action';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Alert, Skeleton } from '@/components/ui/feedback';
import { Input, Select } from '@/components/ui/field';
import { useCan } from '@/lib/access';
import { formatDate, formatDateTime } from '@/lib/format';
import { useCreateShare, useRevokeShare, useShareAccesses, useShares } from '@/lib/queries';

const EXPIRY_OPTIONS = [7, 30, 90] as const;

function shareState(share: PassportShare): { label: string; tone: 'success' | 'neutral' | 'danger' } {
  if (share.revokedAt) return { label: 'Revoked', tone: 'danger' };
  if (new Date(share.expiresAt).getTime() < Date.now()) return { label: 'Expired', tone: 'neutral' };
  return { label: 'Active', tone: 'success' };
}

function AccessLog({ projectId, shareId }: { projectId: string; shareId: string }) {
  const accesses = useShareAccesses(projectId, shareId);
  if (accesses.isPending) return <Skeleton className="h-10" />;
  if (!accesses.data?.length) return <p className="text-xs text-muted">Not opened yet.</p>;
  return (
    <ol className="space-y-1 text-xs text-muted">
      {accesses.data.map((access) => (
        <li key={access.at}>
          {formatDateTime(access.at)} · {access.userAgent ?? 'unknown client'}
        </li>
      ))}
    </ol>
  );
}

/**
 * Read-only share links for a verified passport (CTO feedback P2-13): the link is shown once, expires, can be revoked,
 * and every open is logged.
 */
export function SharePanel({ projectId, version }: { projectId: string; version: number }) {
  const canShare = useCan('passport.share');
  const shares = useShares(projectId);
  const create = useCreateShare(projectId);
  const revoke = useRevokeShare(projectId);
  const [label, setLabel] = useState('');
  const [expiresInDays, setExpiresInDays] = useState<number>(30);
  const [created, setCreated] = useState<PassportShare | null>(null);
  const [openLog, setOpenLog] = useState<string | null>(null);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    create.mutate(
      { version, label: label.trim(), expiresInDays },
      {
        onSuccess: (share) => {
          setCreated(share);
          setLabel('');
        },
      },
    );
  };

  return (
    <Card>
      <CardHeader
        title="Share read-only"
        description={`Links to verified version ${version} for a lender, buyer or authority.`}
      />
      <CardBody className="space-y-4">
        {created?.url && (
          <Alert tone="success">
            <p className="font-medium">Link created — copy it now, it is shown only once.</p>
            <div className="mt-2 flex gap-2">
              <Input readOnly value={created.url} aria-label="Share link" className="h-9 font-mono text-xs" />
              <Button
                size="sm"
                variant="secondary"
                icon={<Copy className="size-4" aria-hidden />}
                onClick={() => navigator.clipboard.writeText(created.url!)}
              >
                Copy
              </Button>
            </div>
          </Alert>
        )}
        {canShare && (
          <form onSubmit={submit} className="space-y-2">
            <Input
              aria-label="Shared with"
              placeholder="Shared with, e.g. “Nordic Mortgage Bank”"
              value={label}
              maxLength={120}
              onChange={(event) => setLabel(event.target.value)}
            />
            <div className="flex gap-2">
              <Select
                aria-label="Link expiry"
                value={expiresInDays}
                onChange={(event) => setExpiresInDays(Number(event.target.value))}
                className="flex-1"
              >
                {EXPIRY_OPTIONS.map((days) => (
                  <option key={days} value={days}>
                    Expires in {days} days
                  </option>
                ))}
              </Select>
              <Button
                type="submit"
                icon={<Link2 className="size-4" aria-hidden />}
                loading={create.isPending}
                disabled={label.trim().length < 2}
              >
                Create link
              </Button>
            </div>
            {create.isError && <Alert tone="danger">{create.error.message}</Alert>}
          </form>
        )}

        {shares.isPending && <Skeleton className="h-16" />}
        <ul className="space-y-2">
          {shares.data?.map((share) => {
            const state = shareState(share);
            return (
              <li key={share.id} className="rounded-lg border border-line p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-medium">{share.label}</span>
                  <Badge tone={state.tone}>{state.label}</Badge>
                </div>
                <p className="mt-0.5 text-xs text-muted">
                  v{share.version} · by {share.createdBy} · expires {formatDate(share.expiresAt)} · opened{' '}
                  {share.accessCount}×
                  {share.lastAccessAt ? `, last ${formatDateTime(share.lastAccessAt)}` : ''}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    icon={<Eye className="size-4" aria-hidden />}
                    aria-expanded={openLog === share.id}
                    onClick={() => setOpenLog(openLog === share.id ? null : share.id)}
                  >
                    Access log
                  </Button>
                  {canShare && state.label === 'Active' && (
                    <ConfirmAction
                      label="Revoke"
                      question="Revoke this link?"
                      confirmLabel="Revoke"
                      variant="ghost"
                      icon={<XCircle className="size-4" aria-hidden />}
                      pending={revoke.isPending}
                      onConfirm={(done) => revoke.mutate(share.id, { onSuccess: done })}
                    />
                  )}
                </div>
                {openLog === share.id && (
                  <div className="mt-2 border-t border-line pt-2">
                    <AccessLog projectId={projectId} shareId={share.id} />
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </CardBody>
    </Card>
  );
}
