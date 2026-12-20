import { Inject, Injectable } from '@nestjs/common';
import type { AuditEvent } from '@greenforce/shared';
import type { Prisma } from '../../generated/prisma/client.js';
import { type Database, PRISMA } from '../../db/prisma.js';

export type AuditEventType =
  | 'project.created'
  | 'project.setup_updated'
  | 'project.measurements_updated'
  | 'evidence.uploaded'
  | 'evidence.linked'
  | 'evidence.removed'
  | 'material.selected'
  | 'material.deselected'
  | 'material.swapped'
  | 'product.added'
  | 'product.removed'
  | 'submission.submitted'
  | 'submission.withdrawn'
  | 'review.assigned'
  | 'review.rule'
  | 'review.evidence'
  | 'review.first_approval'
  | 'review.approved'
  | 'review.changes_requested'
  | 'review.rejected'
  | 'passport.shared'
  | 'passport.share_revoked'
  | 'rule.signed_off'
  | 'supplier.ecovadis_linked';

/** Review actions are logged against the locked snapshot they were taken on. */
export interface AuditContext {
  submissionId?: string;
  snapshotFingerprint?: string;
  data?: Prisma.InputJsonObject;
}

const INCLUDE = { actor: { select: { name: true } }, project: { select: { name: true } } } as const;

type EventRow = Prisma.AuditEventGetPayload<{ include: typeof INCLUDE }>;

const toAuditEvent = (event: EventRow): AuditEvent => ({
  id: event.id,
  type: event.type,
  summary: event.summary,
  actor: event.actor.name,
  projectId: event.projectId,
  projectName: event.project?.name ?? null,
  snapshotFingerprint: event.snapshotFingerprint,
  createdAt: event.createdAt.toISOString(),
});

/** Append-only history; feeds the project history, the passport and the admin audit log. */
@Injectable()
export class AuditService {
  constructor(@Inject(PRISMA) private readonly db: Database) {}

  /** `projectId` is null for governance events that are not about one project. */
  async record(
    projectId: string | null,
    actorId: string,
    type: AuditEventType,
    summary: string,
    context: AuditContext = {},
  ): Promise<void> {
    await this.db.auditEvent.create({
      data: {
        projectId,
        actorId,
        type,
        summary,
        data: context.data,
        submissionId: context.submissionId,
        snapshotFingerprint: context.snapshotFingerprint,
      },
    });
  }

  async list(projectId: string, limit = 100): Promise<AuditEvent[]> {
    const rows = await this.db.auditEvent.findMany({
      where: { projectId },
      include: INCLUDE,
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return rows.map(toAuditEvent);
  }

  async listAll(limit: number): Promise<AuditEvent[]> {
    const rows = await this.db.auditEvent.findMany({
      include: INCLUDE,
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
    return rows.map(toAuditEvent);
  }
}
