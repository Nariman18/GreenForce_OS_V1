import { createHash } from 'node:crypto';

/** SHA-256 hex digest — evidence fingerprints, passport fingerprints, share-token and IP hashes. */
export const sha256Hex = (data: Buffer | string): string => createHash('sha256').update(data).digest('hex');
