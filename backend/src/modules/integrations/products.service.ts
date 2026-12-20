import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
} from '@nestjs/common';
import type { AddProjectProductRequest, ProjectProduct, User } from '@greenforce/shared';
import type {
  EprelProduct as EprelRow,
  ProjectProduct as ProductRow,
} from '../../generated/prisma/client.js';
import { ExternalServiceError } from '../../common/http.js';
import { type Database, PRISMA } from '../../db/prisma.js';
import { AuditService } from '../audit/audit.service.js';
import { ProjectsRepository } from '../projects/projects.repository.js';
import { EprelClient, normaliseEnergyClass, toEprelProduct } from './eprel.client.js';

/** EPREL records are re-fetched when older than this. */
const EPREL_CACHE_DAYS = 7;
const isStale = (row: EprelRow) => Date.now() - row.fetchedAt.getTime() > EPREL_CACHE_DAYS * 86_400_000;

type ProductWithEprel = ProductRow & { eprel: EprelRow | null };

/**
 * Energy-related products installed in a project (heat pumps, ventilation units, lighting…), identified by their EPREL
 * registration number and resolved against the live EPREL database. Feeds the EU core and the sustainability score.
 */
@Injectable()
export class ProductsService {
  constructor(
    @Inject(PRISMA) private readonly db: Database,
    private readonly eprel: EprelClient,
    private readonly repository: ProjectsRepository,
    private readonly audit: AuditService,
  ) {}

  async list(user: User, projectId: string): Promise<ProjectProduct[]> {
    await this.repository.findAccessible(projectId, user);
    return this.forProject(projectId);
  }

  /** Products of a project without an access check (callers have already checked access). */
  async forProject(projectId: string): Promise<ProjectProduct[]> {
    const rows = await this.db.projectProduct.findMany({
      where: { projectId },
      include: { eprel: true },
      orderBy: { createdAt: 'asc' },
    });
    return Promise.all(rows.map((row) => this.toProjectProduct(row)));
  }

  async add(user: User, projectId: string, request: AddProjectProductRequest): Promise<ProjectProduct> {
    await this.repository.findAccessible(projectId, user, 'write');
    const existing = await this.db.projectProduct.findUnique({
      where: { projectId_registrationNumber: { projectId, registrationNumber: request.registrationNumber } },
    });
    if (existing) throw new ConflictException('This EPREL product is already listed for the project');

    const eprel = await this.fetch(request.registrationNumber).catch((error: unknown) => {
      if (error instanceof ExternalServiceError) {
        throw new BadGatewayException(`EPREL could not be reached (${error.message}). Try again shortly.`);
      }
      throw error;
    });
    if (!eprel) {
      throw new BadRequestException(
        `EPREL has no product with registration number ${request.registrationNumber}`,
      );
    }
    const row = await this.db.projectProduct.create({
      data: { projectId, registrationNumber: request.registrationNumber, label: request.label },
      include: { eprel: true },
    });
    await this.repository.touch(projectId);
    await this.audit.record(
      projectId,
      user.id,
      'product.added',
      `${request.label} added (EPREL ${request.registrationNumber})`,
      {
        data: { registrationNumber: request.registrationNumber, energyClass: eprel.energyClass },
      },
    );
    return this.toProjectProduct(row);
  }

  async remove(user: User, projectId: string, productId: string): Promise<void> {
    await this.repository.findAccessible(projectId, user, 'write');
    const removed = await this.db.projectProduct.deleteMany({ where: { id: productId, projectId } });
    if (!removed.count) return;
    await this.repository.touch(projectId);
    await this.audit.record(projectId, user.id, 'product.removed', 'Energy-related product removed', {
      data: { productId },
    });
  }

  /** Looks the model up in EPREL and caches it; null when EPREL has no such registration number. */
  private async fetch(registrationNumber: string): Promise<EprelRow | null> {
    const record = await this.eprel.lookup(registrationNumber);
    if (!record) return null;
    const fetchedAt = new Date();
    return this.db.eprelProduct.upsert({
      where: { registrationNumber },
      create: { ...record, fetchedAt },
      update: { ...record, fetchedAt },
    });
  }

  /** Refreshes stale cache entries best-effort: a failed refresh keeps the cached record and reports why. */
  private async toProjectProduct(row: ProductWithEprel): Promise<ProjectProduct> {
    let eprel = row.eprel;
    let lookupError: string | null = null;
    if (!eprel || isStale(eprel)) {
      try {
        eprel = (await this.fetch(row.registrationNumber)) ?? eprel;
        if (!eprel) lookupError = 'EPREL no longer lists this registration number';
      } catch (error) {
        lookupError = error instanceof ExternalServiceError ? error.message : 'EPREL lookup failed';
      }
    }
    const product = eprel ? toEprelProduct(eprel, await this.eprel.groupName(eprel.productGroup)) : null;
    return {
      id: row.id,
      registrationNumber: row.registrationNumber,
      label: row.label,
      product,
      normalisedScore: product ? normaliseEnergyClass(product.energyClass, product.scale) : null,
      lookupError,
    };
  }
}
