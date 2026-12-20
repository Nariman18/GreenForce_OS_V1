import { CLIENT_TIER_LABELS, type QueueItem } from '@greenforce/shared';
import Link from 'next/link';
import { SlaBadge, SubmissionStatusBadge } from '@/components/review-status';
import { GradeChip } from '@/components/sustainability-card';
import { Badge } from '@/components/ui/badge';
import { formatDateTime } from '@/lib/format';

/** Review queue rows — used on the console overview and the queue page. */
export function QueueTable({ items, empty }: { items: QueueItem[]; empty: string }) {
  if (!items.length) return <p className="px-5 py-6 text-sm text-muted">{empty}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[56rem] text-left text-sm">
        <thead className="border-b border-line text-xs text-muted">
          <tr>
            <th className="px-5 py-2 font-medium">Project</th>
            <th className="px-3 py-2 font-medium">Client</th>
            <th className="px-3 py-2 font-medium">Status</th>
            <th className="px-3 py-2 font-medium">Deadline</th>
            <th className="px-3 py-2 font-medium">Reviewer</th>
            <th className="px-3 py-2 font-medium">Documents</th>
            <th className="px-5 py-2 font-medium">Grade</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {items.map(({ submission, projectName, greenforceId, organization, documents, sustainability }) => (
            <tr key={submission.id} className="hover:bg-stone-50">
              <td className="px-5 py-3">
                <Link
                  href={`/admin/submissions/${submission.id}`}
                  className="font-medium text-pine-800 hover:underline"
                >
                  {projectName}
                </Link>
                <p className="text-xs text-muted">
                  <span className="font-mono">{greenforceId}</span> · #{submission.number}
                  {submission.resubmission ? ' · resubmission' : ''} · sent{' '}
                  {formatDateTime(submission.submittedAt)}
                </p>
              </td>
              <td className="px-3 py-3">
                <p>{organization.name}</p>
                {organization.tier && <Badge tone="outline">{CLIENT_TIER_LABELS[organization.tier]}</Badge>}
              </td>
              <td className="px-3 py-3">
                <div className="flex flex-col items-start gap-1">
                  <SubmissionStatusBadge status={submission.status} />
                  {submission.requiresSecondApproval && <Badge tone="info">2 approvers</Badge>}
                </div>
              </td>
              <td className="px-3 py-3">
                {submission.hoursRemaining !== null ? (
                  <SlaBadge submission={submission} />
                ) : (
                  <span className="text-xs text-muted">
                    {formatDateTime(submission.decidedAt ?? submission.dueAt)}
                  </span>
                )}
              </td>
              <td className="px-3 py-3 text-muted">{submission.assignee?.name ?? 'Unassigned'}</td>
              <td className="px-3 py-3 tabular-nums">
                {documents.verified}/{documents.total} verified
              </td>
              <td className="px-5 py-3">
                {sustainability ? (
                  <span className="flex items-center gap-2">
                    <GradeChip grade={sustainability.grade} />
                    <span className="tabular-nums text-muted">{sustainability.score}</span>
                  </span>
                ) : (
                  '—'
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
