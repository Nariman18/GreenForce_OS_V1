'use client';

import { ArrowRight, FileJson, History, Printer } from 'lucide-react';
import { PassportDocument } from '@/components/passport/passport-document';
import { Badge } from '@/components/ui/badge';
import { Button, ButtonLink } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { Alert, ErrorState, PageSkeleton, Skeleton } from '@/components/ui/feedback';
import { downloadJson } from '@/lib/download';
import { formatDateTime } from '@/lib/format';
import { useHistory, usePassport } from '@/lib/queries';
import { useProjectId } from '../project-context';

/**
 * Step 7 — the client's passport is always a draft, watermarked "not verified" on screen, in print and in the JSON
 * export. Verified versions come only from Green Wave review (steps 8–9).
 */
export default function PassportPage() {
  const id = useProjectId();
  const live = usePassport(id);
  const history = useHistory(id);

  if (live.isPending) return <PageSkeleton />;
  if (live.isError) return <ErrorState error={live.error} onRetry={() => live.refetch()} />;

  const { content, fingerprint, generatedAt, latestVerified, changedSinceLatestVerified } = live.data;

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,3fr)_minmax(0,1.3fr)]">
      <div className="min-w-0 space-y-4">
        <div className="no-print flex flex-wrap items-center justify-between gap-3">
          <Badge tone="danger">Draft — not verified</Badge>
          <div className="flex gap-2">
            <Button
              variant="secondary"
              size="sm"
              icon={<Printer className="size-4" aria-hidden />}
              onClick={() => window.print()}
            >
              Print draft
            </Button>
            <Button
              variant="secondary"
              size="sm"
              icon={<FileJson className="size-4" aria-hidden />}
              onClick={() =>
                downloadJson(`${content.greenforceId}-passport-DRAFT-not-verified.json`, {
                  status: 'DRAFT — NOT VERIFIED',
                  fingerprint,
                  content,
                })
              }
            >
              Download draft JSON
            </Button>
          </div>
        </div>
        <PassportDocument
          kind="draft"
          content={content}
          fingerprint={fingerprint}
          issuedAt={generatedAt}
          label="Live draft — changes as the project changes"
        />
      </div>

      <aside className="no-print min-w-0 space-y-6">
        <Card>
          <CardHeader
            title="Get it verified"
            description="Steps 8–9: Green Wave review and the verified passport."
          />
          <CardBody className="space-y-3">
            {latestVerified ? (
              changedSinceLatestVerified ? (
                <Alert tone="warning">
                  The project changed since verified version {latestVerified.version}. Submit again to verify
                  the changes.
                </Alert>
              ) : (
                <Alert tone="success">This draft matches verified version {latestVerified.version}.</Alert>
              )
            ) : (
              <Alert tone="info">No verified passport yet. Submit the project for Green Wave review.</Alert>
            )}
            <ButtonLink
              href={`/projects/${id}/review`}
              className="w-full"
              icon={<ArrowRight className="size-4" aria-hidden />}
            >
              Submit for Green Wave review
            </ButtonLink>
            {latestVerified && (
              <ButtonLink href={`/projects/${id}/verified`} variant="secondary" className="w-full">
                Open verified passport v{latestVerified.version}
              </ButtonLink>
            )}
          </CardBody>
        </Card>

        <Card>
          <CardHeader
            title="Project history"
            action={<History className="size-4 text-muted" aria-hidden />}
          />
          <CardBody>
            {history.isPending && <Skeleton className="h-32" />}
            {history.isError && <ErrorState error={history.error} />}
            <ol className="relative space-y-3 border-l border-line pl-4">
              {history.data?.map((event) => (
                <li key={event.id} className="text-sm">
                  <span
                    className="absolute -left-[5px] mt-1.5 size-2.5 rounded-full bg-pine-500"
                    aria-hidden
                  />
                  <p>{event.summary}</p>
                  <p className="text-xs text-muted">
                    {event.actor} · {formatDateTime(event.createdAt)}
                  </p>
                </li>
              ))}
            </ol>
          </CardBody>
        </Card>
      </aside>
    </div>
  );
}
