import { Inject, Injectable } from '@nestjs/common';
import { ExternalServiceError, fetchJson } from '../../common/http.js';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';

/** A rating as stored in SupplierEsgRating (scores 0–100). */
export interface EcovadisRating {
  overallScore: number;
  environment: number | null;
  laborHumanRights: number | null;
  ethics: number | null;
  sustainableProcurement: number | null;
  medal: string | null;
  validUntil: Date | null;
}

type Json = Record<string, unknown>;

const SERVICE = 'EcoVadis';
const TOKEN_MARGIN_MS = 60_000;

/** First numeric value among candidate keys (the licensed API's field names are confirmed at onboarding). */
function pickScore(source: Json, keys: string[]): number | null {
  for (const key of keys) {
    const value = source[key];
    const number = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : NaN;
    if (Number.isFinite(number) && number >= 0 && number <= 100) return number;
  }
  return null;
}

function pickString(source: Json, keys: string[]): string | null {
  for (const key of keys) {
    if (typeof source[key] === 'string' && source[key]) return source[key] as string;
  }
  return null;
}

/** Maps a scorecard response: overall score plus the four EcoVadis themes (ENV, LAB, ETH, SUP). */
export function toEcovadisRating(body: Json): EcovadisRating {
  const themes = (typeof body.themes === 'object' && body.themes !== null ? body.themes : body) as Json;
  const overallScore = pickScore(body, ['overallScore', 'globalScore', 'score']);
  if (overallScore === null) throw new ExternalServiceError(SERVICE, 'scorecard has no overall score');
  const validUntil = pickString(body, ['validUntil', 'expirationDate', 'scorecardExpirationDate']);
  return {
    overallScore,
    environment: pickScore(themes, ['environment', 'ENV', 'env']),
    laborHumanRights: pickScore(themes, ['laborHumanRights', 'labor', 'LAB', 'lab']),
    ethics: pickScore(themes, ['ethics', 'ETH', 'eth']),
    sustainableProcurement: pickScore(themes, ['sustainableProcurement', 'SUP', 'sup']),
    medal: pickString(body, ['medal', 'badge']),
    validUntil: validUntil && !Number.isNaN(Date.parse(validUntil)) ? new Date(validUntil) : null,
  };
}

/**
 * Client for the licensed EcoVadis API (company-level sustainability ratings). Authenticates with the API user's
 * credentials (OAuth2 password grant) and reads a supplier's scorecard by its EcoVadis id. Without credentials
 * `configured` is false and nothing is fetched — suppliers then show as "Not rated"; no rating is ever invented.
 */
@Injectable()
export class EcovadisClient {
  private token: { value: string; expiresAt: number } | null = null;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  get configured(): boolean {
    const { ECOVADIS_API_URL, ECOVADIS_USERNAME, ECOVADIS_PASSWORD } = this.config;
    return Boolean(ECOVADIS_API_URL && ECOVADIS_USERNAME && ECOVADIS_PASSWORD);
  }

  async scorecard(ecovadisId: string): Promise<EcovadisRating | null> {
    if (!this.configured) throw new ExternalServiceError(SERVICE, 'API credentials are not configured');
    const path = this.config.ECOVADIS_SCORECARD_PATH.replace('{id}', encodeURIComponent(ecovadisId));
    const body = await fetchJson<Json>(`${this.config.ECOVADIS_API_URL}${path}`, {
      service: SERVICE,
      timeoutMs: this.config.EXTERNAL_TIMEOUT_MS,
      headers: { Authorization: `Bearer ${await this.accessToken()}` },
    });
    return body ? toEcovadisRating(body) : null;
  }

  private async accessToken(): Promise<string> {
    if (this.token && this.token.expiresAt - TOKEN_MARGIN_MS > Date.now()) return this.token.value;
    const body = await fetchJson<{ access_token?: string; expires_in?: number }>(
      `${this.config.ECOVADIS_API_URL}${this.config.ECOVADIS_TOKEN_PATH}`,
      {
        service: SERVICE,
        timeoutMs: this.config.EXTERNAL_TIMEOUT_MS,
        method: 'POST',
        form: {
          grant_type: 'password',
          username: this.config.ECOVADIS_USERNAME!,
          password: this.config.ECOVADIS_PASSWORD!,
        },
      },
    );
    if (!body?.access_token) throw new ExternalServiceError(SERVICE, 'authentication failed');
    this.token = { value: body.access_token, expiresAt: Date.now() + (body.expires_in ?? 3600) * 1000 };
    return this.token.value;
  }
}
