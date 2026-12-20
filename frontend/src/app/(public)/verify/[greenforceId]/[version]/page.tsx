'use client';

import { useParams } from 'next/navigation';
import { VerificationSummary } from '@/components/passport/verification-summary';
import { ErrorState, PageSkeleton } from '@/components/ui/feedback';
import { Card, CardBody, CardHeader, Fact } from '@/components/ui/card';
import { usePublicVerification } from '@/lib/queries';

/** Public verification of a verified passport by GreenForce ID and version (QR / printed link target). */
export default function VerifyPage() {
  const params = useParams<{ greenforceId: string; version: string }>();
  const verification = usePublicVerification(params.greenforceId, Number(params.version));

  if (verification.isPending) return <PageSkeleton />;
  if (verification.isError) return <ErrorState error={verification.error} />;
  const { euCore, nationalPack } = verification.data;

  return (
    <div className="space-y-6">
      <VerificationSummary verification={verification.data} />
      <Card>
        <CardHeader
          title={`EU core (${euCore.version})`}
          description={`${nationalPack.pack}${nationalPack.status === 'DEMO' ? ' · demo' : ''}`}
        />
        <CardBody>
          <dl className="grid gap-4 sm:grid-cols-2">
            <Fact
              label={euCore.propertyIdentity.nationalScheme}
              value={euCore.propertyIdentity.nationalId}
              mono
            />
            <Fact
              label="Energy performance"
              value={euCore.energyPerformance.nationalClass ?? 'Not declared'}
            />
            <Fact
              label="Life-cycle GWP"
              value={
                euCore.lifeCycleGwp.kgCo2ePerM2PerYear !== null
                  ? `${euCore.lifeCycleGwp.kgCo2ePerM2PerYear} kg CO₂e/m²/yr`
                  : euCore.lifeCycleGwp.basis
              }
            />
            <Fact
              label="Evidence"
              value={`${euCore.evidence.documents} documents · ${euCore.evidence.verified} verified`}
            />
          </dl>
        </CardBody>
      </Card>
    </div>
  );
}
