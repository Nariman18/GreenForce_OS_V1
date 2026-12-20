import {
  createHash,
  createPrivateKey,
  createPublicKey,
  type KeyObject,
  sign as signData,
  verify as verifyData,
  X509Certificate,
} from 'node:crypto';
import { Inject, Injectable, Logger } from '@nestjs/common';
import type { PassportSeal } from '@greenforce/shared';
import { fetchJson } from '../../common/http.js';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { canonicalJson } from '../passport/fingerprint.js';

/** What a seal signs: the passport fingerprint bound to its identity and issue time. */
export interface SealPayload {
  greenforceId: string;
  version: number;
  fingerprint: string;
  sealedAt: string;
}

export const sealPayloadBytes = (payload: SealPayload): Buffer => Buffer.from(canonicalJson(payload));

/** PKCS#8 DER prefix for a raw 32-byte Ed25519 seed (RFC 8410). */
const ED25519_PKCS8_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');
const SHA256_OID = '2.16.840.1.101.3.4.2.1';

interface CscCredentialInfo {
  key?: { algo?: string[] };
  cert?: { certificates?: string[] };
}

/**
 * Seals verified passports.
 * - ADVANCED (default): an Ed25519 signature under GreenForce's own key, published as a JWKS so anyone can verify.
 * - QUALIFIED: when a QTSP is configured, the payload hash is signed remotely through the Cloud Signature Consortium
 *   API v2 (`/csc/v2/signatures/signHash`) with the QTSP-held seal credential, verified against its certificate.
 */
@Injectable()
export class SealService {
  private readonly logger = new Logger(SealService.name);
  private readonly privateKey: KeyObject;
  private readonly publicKey: KeyObject;
  readonly keyId: string;
  private qtspToken: { value: string; expiresAt: number } | null = null;
  private qtspCertificate: Promise<X509Certificate> | null = null;

  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {
    if (config.SEAL_PRIVATE_KEY) {
      this.privateKey = createPrivateKey(config.SEAL_PRIVATE_KEY.replace(/\\n/g, '\n'));
      if (this.privateKey.asymmetricKeyType !== 'ed25519')
        throw new Error('SEAL_PRIVATE_KEY must be an Ed25519 key');
    } else {
      // Deterministic development key so seals survive restarts; never acceptable outside development.
      const seed = createHash('sha256').update(`greenforce-seal:${config.JWT_SECRET}`).digest();
      this.privateKey = createPrivateKey({
        key: Buffer.concat([ED25519_PKCS8_PREFIX, seed]),
        format: 'der',
        type: 'pkcs8',
      });
      if (config.NODE_ENV !== 'test') {
        this.logger.warn('SEAL_PRIVATE_KEY is not set — passports are sealed with a development key.');
      }
    }
    this.publicKey = createPublicKey(this.privateKey);
    const raw = this.publicKey.export({ format: 'jwk' }).x!;
    this.keyId =
      config.SEAL_KEY_ID ?? `gf-seal-${createHash('sha256').update(raw).digest('hex').slice(0, 12)}`;
  }

  get qualified(): boolean {
    const { QTSP_CSC_URL, QTSP_CLIENT_ID, QTSP_CLIENT_SECRET, QTSP_CREDENTIAL_ID } = this.config;
    return Boolean(QTSP_CSC_URL && QTSP_CLIENT_ID && QTSP_CLIENT_SECRET && QTSP_CREDENTIAL_ID);
  }

  get provider(): string {
    return this.qualified ? this.config.QTSP_PROVIDER_NAME : 'GreenForce (own key)';
  }

  async seal(payload: SealPayload): Promise<PassportSeal> {
    const bytes = sealPayloadBytes(payload);
    if (this.qualified) {
      return {
        level: 'QUALIFIED',
        provider: this.config.QTSP_PROVIDER_NAME,
        algorithm: 'CSC signHash (SHA-256)',
        keyId: this.config.QTSP_CREDENTIAL_ID!,
        signature: await this.cscSignHash(createHash('sha256').update(bytes).digest('base64')),
        sealedAt: payload.sealedAt,
      };
    }
    return {
      level: 'ADVANCED',
      provider: this.provider,
      algorithm: 'Ed25519',
      keyId: this.keyId,
      signature: signData(null, bytes, this.privateKey).toString('base64'),
      sealedAt: payload.sealedAt,
    };
  }

