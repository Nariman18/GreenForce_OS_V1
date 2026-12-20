import type { SubmissionSummary, SustainabilityScore } from '@greenforce/shared';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { ChangeRequestList, SlaBadge, SubmissionTimeline } from '@/components/review-status';
import { SustainabilityCard } from '@/components/sustainability-card';
import { WorkflowStrip } from '@/components/workflow-steps';

const submission: SubmissionSummary = {
  id: '00000000-0000-4000-8000-000000000001',
  projectId: '00000000-0000-4000-8000-000000000002',
  number: 2,
  status: 'APPROVED',
  resubmission: true,
  snapshotFingerprint: 'a'.repeat(64),
  submittedBy: 'Client Admin',
  submittedAt: '2026-11-20T10:00:00.000Z',
  dueAt: '2026-11-27T10:00:00.000Z',
  hoursRemaining: null,
  atRisk: false,
  assignee: { id: '00000000-0000-4000-8000-000000000003', name: 'Analyst', role: 'GW_ANALYST' },
  requiresSecondApproval: true,
  firstApprover: { id: '00000000-0000-4000-8000-000000000004', name: 'Head', role: 'GW_HEAD' },
  secondApprover: { id: '00000000-0000-4000-8000-000000000005', name: 'Admin', role: 'GW_ADMIN' },
  decidedAt: '2026-11-21T10:00:00.000Z',
  decisionMessage: 'Countersigned.',
  rejectReason: null,
  changeRequests: [],
  passportVersion: 1,
};

describe('WorkflowStrip', () => {
  it('shows one list of nine steps ending in review and the verified passport (P1-04)', () => {
    render(<WorkflowStrip current="review" />);
    const steps = screen.getAllByRole('listitem');
    expect(steps).toHaveLength(9);
    expect(steps[7]).toHaveTextContent('8Green Wave review');
    expect(steps[8]).toHaveTextContent('9Verified passport');
  });
});

describe('review status', () => {
  it('shows a decided submission with both approvers and the issued passport', () => {
    render(<SubmissionTimeline submissions={[submission]} />);
    expect(screen.getByText('Submission #2 (resubmission)')).toBeInTheDocument();
    expect(screen.getByText('Approved by Head, countersigned by Admin')).toBeInTheDocument();
    expect(screen.getByText(/verified passport v1/)).toBeInTheDocument();
  });

  it('flags a submission inside the 60-hour window and an overdue one', () => {
    const { rerender } = render(
      <SlaBadge submission={{ ...submission, hoursRemaining: 30, atRisk: true }} />,
    );
    expect(screen.getByText(/30 h left/)).toBeInTheDocument();
    rerender(<SlaBadge submission={{ ...submission, hoursRemaining: -5, atRisk: true }} />);
    expect(screen.getByText('Overdue by 5 h')).toBeInTheDocument();
  });

  it('links each requested change to where the client fixes it', () => {
    render(
      <ChangeRequestList
        projectId="p1"
        items={[
          {
            kind: 'rule',
            ruleId: 'DK-ENERGY-RENO',
            evidenceId: null,
            title: 'BR18 §280',
            note: 'Add the roof U-value.',
          },
          {
            kind: 'evidence',
            ruleId: 'DK-FIRE',
            evidenceId: '00000000-0000-4000-8000-000000000009',
            title: 'fire.pdf',
            note: 'Wrong address.',
          },
        ]}
      />,
    );
    expect(screen.getByRole('link', { name: 'Open rule' })).toHaveAttribute(
      'href',
      '/projects/p1/requirements#DK-ENERGY-RENO',
    );
    expect(screen.getByRole('link', { name: 'Upload a corrected file' })).toHaveAttribute(
      'href',
      '/projects/p1/evidence#DK-FIRE',
    );
  });
});

describe('SustainabilityCard', () => {
  it('labels the grade as a preview and shows each pillar with its weight', () => {
    const score: SustainabilityScore = {
      score: 58,
      grade: 'D',
      pillars: [
        {
          key: 'embodiedCarbon',
          label: 'Embodied carbon',
          weight: 0.35,
          score: 70,
          inputs: ['LCA 7.35 vs 7.5'],
        },
        { key: 'operationalEnergy', label: 'Operational energy', weight: 0.25, score: 60, inputs: [] },
        { key: 'supplierEsg', label: 'Supplier ESG', weight: 0.25, score: 25, inputs: [] },
        {
          key: 'verifiedDocumentation',
          label: 'Verified documentation',
          weight: 0.15,
          score: 80,
          inputs: [],
        },
      ],
      flags: ['Nordisk Beton has no EcoVadis rating (counted as 25).'],
      preview: true,
      note: 'Illustrative preview.',
    };
    render(<SustainabilityCard score={score} />);
    expect(screen.getByLabelText('Sustainability grade D')).toBeInTheDocument();
    expect(screen.getByText('Preview')).toBeInTheDocument();
    expect(screen.getByRole('progressbar', { name: 'Supplier ESG' })).toHaveAttribute('aria-valuenow', '25');
    expect(screen.getByText(/no EcoVadis rating/)).toBeInTheDocument();
  });
});
