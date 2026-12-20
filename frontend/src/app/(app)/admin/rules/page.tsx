'use client';

import { JURISDICTION_LABELS, RULE_CATEGORY_LABELS, type RuleLibraryEntry } from '@greenforce/shared';
import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardHeader } from '@/components/ui/card';
import { Alert, ErrorState, Skeleton } from '@/components/ui/feedback';
import { Input } from '@/components/ui/field';
import { Table, Td } from '@/components/ui/table';
import { useRuleLibrary, useSignOff } from '@/lib/admin-queries';
import { useCan } from '@/lib/access';
import { formatDate } from '@/lib/format';

const STATUS: Record<RuleLibraryEntry['status'], { label: string; tone: 'success' | 'warning' | 'danger' }> =
  {
    SIGNED_OFF: { label: 'Signed off', tone: 'success' },
    NOT_SIGNED_OFF: { label: 'Not signed off', tone: 'warning' },
    REVIEW_DUE: { label: 'Review due', tone: 'danger' },
  };

/** Default next review one year out. */
const nextYear = () => {
  const date = new Date();
  date.setUTCFullYear(date.getUTCFullYear() + 1);
  return date.toISOString().slice(0, 10);
};

function SignOff({ rule }: { rule: RuleLibraryEntry }) {
  const signOff = useSignOff();
  const [nextReviewAt, setNextReviewAt] = useState(nextYear);
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <Input
        type="date"
        aria-label={`Next review of ${rule.code}`}
        value={nextReviewAt}
        onChange={(event) => setNextReviewAt(event.target.value)}
        className="h-8 w-36 text-xs"
      />
      <Button
        size="sm"
        variant="secondary"
        loading={signOff.isPending}
        onClick={() => signOff.mutate({ ruleId: rule.ruleId, version: rule.version, nextReviewAt })}
      >
        Sign off v{rule.version}
      </Button>
      {signOff.isError && <span className="text-xs text-rose-700">{signOff.error.message}</span>}
    </div>
  );
}

/** Rule library with versions and Head of Compliance sign-off (CTO feedback P1-10). */
export default function RulesPage() {
  const rules = useRuleLibrary();
  const canSignOff = useCan('rules.signOff');
  return (
    <div className="space-y-4">
      <Alert tone="info">
        Rules are code; a sign-off records that the Head of Compliance approved a specific rule version and
        when it is next reviewed. Rule cards and passports show this provenance. Germany remains a
        demonstration pack.
      </Alert>
      <Card>
        <CardHeader title="Rule library" />
        {rules.isPending && <Skeleton className="m-5 h-40" />}
        {rules.isError && <ErrorState error={rules.error} onRetry={() => rules.refetch()} />}
        {rules.data && (
          <Table
            headers={[
              'Rule',
              'Jurisdiction',
              'Version',
              'Status',
              'Signed off',
              'Next review',
              canSignOff ? 'Sign-off' : '',
            ]}
            minWidth="64rem"
          >
            {rules.data.map((rule) => (
              <tr key={rule.ruleId}>
                <Td>
                  <p className="font-medium">{rule.title}</p>
                  <p className="text-xs text-muted">
                    <span className="font-mono">{rule.code}</span> · {RULE_CATEGORY_LABELS[rule.category]}
                  </p>
                </Td>
                <Td>{JURISDICTION_LABELS[rule.jurisdiction]}</Td>
                <Td className="font-mono text-xs">{rule.version}</Td>
                <Td>
                  <Badge tone={STATUS[rule.status].tone}>{STATUS[rule.status].label}</Badge>
                </Td>
                <Td className="text-xs text-muted">
                  {rule.signedOffBy ? `${rule.signedOffBy}, ${formatDate(rule.signedOffAt)}` : '—'}
                </Td>
                <Td className="text-xs">{formatDate(rule.nextReviewAt)}</Td>
                <Td>{canSignOff && rule.status !== 'SIGNED_OFF' && <SignOff rule={rule} />}</Td>
              </tr>
            ))}
          </Table>
        )}
      </Card>
    </div>
  );
}
