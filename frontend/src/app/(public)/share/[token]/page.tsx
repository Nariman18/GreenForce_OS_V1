'use client';

import { useParams } from 'next/navigation';
import { PassportDocument } from '@/components/passport/passport-document';
import { VerificationSummary } from '@/components/passport/verification-summary';
import { Alert, ErrorState, PageSkeleton } from '@/components/ui/feedback';
import { formatDate } from '@/lib/format';
import { useSharedPassport } from '@/lib/queries';

/** A read-only passport opened from a share link; the access is logged for the owner. */
export default function SharedPassportPage() {
  const { token } = useParams<{ token: string }>();
  const shared = useSharedPassport(token);

  if (shared.isPending) return <PageSkeleton />;
  if (shared.isError) return <ErrorState error={shared.error} />;
  const { verification, content, sharedBy, label, expiresAt } = shared.data;

  return (
    <div className="space-y-6">
      <Alert tone="info">
        Shared with {label} by {sharedBy} · read-only · link expires {formatDate(expiresAt)}. Opening this
        link is logged.
      </Alert>
      <VerificationSummary verification={verification} />
      <PassportDocument
        kind="verified"
        content={content}
        fingerprint={verification.fingerprint}
        issuedAt={verification.issuedAt}
        label={`Version ${verification.version}`}
        verification={{
          seal: verification.seal,
          approvedBy: verification.approvedBy,
          countersignedBy: verification.countersignedBy,
        }}
      />
    </div>
  );
}
