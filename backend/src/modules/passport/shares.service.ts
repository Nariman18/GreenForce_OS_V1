import { randomBytes } from 'node:crypto';
import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import {
  type CreateShareRequest,
  type PassportShare,
  publicRoutes,
  type ShareAccess,
  type SharedPassport,
  type User,
} from '@greenforce/shared';
import type { Prisma } from '../../generated/prisma/client.js';
import { sha256Hex } from '../../common/hash.js';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { type Database, PRISMA } from '../../db/prisma.js';
import { AuditService } from '../audit/audit.service.js';
import { ProjectsRepository } from '../projects/projects.repository.js';
import { PASSPORT_INCLUDE } from './passport-mapper.js';
import { PassportService, toVersion } from './passport.service.js';

const SHARE_INCLUDE = {
  passport: { select: { version: true } },
  createdBy: { select: { name: true } },
  _count: { select: { accesses: true } },
  accesses: { select: { accessedAt: true }, orderBy: { accessedAt: 'desc' }, take: 1 },
} as const satisfies Prisma.PassportShareInclude;

type ShareRow = Prisma.PassportShareGetPayload<{ include: typeof SHARE_INCLUDE }>;

const DAY_MS = 86_400_000;
const USER_AGENT_MAX = 200;

/** Who opened a public share link (no raw IP is stored). */
export interface ShareVisitor {
  ip: string | undefined;
  userAgent: string | undefined;
}

/**
 * Read-only share links for VERIFIED passports (CTO feedback P2-13). The random token is shown once; only its SHA-256
 * is stored. Every open is logged with a salted IP hash and user agent; links expire and can be revoked.
 */
@Injectable()
export class SharesService {
  constructor(
    @Inject(PRISMA) private readonly db: Database,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly repository: ProjectsRepository,
    private readonly passports: PassportService,
    private readonly audit: AuditService,
  ) {}

  async list(user: User, projectId: string): Promise<PassportShare[]> {
    await this.repository.findAccessible(projectId, user);
    const rows = await this.db.passportShare.findMany({
      where: { passport: { projectId } },
      include: SHARE_INCLUDE,
      orderBy: { createdAt: 'desc' },
    });
    return rows.map((row) => toShare(row, null));
  }

  async create(user: User, projectId: string, request: CreateShareRequest): Promise<PassportShare> {
    await this.repository.findAccessible(projectId, user);
    const passport = await this.passports.findVersion(projectId, request.version);
    if (passport.status !== 'VERIFIED')
      throw new BadRequestException('Only verified passport versions can be shared');

    const token = randomBytes(32).toString('base64url');
    const row = await this.db.passportShare.create({
      data: {
        passportId: passport.id,
        tokenHash: sha256Hex(token),
        label: request.label,
        createdById: user.id,
        expiresAt: new Date(Date.now() + request.expiresInDays * DAY_MS),
      },
      include: SHARE_INCLUDE,
    });
    await this.audit.record(
      projectId,
      user.id,
      'passport.shared',
      `Passport v${request.version} shared with "${request.label}"`,
      {
        snapshotFingerprint: passport.fingerprint,
        data: { shareId: row.id, expiresAt: row.expiresAt.toISOString() },
      },
    );
    return toShare(row, `${this.config.PUBLIC_APP_URL}${publicRoutes.share(token)}`);
  }

  async revoke(user: User, projectId: string, shareId: string): Promise<void> {
    await this.repository.findAccessible(projectId, user);
    const share = await this.findShare(projectId, shareId);
    if (share.revokedAt) return;
    await this.db.passportShare.update({ where: { id: shareId }, data: { revokedAt: new Date() } });
    await this.audit.record(
      projectId,
      user.id,
      'passport.share_revoked',
      `Share link "${share.label}" revoked`,
      {
        data: { shareId },
      },
    );
  }

  async accesses(user: User, projectId: string, shareId: string): Promise<ShareAccess[]> {
    await this.repository.findAccessible(projectId, user);
    await this.findShare(projectId, shareId);
    const rows = await this.db.passportShareAccess.findMany({
      where: { shareId },
      orderBy: { accessedAt: 'desc' },
      take: 500,
    });
    return rows.map((row) => ({ at: row.accessedAt.toISOString(), userAgent: row.userAgent }));
  }

  /** Public: opens a share link, logging the access. Unknown, expired and revoked links all look the same (404). */
  async open(token: string, visitor: ShareVisitor): Promise<SharedPassport> {
    const share = await this.db.passportShare.findUnique({
      where: { tokenHash: sha256Hex(token) },
      include: { createdBy: { select: { name: true } }, passport: { include: PASSPORT_INCLUDE } },
    });
    if (!share || share.revokedAt || share.expiresAt.getTime() < Date.now()) {
      throw new NotFoundException('This share link is invalid, expired or revoked');
    }
    await this.db.passportShareAccess.create({
      data: {
        shareId: share.id,
        // Salted so the stored hash cannot be reversed by hashing the IPv4 space.
        ipHash: visitor.ip ? sha256Hex(`${this.config.JWT_SECRET}:${visitor.ip}`) : null,
        userAgent: visitor.userAgent?.slice(0, USER_AGENT_MAX) ?? null,
      },
    });
    return {
      verification: await this.passports.verification(share.passport),
      content: toVersion(share.passport).content,
      sharedBy: share.createdBy.name,
      label: share.label,
      expiresAt: share.expiresAt.toISOString(),
    };
  }

  private async findShare(projectId: string, shareId: string) {
    const share = await this.db.passportShare.findFirst({ where: { id: shareId, passport: { projectId } } });
    if (!share) throw new NotFoundException('Share link not found');
    return share;
  }
}

function toShare(row: ShareRow, url: string | null): PassportShare {
  return {
    id: row.id,
    version: row.passport.version,
    url,
    label: row.label,
    createdBy: row.createdBy.name,
    createdAt: row.createdAt.toISOString(),
    expiresAt: row.expiresAt.toISOString(),
    revokedAt: row.revokedAt?.toISOString() ?? null,
    accessCount: row._count.accesses,
    lastAccessAt: row.accesses[0]?.accessedAt.toISOString() ?? null,
  };
}
