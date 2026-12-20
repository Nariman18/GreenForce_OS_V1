'use client';

import { publicRoutes } from '@greenforce/shared';
import { BadgeCheck, ExternalLink, FileJson, Printer } from 'lucide-react';
import { useState } from 'react';
import { PassportDocument } from '@/components/passport/passport-document';
import { Badge } from '@/components/ui/badge';
import { Button, ButtonLink } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { EmptyState, ErrorState, PageSkeleton, Skeleton } from '@/components/ui/feedback';
import { cn } from '@/lib/cn';
import { downloadJson } from '@/lib/download';
import { formatDateTime, shortHash } from '@/lib/format';
import { useProject, useVersion, useVersions } from '@/lib/queries';
import { useProjectId } from '../project-context';
import { SharePanel } from './share-panel';

/** Step 9 — passports issued by Green Wave approval: sealed, hash-chained, verifiable and shareable. */
export default function VerifiedPassportPage() {
  const id = useProjectId();
  const project = useProject(id);
  const versions = useVersions(id);
  const [selected, setSelected] = useState<number | null>(null);
  const latest = versions.data?.find((version) => version.status === 'VERIFIED') ?? null;
  const shown = selected ?? latest?.version ?? null;
  const version = useVersion(id, shown);

  if (versions.isPending) return <PageSkeleton />;
  if (versions.isError) return <ErrorState error={versions.error} onRetry={() => versions.refetch()} />;
  if (versions.data.length === 0) {
    return (
      <EmptyState
        icon={BadgeCheck}
        title="No verified passport yet"
        description="A verified passport is issued when Green Wave approves a submission. It carries an electronic seal and can be shared read-only."
        action={<ButtonLink href={`/projects/${id}/review`}>Go to Green Wave review</ButtonLink>}
      />
    );
  }

  const greenforceId = project.data?.property.greenforceId;
  const data = version.data;

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,1.3fr)]">
      <div className="min-w-0 space-y-4">
        {data && (
          <div className="no-print flex flex-wrap items-center justify-between gap-3">
            <Badge tone={data.status === 'VERIFIED' ? 'success' : 'warning'}>
              {data.status === 'VERIFIED'
                ? `Verified v${data.version}`
                : `Legacy v${data.version} — not verified`}
            </Badge>
            <div className="flex flex-wrap gap-2">
              {data.status === 'VERIFIED' && greenforceId && (
                <ButtonLink
                  href={publicRoutes.verify(greenforceId, data.version)}
                  target="_blank"
                  variant="secondary"
                  size="sm"
                  icon={<ExternalLink className="size-4" aria-hidden />}
                >
                  Public verification
                </ButtonLink>
              )}
              <Button
                variant="secondary"
                size="sm"
                icon={<Printer className="size-4" aria-hidden />}
                onClick={() => window.print()}
              >
                Print
              </Button>
              <Button
                variant="secondary"
                size="sm"
                icon={<FileJson className="size-4" aria-hidden />}
                onClick={() =>
                  downloadJson(`${data.content.greenforceId}-passport-v${data.version}.json`, {
                    status: data.status,
                    fingerprint: data.fingerprint,
                    seal: data.seal,
                    content: data.content,
                  })
                }
              >
                Download JSON
              </Button>
            </div>
          </div>
        )}
        {data ? (
          <PassportDocument
            kind={data.status === 'VERIFIED' ? 'verified' : 'legacy'}
            content={data.content}
            fingerprint={data.fingerprint}
            issuedAt={data.issuedAt}
            label={`Version ${data.version}${data.submissionNumber ? ` · submission #${data.submissionNumber}` : ''}`}
            verification={{
              seal: data.seal,
              approvedBy: data.approvedBy,
              countersignedBy: data.countersignedBy,
            }}
          />
        ) : version.isError ? (
          <ErrorState error={version.error} />
        ) : (
          <Skeleton className="h-[40rem]" />
        )}
      </div>

      <aside className="no-print min-w-0 space-y-6">
        <Card>
          <CardHeader title="Versions" description="Each links to the previous fingerprint." />
          <CardBody>
            <ol className="space-y-2">
              {versions.data.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    onClick={() => setSelected(item.version)}
                    aria-pressed={shown === item.version}
                    className={cn(
                      'w-full rounded-lg border px-3 py-2.5 text-left text-sm transition-colors hover:bg-stone-50',
                      shown === item.version ? 'border-pine-500 bg-pine-50/50' : 'border-line',
                    )}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-medium">Version {item.version}</span>
                      <Badge tone={item.status === 'VERIFIED' ? 'success' : 'warning'}>
                        {item.status === 'VERIFIED' ? 'Verified' : 'Legacy'}
                      </Badge>
                    </span>
                    <span className="mt-0.5 block text-xs text-muted">
                      {formatDateTime(item.issuedAt)} · {item.approvedBy}
                      {item.countersignedBy ? ` + ${item.countersignedBy}` : ''}
                    </span>
                    <span className="mt-1 block font-mono text-[11px] text-muted">
                      {shortHash(item.fingerprint)}
                      {item.previousFingerprint ? ` ← ${shortHash(item.previousFingerprint)}` : ' (first)'}
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          </CardBody>
        </Card>
        {latest && <SharePanel projectId={id} version={latest.version} />}
      </aside>
    </div>
  );
}
