'use client';

import { FileStack } from 'lucide-react';
import { ButtonLink } from '@/components/ui/button';
import { Card, CardBody, CardHeader } from '@/components/ui/card';
import { EmptyState, ErrorState, PageSkeleton } from '@/components/ui/feedback';
import { ProgressBar } from '@/components/ui/progress';
import { VerdictBadge } from '@/components/verdict-badge';
import { useProjectEditable } from '@/lib/access';
import { useCompliance, useProject, useProjectMaterials } from '@/lib/queries';
import { useProjectId } from '../project-context';
import { RequirementRow } from './requirement-row';

export default function EvidencePage() {
  const id = useProjectId();
  const compliance = useCompliance(id);
  const materials = useProjectMaterials(id);
  const project = useProject(id);
  const { editable } = useProjectEditable(project.data);

  if (compliance.isPending) return <PageSkeleton />;
  if (compliance.isError) return <ErrorState error={compliance.error} onRetry={() => compliance.refetch()} />;

  const result = compliance.data;
  const rules = result.rules.filter((rule) => rule.applicability === 'APPLIES' && rule.evidence.length > 0);
  const selected =
    materials.data?.recommendations.filter((entry) => entry.selected).map((entry) => entry.material) ?? [];
  const { proofProvided, proofVerified } = result.readiness;
  const bars = [
    { label: 'Provided', part: proofProvided },
    { label: 'Verified by Green Wave', part: proofVerified },
  ];

  return (
    <div className="space-y-6">
      <Card className="p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h2 className="font-semibold">Requirement → Evidence → Status</h2>
            <p className="mt-0.5 text-sm text-muted">
              Every document is fingerprinted with SHA-256 on upload. Only a Green Wave reviewer can verify a
              document — submit the project for review when everything is provided.
            </p>
          </div>
          <div className="w-full space-y-2 sm:w-72">
            {bars.map(({ label, part }) => (
              <div key={label}>
                <div className="mb-1 flex justify-between text-sm">
                  <span className="font-medium">{label}</span>
                  <span className="tabular-nums text-muted">
                    {part.done}/{part.total} · {part.pct}%
                  </span>
                </div>
                <ProgressBar value={part.pct} label={label} />
              </div>
            ))}
          </div>
        </div>
      </Card>

      {rules.length === 0 ? (
        <EmptyState
          icon={FileStack}
          title="No evidence required yet"
          description="Evidence requirements appear once rules apply. Complete the project setup to decide which rules apply."
          action={<ButtonLink href={`/projects/${id}/setup`}>Go to setup</ButtonLink>}
        />
      ) : (
        rules.map((rule) => (
          <Card key={rule.ruleId} id={rule.ruleId} className="scroll-mt-24">
            <CardHeader
              title={rule.title}
              description={
                <>
                  <span className="font-mono">{rule.code}</span> ·{' '}
                  {rule.evidence.filter((e) => e.status === 'PROVIDED' || e.status === 'VERIFIED').length}/
                  {rule.evidence.length} provided
                </>
              }
              action={<VerdictBadge verdict={rule.verdict} />}
            />
            <CardBody className="divide-y divide-line">
              {rule.evidence.map((entry) => (
                <RequirementRow
                  key={entry.requirement.key}
                  projectId={id}
                  ruleId={rule.ruleId}
                  entry={entry}
                  selectedMaterials={selected}
                  editable={editable}
                />
              ))}
            </CardBody>
          </Card>
        ))
      )}
    </div>
  );
}
