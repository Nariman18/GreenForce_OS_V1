import {
  EVIDENCE_KIND_LABELS,
  EVIDENCE_REVIEW_STATUS_LABELS,
  JURISDICTION_LABELS,
  MATERIAL_CATEGORY_LABELS,
  type MaterialCategory,
  type PassportContent,
  type PassportSeal,
} from '@greenforce/shared';
import { BadgeCheck, Stamp } from 'lucide-react';
import type { ReactNode } from 'react';
import { Logo } from '@/components/logo';
import { RuleProvenanceLine } from '@/components/rule-card';
import { Fact } from '@/components/ui/card';
import { VerdictBadge } from '@/components/verdict-badge';
import { formatDate, formatDateTime, formatNumber } from '@/lib/format';

/** What kind of record is shown: the client's draft, a Green Wave–verified version, or a legacy self-issued one. */
export type PassportKind = 'draft' | 'verified' | 'legacy';

const KIND_TITLE: Record<PassportKind, string> = {
  draft: 'Compliance Passport — draft',
  verified: 'Verified Compliance Passport',
  legacy: 'Compliance Passport — legacy (unverified)',
};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="break-inside-avoid-page">
      <h3 className="mb-3 border-b border-line pb-1.5 text-sm font-semibold uppercase tracking-wide text-pine-800">
        {title}
      </h3>
      {children}
    </section>
  );
}

/** Diagonal "not verified" watermark on drafts and legacy versions — on screen and in print (CTO feedback P0-02). */
function Watermark() {
  return (
    <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden print:fixed">
      <div className="absolute inset-0 flex flex-col items-center justify-around">
        {[0, 1, 2].map((row) => (
          <p
            key={row}
            className="-rotate-[24deg] whitespace-nowrap text-4xl font-black uppercase tracking-[0.2em] text-rose-600/10 sm:text-6xl"
          >
            Draft — not verified
          </p>
        ))}
      </div>
    </div>
  );
}

function SealBlock({
  seal,
  approvedBy,
  countersignedBy,
}: {
  seal: PassportSeal;
  approvedBy: string;
  countersignedBy: string | null;
}) {
  return (
    <div className="flex flex-wrap items-start gap-4 rounded-lg border border-emerald-200 bg-emerald-50/60 p-4 text-sm">
      <Stamp className="mt-0.5 size-6 shrink-0 text-emerald-700" aria-hidden />
      <dl className="grid flex-1 gap-x-6 gap-y-2 sm:grid-cols-2">
        <Fact
          label="Verified by Green Wave"
          value={countersignedBy ? `${approvedBy}, countersigned by ${countersignedBy}` : approvedBy}
        />
        <Fact
          label="Electronic seal"
          value={`${seal.level === 'QUALIFIED' ? 'Qualified' : 'Advanced'} · ${seal.algorithm} · ${seal.provider}`}
        />
        <Fact label="Sealed" value={formatDateTime(seal.sealedAt)} />
        <Fact label="Seal key" value={seal.keyId} mono />
      </dl>
    </div>
  );
}

