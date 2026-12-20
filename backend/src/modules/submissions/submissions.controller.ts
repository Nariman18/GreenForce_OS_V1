import { Body, Controller, Get, HttpCode, HttpStatus, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  AssignRequestSchema,
  type AssignRequest,
  type DecisionMessageRequest,
  DecisionMessageRequestSchema,
  type EntryChecklist,
  EntryChecklistSchema,
  type EvidenceReviewRequest,
  EvidenceReviewRequestSchema,
  IdSchema,
  type QueueItem,
  QueueItemSchema,
  type QueueQuery,
  QueueQuerySchema,
  type RejectRequest,
  RejectRequestSchema,
  type ReviewWorkspace,
  ReviewWorkspaceSchema,
  type RuleReview,
  type RuleReviewRequest,
  RuleReviewRequestSchema,
  RuleReviewSchema,
  type SubmissionSummary,
  SubmissionSummarySchema,
  type SubmitForReviewRequest,
  SubmitForReviewRequestSchema,
  type User,
} from '@greenforce/shared';
import { z } from 'zod';
import { CurrentUser, RequirePermission } from '../auth/auth.decorators.js';
import { ReviewService } from './review.service.js';
import { SubmissionsService } from './submissions.service.js';

const RuleIdSchema = z.string().regex(/^[A-Z]{2}-[A-Z0-9-]+$/);

/** Client side: the entry checklist, "Submit for Green Wave review", withdraw and the submission history. */
@ApiTags('submissions')
@Controller('projects/:id')
export class SubmissionsController {
  constructor(
    private readonly submissions: SubmissionsService,
    private readonly review: ReviewService,
  ) {}

  @Get('submission-checklist')
  @ApiOperation({ summary: 'What must be true before the project can be submitted for review' })
  @ApiResponse({ status: 200, standardSchema: EntryChecklistSchema })
  checklist(
    @CurrentUser() user: User,
    @Param('id', { schema: IdSchema }) projectId: string,
  ): Promise<EntryChecklist> {
    return this.submissions.checklist(user, projectId);
  }

  @Get('submissions')
  @ApiOperation({ summary: 'Submissions of the project, newest first' })
  @ApiResponse({ status: 200, standardSchema: z.array(SubmissionSummarySchema) })
  list(
    @CurrentUser() user: User,
    @Param('id', { schema: IdSchema }) projectId: string,
  ): Promise<SubmissionSummary[]> {
    return this.submissions.list(user, projectId);
  }

  @Post('submissions')
  @RequirePermission('submission.submit')
  @ApiOperation({ summary: 'Submit for Green Wave review — locks a fingerprinted snapshot of the passport' })
  @ApiResponse({ status: 201, standardSchema: SubmissionSummarySchema })
  submit(
    @CurrentUser() user: User,
    @Param('id', { schema: IdSchema }) projectId: string,
    @Body({ schema: SubmitForReviewRequestSchema }) body: SubmitForReviewRequest,
  ): Promise<SubmissionSummary> {
    return this.submissions.submit(user, projectId, body);
  }

  @Post('submissions/withdraw')
  @RequirePermission('submission.submit')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Withdraw the open submission and unlock the project' })
  @ApiResponse({ status: 200, standardSchema: SubmissionSummarySchema })
  withdraw(
    @CurrentUser() user: User,
    @Param('id', { schema: IdSchema }) projectId: string,
  ): Promise<SubmissionSummary> {
    return this.submissions.withdraw(user, projectId);
  }

  /** Kept for the CTO acceptance check (P0-01): only Green Wave reviewers can verify; clients get 403. */
  @Patch('evidence/:evidenceId/verify')
  @RequirePermission('review.itemDecision')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Reviewer only: verify or reject a document of the project under review' })
  verifyEvidence(
    @CurrentUser() user: User,
    @Param('id', { schema: IdSchema }) projectId: string,
    @Param('evidenceId', { schema: IdSchema }) evidenceId: string,
    @Body({ schema: EvidenceReviewRequestSchema }) body: EvidenceReviewRequest,
  ): Promise<void> {
    return this.review.reviewProjectEvidence(user, projectId, evidenceId, body);
  }
}

/** Green Wave staff: review queue, workspace, item-level review and decisions. */
@ApiTags('review')
@Controller('admin')
@RequirePermission('review.read')
export class ReviewController {
  constructor(private readonly review: ReviewService) {}

  @Get('queue')
  @ApiOperation({ summary: 'Review queue by tab, ordered by deadline' })
  @ApiResponse({ status: 200, standardSchema: z.array(QueueItemSchema) })
  queue(@Query({ schema: QueueQuerySchema }) query: QueueQuery): Promise<QueueItem[]> {
    return this.review.queue(query);
  }

