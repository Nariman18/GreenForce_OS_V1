import type { PassportVerification } from '@greenforce/shared';
import { CheckCircle2, XCircle } from 'lucide-react';
import { Card, CardBody, CardHeader, Fact } from '@/components/ui/card';
import { cn } from '@/lib/cn';
import { formatDateTime } from '@/lib/format';

function Check({ ok, label, detail }: { ok: boolean; label: string; detail: string }) {
  const Icon = ok ? CheckCircle2 : XCircle;
  return (
    <li className="flex items-start gap-3 text-sm">
      <Icon className={cn('mt-0.5 size-5 shrink-0', ok ? 'text-emerald-600' : 'text-rose-600')} aria-hidden />
      <span>
        <span className="font-medium">{label}</span>
        <span className="block text-muted">{detail}</span>
      </span>
    </li>
  );
}

/** The result of verifying a passport: content intact (fingerprint) and seal valid (published key). */
export function VerificationSummary({ verification }: { verification: PassportVerification }) {
  const valid = verification.contentIntact && verification.sealValid;
  return (
    <Card className={cn(valid ? 'border-emerald-300' : 'border-rose-300')}>
      <CardHeader
        title={valid ? 'Verified passport — authentic' : 'This passport could not be verified'}
        description={`${verification.projectName} · version ${verification.version}`}
      />
      <CardBody className="space-y-4">
        <ul className="space-y-3">
          <Check
            ok={verification.contentIntact}
            label="Content intact"
            detail="The stored passport still hashes to its recorded SHA-256 fingerprint."
          />
          <Check
            ok={verification.sealValid}
            label="Electronic seal valid"
            detail={
              verification.seal
                ? `${verification.seal.level === 'QUALIFIED' ? 'Qualified' : 'Advanced'} seal (${verification.seal.algorithm}) by ${verification.seal.provider}, key ${verification.seal.keyId}.`
                : 'No seal recorded.'
            }
          />
        </ul>
        <dl className="grid gap-4 sm:grid-cols-2">
          <Fact label="GreenForce ID" value={verification.greenforceId} mono />
          <Fact label="Issued" value={formatDateTime(verification.issuedAt)} />
          <Fact
            label="Approved by"
            value={
              verification.countersignedBy
                ? `${verification.approvedBy}, countersigned by ${verification.countersignedBy}`
                : verification.approvedBy
            }
          />
          <Fact label="Fingerprint" value={verification.fingerprint} mono />
        </dl>
      </CardBody>
    </Card>
  );
}