/** EU core (CTO feedback §4): the same fields for every member state, plus the national pack. */
function EuCoreSection({ content }: { content: PassportContent }) {
  const { euCore, nationalPack } = content;
  return (
    <Section title={`EU core (${euCore.version}) + national pack`}>
      <dl className="grid grid-cols-2 gap-4 lg:grid-cols-3">
        <Fact label="GreenForce ID" value={euCore.propertyIdentity.greenforceId} mono />
        <Fact
          label={euCore.propertyIdentity.nationalScheme}
          value={euCore.propertyIdentity.nationalId}
          mono
        />
        <Fact
          label="Energy performance"
          value={
            euCore.energyPerformance.nationalClass
              ? `${euCore.energyPerformance.nationalClass}${euCore.energyPerformance.certificateNumber ? ` · No. ${euCore.energyPerformance.certificateNumber}` : ''}`
              : 'Not declared'
          }
        />
        <Fact
          label="Life-cycle GWP"
          value={
            euCore.lifeCycleGwp.status === 'DECLARED'
              ? `${formatNumber(euCore.lifeCycleGwp.kgCo2ePerM2PerYear, 2)} kg CO₂e/m²/yr (${formatNumber(euCore.lifeCycleGwp.kgCo2ePerM2Over50Years, 1)} over 50 yrs)`
              : euCore.lifeCycleGwp.status === 'MISSING'
                ? 'Required — not declared'
                : 'Not required'
          }
        />
        <Fact
          label="Construction products"
          value={`${euCore.constructionProducts.withValidEpd} of ${euCore.constructionProducts.selected} with a valid EPD`}
        />
        <Fact
          label="Supplier ESG"
          value={`${euCore.supplierEsg.rated} of ${euCore.supplierEsg.suppliers} rated (${euCore.supplierEsg.source})`}
        />
        <Fact
          label="Evidence"
          value={`${euCore.evidence.documents} documents · ${euCore.evidence.verified} verified · ${euCore.evidence.fingerprint}`}
        />
        <Fact
          label="National pack"
          value={`${nationalPack.pack}${nationalPack.edition ? ` · ${nationalPack.edition}` : ''}${nationalPack.status === 'DEMO' ? ' · demo' : ''}`}
        />
      </dl>
      {euCore.energyRelatedProducts.length > 0 && (
        <ul className="mt-4 space-y-1 text-sm">
          {euCore.energyRelatedProducts.map((product) => (
            <li key={product.registrationNumber}>
              <span className="font-medium">{product.label}</span>{' '}
              <span className="text-muted">
                · EPREL {product.registrationNumber}
                {product.productGroup ? ` · ${product.productGroup}` : ''}
                {product.energyClass
                  ? ` · class ${product.energyClass}${product.scale ? ` (${product.scale})` : ''}`
                  : ''}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

/** The passport as a document: readable on screen and printable as the formal statement. */
export function PassportDocument({
  content,
  fingerprint,
  label,
  issuedAt,
  kind,
  verification,
}: {
  content: PassportContent;
  fingerprint: string;
  label: string;
  issuedAt: string;
  kind: PassportKind;
  verification?: { seal: PassportSeal | null; approvedBy: string; countersignedBy: string | null };
}) {
  const { property, statement, readiness, edition } = content;
  return (
    <article className="relative space-y-8 overflow-hidden rounded-card border border-line bg-surface p-6 shadow-(--shadow-card) sm:p-8 print:border-0 print:p-0 print:shadow-none">
      {kind !== 'verified' && <Watermark />}
      <header className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-6">
        <div>
          <Logo />
          <h2 className="mt-4 flex items-center gap-2 text-2xl font-semibold tracking-tight">
            {kind === 'verified' && <BadgeCheck className="size-6 text-emerald-600" aria-hidden />}
            {KIND_TITLE[kind]}
          </h2>
          <p className="text-sm text-muted">{label}</p>
        </div>
        <dl className="space-y-1 text-right text-sm">
          <div>
            <dt className="text-xs text-muted">GreenForce ID</dt>
            <dd className="font-mono font-semibold">{content.greenforceId}</dd>
          </div>
          <div>
            <dt className="text-xs text-muted">{kind === 'draft' ? 'Generated' : 'Issued'}</dt>
            <dd>{formatDateTime(issuedAt)}</dd>
          </div>
        </dl>
      </header>

      {kind === 'verified' && verification?.seal && <SealBlock {...verification} seal={verification.seal} />}
      {kind === 'draft' && (
        <p className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900">
          Not verified. This draft reflects the project as entered by the client. Only a passport issued after
          Green Wave review carries a verification and an electronic seal.
        </p>
      )}

      <Section title="Formal statement">
        <p className="font-semibold">{statement.headline}</p>
        <div className="mt-2 space-y-2 text-sm leading-relaxed">
          {statement.paragraphs.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>
        <p className="mt-3 text-xs text-muted">Prepared for: {statement.audience.join(' · ')}</p>
      </Section>

      <Section title="Project & property">
        <dl className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Fact label="Project" value={content.projectName} />
          <Fact label="Address" value={property.address} />
          <Fact label="Parcel" value={property.parcelId} mono />
          <Fact label="Jurisdiction" value={JURISDICTION_LABELS[content.jurisdiction]} />
          <Fact label="Edition in force" value={edition?.name ?? 'Not resolved'} />
          <Fact label={edition?.basisLabel ?? 'Governing date'} value={formatDate(edition?.basisDate)} />
          <Fact label="Readiness" value={`${readiness.overall}%${readiness.capped ? ' (capped)' : ''}`} />
          <Fact
            label="Documents"
            value={`${readiness.proofProvided.done}/${readiness.proofProvided.total} provided · ${readiness.proofVerified.done} verified`}
          />
        </dl>
      </Section>

      <EuCoreSection content={content} />

      <Section title={`Applicable rules (${content.applicableRules.length})`}>
        <ul className="divide-y divide-line text-sm">
          {content.applicableRules.map((rule) => (
            <li key={rule.ruleId} className="flex flex-wrap items-start justify-between gap-2 py-2.5">
              <div className="min-w-0 flex-1 space-y-0.5">
                <p className="font-medium">
                  {rule.title} <span className="font-mono text-xs text-muted">{rule.code}</span>
                </p>
                <p className="text-muted">{rule.reason}</p>
                {rule.check && <p className="text-muted">Check: {rule.check.explanation}</p>}
                <RuleProvenanceLine provenance={rule.provenance} />
              </div>
              <VerdictBadge verdict={rule.verdict} />
            </li>
          ))}
        </ul>
      </Section>

      {content.undecidedRules.length > 0 && (
        <Section title={`Rules that cannot be decided yet (${content.undecidedRules.length})`}>
          <ul className="space-y-1.5 text-sm">
            {content.undecidedRules.map((rule) => (
              <li key={rule.ruleId}>
                <span className="font-medium">{rule.title}</span> —{' '}
                <span className="text-muted">{rule.reason}</span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <Section title={`Rules set aside (${content.setAsideRules.length})`}>
        <ul className="space-y-1.5 text-sm">
          {content.setAsideRules.map((rule) => (
            <li key={rule.ruleId}>
              <span className="font-medium">{rule.title}</span>{' '}
              <span className="font-mono text-xs text-muted">{rule.code}</span> —{' '}
              <span className="text-muted">{rule.reason}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title={`Evidence (${content.evidence.length})`}>
        {content.evidence.length === 0 ? (
          <p className="text-sm text-muted">No evidence recorded.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[36rem] text-left text-sm">
              <thead className="text-xs text-muted">
                <tr>
                  <th className="py-1.5 pr-3 font-medium">Document</th>
                  <th className="py-1.5 pr-3 font-medium">Kind</th>
                  <th className="py-1.5 pr-3 font-medium">Rule</th>
                  <th className="py-1.5 pr-3 font-medium">Green Wave review</th>
                  <th className="py-1.5 font-medium">SHA-256</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {content.evidence.map((item) => (
                  <tr key={item.id}>
                    <td className="py-2 pr-3 break-words">{item.fileName}</td>
                    <td className="py-2 pr-3">{EVIDENCE_KIND_LABELS[item.kind]}</td>
                    <td className="py-2 pr-3 font-mono text-xs">{item.ruleId}</td>
                    <td className="py-2 pr-3">{EVIDENCE_REVIEW_STATUS_LABELS[item.reviewStatus]}</td>
                    <td className="py-2 font-mono text-[11px] break-all text-muted">{item.sha256}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      {content.materials.length > 0 && (
        <Section title={`Selected materials (${content.materials.length})`}>
          <ul className="space-y-1.5 text-sm">
            {content.materials.map((material) => (
              <li key={material.id}>
                <span className="font-medium">{material.name}</span>{' '}
                <span className="text-muted">
                  · {MATERIAL_CATEGORY_LABELS[material.category as MaterialCategory] ?? material.category} ·{' '}
                  {material.supplier}
                  {material.epdNumber
                    ? ` · EPD ${material.epdNumber}${material.epdValid ? '' : ' (expired)'}`
                    : ''}
                  {material.gwp !== null ? ` · ${formatNumber(material.gwp, 2)} ${material.gwpUnit}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <footer className="space-y-2 border-t border-line pt-4 text-xs text-muted">
        <p>
          Record fingerprint (SHA-256 of the canonical passport content):{' '}
          <span className="font-mono break-all text-ink">{fingerprint}</span>
        </p>
        <p>{content.disclaimer}</p>
      </footer>
    </article>
  );
}