  @Get('submissions/:submissionId')
  @ApiOperation({ summary: 'Review workspace of a submission' })
  @ApiResponse({ status: 200, standardSchema: ReviewWorkspaceSchema })
  workspace(
    @CurrentUser() user: User,
    @Param('submissionId', { schema: IdSchema }) submissionId: string,
  ): Promise<ReviewWorkspace> {
    return this.review.workspace(user, submissionId);
  }

  @Post('submissions/:submissionId/assign')
  @RequirePermission('review.itemDecision')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Assign (or unassign) the reviewer' })
  @ApiResponse({ status: 200, standardSchema: SubmissionSummarySchema })
  assign(
    @CurrentUser() user: User,
    @Param('submissionId', { schema: IdSchema }) submissionId: string,
    @Body({ schema: AssignRequestSchema }) body: AssignRequest,
  ): Promise<SubmissionSummary> {
    return this.review.assign(user, submissionId, body.assigneeId);
  }

  @Put('submissions/:submissionId/rules/:ruleId')
  @RequirePermission('review.itemDecision')
  @ApiOperation({ summary: 'Accept or query a rule of the locked snapshot (a query needs a note)' })
  @ApiResponse({ status: 200, standardSchema: RuleReviewSchema })
  reviewRule(
    @CurrentUser() user: User,
    @Param('submissionId', { schema: IdSchema }) submissionId: string,
    @Param('ruleId', { schema: RuleIdSchema }) ruleId: string,
    @Body({ schema: RuleReviewRequestSchema }) body: RuleReviewRequest,
  ): Promise<RuleReview> {
    return this.review.reviewRule(user, submissionId, ruleId, body);
  }

  @Put('submissions/:submissionId/evidence/:evidenceId')
  @RequirePermission('review.itemDecision')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Verify or reject a document of the locked snapshot (a rejection needs a note)' })
  reviewEvidence(
    @CurrentUser() user: User,
    @Param('submissionId', { schema: IdSchema }) submissionId: string,
    @Param('evidenceId', { schema: IdSchema }) evidenceId: string,
    @Body({ schema: EvidenceReviewRequestSchema }) body: EvidenceReviewRequest,
  ): Promise<void> {
    return this.review.reviewEvidence(user, submissionId, evidenceId, body);
  }

  @Post('submissions/:submissionId/accept-passing')
  @RequirePermission('review.itemDecision')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Accept every pending rule that passes in the snapshot' })
  @ApiResponse({ status: 200, standardSchema: z.object({ accepted: z.number().int() }) })
  async acceptPassing(
    @CurrentUser() user: User,
    @Param('submissionId', { schema: IdSchema }) submissionId: string,
  ): Promise<{ accepted: number }> {
    return { accepted: await this.review.acceptPassing(user, submissionId) };
  }

  @Post('submissions/:submissionId/approve')
  @RequirePermission('review.approve')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Approve — issues the sealed verified passport, or awaits a second approver (CC3+/BK3+)',
  })
  @ApiResponse({ status: 200, standardSchema: SubmissionSummarySchema })
  approve(
    @CurrentUser() user: User,
    @Param('submissionId', { schema: IdSchema }) submissionId: string,
    @Body({ schema: DecisionMessageRequestSchema }) body: DecisionMessageRequest,
  ): Promise<SubmissionSummary> {
    return this.review.approve(user, submissionId, body);
  }

  @Post('submissions/:submissionId/second-approve')
  @RequirePermission('review.secondApprove')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Countersign a first approval (must be a different approver)' })
  @ApiResponse({ status: 200, standardSchema: SubmissionSummarySchema })
  secondApprove(
    @CurrentUser() user: User,
    @Param('submissionId', { schema: IdSchema }) submissionId: string,
    @Body({ schema: DecisionMessageRequestSchema }) body: DecisionMessageRequest,
  ): Promise<SubmissionSummary> {
    return this.review.secondApprove(user, submissionId, body);
  }

  @Post('submissions/:submissionId/request-changes')
  @RequirePermission('review.requestChanges')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Send queried rules and rejected documents back to the client (unlocks the project)',
  })
  @ApiResponse({ status: 200, standardSchema: SubmissionSummarySchema })
  requestChanges(
    @CurrentUser() user: User,
    @Param('submissionId', { schema: IdSchema }) submissionId: string,
    @Body({ schema: DecisionMessageRequestSchema }) body: DecisionMessageRequest,
  ): Promise<SubmissionSummary> {
    return this.review.requestChanges(user, submissionId, body);
  }

  @Post('submissions/:submissionId/reject')
  @RequirePermission('review.reject')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reject with a reason code and a note' })
  @ApiResponse({ status: 200, standardSchema: SubmissionSummarySchema })
  reject(
    @CurrentUser() user: User,
    @Param('submissionId', { schema: IdSchema }) submissionId: string,
    @Body({ schema: RejectRequestSchema }) body: RejectRequest,
  ): Promise<SubmissionSummary> {
    return this.review.reject(user, submissionId, body);
  }
}
