import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import type { SyncResult, User } from '@greenforce/shared';
import { ExternalServiceError } from '../../common/http.js';
import { type Database, PRISMA } from '../../db/prisma.js';
import { EcovadisClient } from './ecovadis.client.js';

/** Links suppliers to their EcoVadis company id and syncs ratings from the licensed API. */
@Injectable()
export class EcovadisService {
  private lastSyncAt: Date | null = null;

  constructor(
    @Inject(PRISMA) private readonly db: Database,
    private readonly client: EcovadisClient,
  ) {}

  get configured(): boolean {
    return this.client.configured;
  }

  get lastSync(): Date | null {
    return this.lastSyncAt;
  }

  /** Links (or unlinks with null) a supplier; an unlinked supplier's stored rating is removed. */
  async link(_user: User, supplierId: string, ecovadisId: string | null): Promise<void> {
    const supplier = await this.db.supplier.findUnique({ where: { id: supplierId } });
    if (!supplier) throw new NotFoundException('Supplier not found');
    await this.db.$transaction([
      this.db.supplier.update({ where: { id: supplierId }, data: { ecovadisId } }),
      ...(ecovadisId === supplier.ecovadisId
        ? []
        : [this.db.supplierEsgRating.deleteMany({ where: { supplierId } })]),
    ]);
    if (ecovadisId && this.configured) await this.syncOne(supplierId, ecovadisId);
  }

  /** Fetches every linked supplier's scorecard. Does nothing (configured: false) without credentials. */
  async sync(): Promise<SyncResult> {
    if (!this.configured) return { configured: false, updated: 0, failed: [] };
    const suppliers = await this.db.supplier.findMany({ where: { ecovadisId: { not: null } } });
    const failed: SyncResult['failed'] = [];
    let updated = 0;
    for (const supplier of suppliers) {
      try {
        if (await this.syncOne(supplier.id, supplier.ecovadisId!)) updated += 1;
        else failed.push({ supplier: supplier.name, error: 'No scorecard shared with this account' });
      } catch (error) {
        failed.push({
          supplier: supplier.name,
          error: error instanceof ExternalServiceError ? error.message : 'Sync failed',
        });
      }
    }
    this.lastSyncAt = new Date();
    return { configured: true, updated, failed };
  }

  private async syncOne(supplierId: string, ecovadisId: string): Promise<boolean> {
    const rating = await this.client.scorecard(ecovadisId);
    if (!rating) return false;
    const data = { ...rating, fetchedAt: new Date() };
    await this.db.supplierEsgRating.upsert({
      where: { supplierId },
      create: { supplierId, ...data },
      update: data,
    });
    return true;
  }
}
