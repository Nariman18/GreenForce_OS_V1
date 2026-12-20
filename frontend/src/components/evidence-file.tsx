import {
  apiPaths,
  EVIDENCE_REVIEW_STATUS_LABELS,
  type EvidenceItem,
  type EvidenceReviewStatus,
} from '@greenforce/shared';
import { BadgeCheck, Clock, Package, ShieldX } from 'lucide-react';
import { apiUrl } from '@/lib/api-client';
import { formatBytes, formatDateTime, shortHash } from '@/lib/format';
import { Badge, type BadgeTone } from './ui/badge';

const REVIEW_STYLE: Record<EvidenceReviewStatus, { tone: BadgeTone; Icon: typeof Clock }> = {
  PROVIDED: { tone: 'neutral', Icon: Clock },
  VERIFIED: { tone: 'success', Icon: BadgeCheck },
  REJECTED: { tone: 'danger', Icon: ShieldX },
};

/** Green Wave's verdict on one document — set only by reviewers (CTO feedback P0-01). */
export function ReviewStatusBadge({ status }: { status: EvidenceReviewStatus }) {
  const { tone, Icon } = REVIEW_STYLE[status];
  return (
    <Badge tone={tone} icon={<Icon className="size-3.5" aria-hidden />}>
      {EVIDENCE_REVIEW_STATUS_LABELS[status]}
    </Badge>
  );
}

export function EvidenceFileLine({ projectId, item }: { projectId: string; item: EvidenceItem }) {
  return (
    <div className="min-w-0 flex-1">
      <p className="flex flex-wrap items-center gap-2 font-medium">
        {item.source === 'catalog' ? <Package className="size-4 text-pine-600" aria-hidden /> : null}
        <a
          href={apiUrl(apiPaths.evidenceFile(projectId, item.id))}
          className="break-all hover:underline"
          title={`Download ${item.fileName}`}
        >
          {item.fileName}
        </a>
        <ReviewStatusBadge status={item.reviewStatus} />
      </p>
      <p className="mt-0.5 text-xs text-muted">
        {formatBytes(item.sizeBytes)} · {item.uploadedBy} · {formatDateTime(item.createdAt)} ·{' '}
        <span className="font-mono" title={item.sha256}>
          sha256 {shortHash(item.sha256)}
        </span>
        {item.reviewedBy && item.reviewedAt
          ? ` · reviewed by ${item.reviewedBy}, ${formatDateTime(item.reviewedAt)}`
          : ''}
      </p>
      {item.note && <p className="mt-0.5 text-xs text-muted">“{item.note}”</p>}
      {item.reviewNote && (
        <p className={`mt-1 text-xs ${item.reviewStatus === 'REJECTED' ? 'text-rose-800' : 'text-muted'}`}>
          Reviewer: “{item.reviewNote}”
        </p>
      )}
    </div>
  );
}
