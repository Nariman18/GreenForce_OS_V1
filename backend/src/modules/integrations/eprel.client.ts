import { Inject, Injectable } from '@nestjs/common';
import type { EprelProduct } from '@greenforce/shared';
import type { EprelProduct as EprelRow } from '../../generated/prisma/client.js';
import { fetchJson, type FetchJsonOptions } from '../../common/http.js';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';

/** EU energy-label classes, best first. EPREL encodes "+" as "P" (e.g. "APPP" = A+++). */
const CLASS_ORDER = ['A+++', 'A++', 'A+', 'A', 'B', 'C', 'D', 'E', 'F', 'G'] as const;

export const decodeEnergyClass = (code: string | null | undefined): string | null =>
  code ? code.replace(/P/g, '+') : null;

/** "A_G" → [A…G]; "APPP_D" → [A+++…D]. Unknown ranges fall back to the A–G rescaled label. */
export function energyClassScale(range: string | null | undefined): string[] {
  const [best, worst] = (range ?? 'A_G').split('_').map(decodeEnergyClass);
  const from = CLASS_ORDER.indexOf(best as (typeof CLASS_ORDER)[number]);
  const to = CLASS_ORDER.indexOf(worst as (typeof CLASS_ORDER)[number]);
  return from >= 0 && to >= from ? CLASS_ORDER.slice(from, to + 1) : CLASS_ORDER.slice(3);
}

/** Class position on its own scale: best = 100, worst = 0 (EPREL class normalisation for the sustainability score). */
export function normaliseEnergyClass(energyClass: string | null, scale: string[]): number | null {
  const index = energyClass ? scale.indexOf(energyClass) : -1;
  if (index < 0) return null;
  return scale.length === 1 ? 100 : Math.round(((scale.length - 1 - index) / (scale.length - 1)) * 100);
}

/** What GreenForce keeps from an EPREL model record. */
export type EprelRecord = Omit<EprelRow, 'fetchedAt'>;

interface EprelApiProduct {
  eprelRegistrationNumber?: string;
  productGroup?: string;
  supplierOrTrademark?: string | null;
  modelIdentifier?: string | null;
  energyClass?: string | null;
  energyClassRange?: string | null;
  status?: string | null;
}

interface EprelApiGroup {
  url_code: string;
  name: string;
}

/**
 * Client for the public EPREL API (https://eprel.ec.europa.eu). `GET /product/{registrationNumber}` returns the
 * public model record for any product group without an API key; `GET /product-groups` lists the groups.
 */
@Injectable()
export class EprelClient {
  private groups: Promise<Map<string, string>> | null = null;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  private get options(): FetchJsonOptions {
    const headers: Record<string, string> = this.config.EPREL_API_KEY
      ? { 'x-api-key': this.config.EPREL_API_KEY }
      : {};
    return { service: 'EPREL', timeoutMs: this.config.EXTERNAL_TIMEOUT_MS, headers };
  }

  /** The model record, or null when EPREL has no such registration number. */
  async lookup(registrationNumber: string): Promise<EprelRecord | null> {
    const body = await fetchJson<EprelApiProduct>(
      `${this.config.EPREL_API_URL}/product/${encodeURIComponent(registrationNumber)}`,
      this.options,
    );
    if (!body?.productGroup) return null;
    return {
      registrationNumber,
      productGroup: body.productGroup,
      supplierOrTrademark: body.supplierOrTrademark ?? null,
      modelIdentifier: body.modelIdentifier ?? null,
      energyClass: body.energyClass ?? null,
      energyClassRange: body.energyClassRange ?? null,
      status: body.status ?? null,
    };
  }

  /** Product group display names by URL code (cached for the process; a failed load is retried next time). */
  async groupName(urlCode: string): Promise<string | null> {
    this.groups ??= fetchJson<EprelApiGroup[]>(`${this.config.EPREL_API_URL}/product-groups`, this.options)
      .then((groups) => new Map((groups ?? []).map((group) => [group.url_code, group.name])))
      .catch((error: unknown) => {
        this.groups = null;
        throw error;
      });
    return (await this.groups.catch(() => new Map<string, string>())).get(urlCode) ?? null;
  }

  /** Public product page on the EPREL website. */
  static productUrl(productGroup: string, registrationNumber: string): string {
    return `https://eprel.ec.europa.eu/screen/product/${productGroup}/${registrationNumber}`;
  }

  get searchEnabled(): boolean {
    return Boolean(this.config.EPREL_API_KEY);
  }
}

/** Maps a cached EPREL row to the API shape. */
export function toEprelProduct(row: EprelRow, groupName: string | null): EprelProduct {
  return {
    registrationNumber: row.registrationNumber,
    productGroup: row.productGroup,
    productGroupName: groupName,
    supplierOrTrademark: row.supplierOrTrademark,
    modelIdentifier: row.modelIdentifier,
    energyClass: decodeEnergyClass(row.energyClass),
    scale: energyClassScale(row.energyClassRange),
    status: row.status,
    fetchedAt: row.fetchedAt.toISOString(),
    url: EprelClient.productUrl(row.productGroup, row.registrationNumber),
  };
}