  /** True when the signature verifies for this payload under the key the seal names. */
  async verify(seal: PassportSeal, payload: SealPayload): Promise<boolean> {
    const bytes = sealPayloadBytes(payload);
    const signature = Buffer.from(seal.signature, 'base64');
    try {
      if (seal.level === 'ADVANCED') {
        return seal.keyId === this.keyId && verifyData(null, bytes, this.publicKey, signature);
      }
      if (!this.qualified || seal.keyId !== this.config.QTSP_CREDENTIAL_ID) return false;
      const certificate = await this.cscCertificate();
      return verifyData('sha256', bytes, certificate.publicKey, signature);
    } catch {
      return false;
    }
  }

  /** The public seal key as a JSON Web Key Set (RFC 7517 / RFC 8037). */
  jwks(): { keys: Record<string, string>[] } {
    const jwk = this.publicKey.export({ format: 'jwk' });
    return { keys: [{ kty: jwk.kty!, crv: jwk.crv!, x: jwk.x!, kid: this.keyId, use: 'sig', alg: 'EdDSA' }] };
  }

  /* ── CSC API v2 ─────────────────────────────────────────────────────── */

  private csc(path: string, body: unknown, token?: string) {
    return fetchJson<Record<string, unknown>>(`${this.config.QTSP_CSC_URL}${path}`, {
      service: this.config.QTSP_PROVIDER_NAME,
      timeoutMs: this.config.EXTERNAL_TIMEOUT_MS,
      method: 'POST',
      ...(token
        ? { headers: { Authorization: `Bearer ${token}` }, body }
        : { form: body as Record<string, string> }),
    });
  }

  private async cscToken(): Promise<string> {
    if (this.qtspToken && this.qtspToken.expiresAt - 60_000 > Date.now()) return this.qtspToken.value;
    const body = await this.csc('/oauth2/token', {
      grant_type: 'client_credentials',
      client_id: this.config.QTSP_CLIENT_ID!,
      client_secret: this.config.QTSP_CLIENT_SECRET!,
      scope: 'credential',
    });
    if (typeof body?.access_token !== 'string') throw new Error('QTSP authentication failed');
    this.qtspToken = {
      value: body.access_token,
      expiresAt: Date.now() + Number(body.expires_in ?? 3600) * 1000,
    };
    return this.qtspToken.value;
  }

  private async cscInfo(): Promise<CscCredentialInfo> {
    const info = await this.csc(
      '/csc/v2/credentials/info',
      { credentialID: this.config.QTSP_CREDENTIAL_ID, certificates: 'single' },
      await this.cscToken(),
    );
    return (info ?? {}) as CscCredentialInfo;
  }

  private cscCertificate(): Promise<X509Certificate> {
    this.qtspCertificate ??= this.cscInfo().then((info) => {
      const der = info.cert?.certificates?.[0];
      if (!der) throw new Error('QTSP credential has no certificate');
      return new X509Certificate(Buffer.from(der, 'base64'));
    });
    return this.qtspCertificate;
  }

  private async cscSignHash(hash: string): Promise<string> {
    const token = await this.cscToken();
    const info = await this.cscInfo();
    const signAlgo = info.key?.algo?.[0];
    if (!signAlgo) throw new Error('QTSP credential does not report a signing algorithm');
    const body = await this.csc(
      '/csc/v2/signatures/signHash',
      {
        credentialID: this.config.QTSP_CREDENTIAL_ID,
        hashes: [hash],
        hashAlgorithmOID: SHA256_OID,
        signAlgo,
      },
      token,
    );
    const signature = (body?.signatures as string[] | undefined)?.[0];
    if (!signature) throw new Error('QTSP returned no signature');
    return signature;
  }
}
