import type { PassportSeal, PassportVersionSummary } from '@greenforce/shared';
import type { PassportSnapshot, Prisma } from '../../generated/prisma/client.js';
import type { SealPayload } from '../seal/seal.service.js';

/** Relations every passport version read needs; pass to Prisma `include`. */
export const PASSPORT_INCLUDE = {
  issuedBy: { select: { name: true } },
  countersigner: { select: { name: true } },
  submission: { select: { number: true } },
} as const satisfies Prisma.PassportSnapshotInclude;

export type PassportRow = Prisma.PassportSnapshotGetPayload<{ include: typeof PASSPORT_INCLUDE }>;

export function sealOf(row: PassportSnapshot): PassportSeal | null {
  if (!row.sealLevel || !row.sealSignature || !row.sealedAt) return null;
  return {
    level: row.sealLevel,
    provider: row.sealProvider ?? 'Unknown',
    algorithm: row.sealAlgorithm ?? 'Unknown',
    keyId: row.sealKeyId ?? 'Unknown',
    signature: row.sealSignature,
    sealedAt: row.sealedAt.toISOString(),
  };
}

/** The payload a version's seal was computed over (see SealService). */
export const sealPayloadOf = (
  row: PassportSnapshot,
  greenforceId: string,
  seal: PassportSeal,
): SealPayload => ({
  greenforceId,
  version: row.version,
  fingerprint: row.fingerprint,
  sealedAt: seal.sealedAt,
});

export function toVersionSummary(row: PassportRow): PassportVersionSummary {
  return {
    id: row.id,
    version: row.version,
    status: row.status,
    fingerprint: row.fingerprint,
    previousFingerprint: row.previousFingerprint,
    readinessOverall: row.readinessOverall,
    submissionNumber: row.submission?.number ?? null,
    approvedBy: row.issuedBy.name,
    countersignedBy: row.countersigner?.name ?? null,
    issuedAt: row.issuedAt.toISOString(),
    seal: sealOf(row),
  };
}
