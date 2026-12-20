import {
  type Jurisdiction,
  type Material,
  type MaterialCategory,
  type Supplier,
  type SupplierEsgRating,
  type SupplierResult,
} from '@greenforce/shared';
import type {
  Material as MaterialRow,
  Prisma,
  ProjectMaterial,
  Supplier as SupplierRow,
  SupplierEsgRating as EsgRow,
} from '../../generated/prisma/client.js';
import { dateOnly } from '../../common/clock.js';
import type { EngineMaterial } from '../compliance/engine/types.js';

/** Relations every material read needs; pass to Prisma `include`. */
export const MATERIAL_INCLUDE = {
  supplier: { include: { esgRating: true } },
} as const satisfies Prisma.MaterialInclude;

type SupplierWithRating = SupplierRow & { esgRating: EsgRow | null };
export type MaterialWithSupplier = MaterialRow & { supplier: SupplierWithRating };

/** A material selected for a project, with what was recorded at selection. */
export interface SelectedMaterial {
  material: Material;
  quantity: number | null;
  spendAmount: number | null;
  replaced: { id: string; name: string; gwp: number | null } | null;
}

export function toEsgRating(row: EsgRow): SupplierEsgRating {
  return {
    source: 'ECOVADIS',
    overallScore: row.overallScore,
    themes: {
      environment: row.environment,
      laborHumanRights: row.laborHumanRights,
      ethics: row.ethics,
      sustainableProcurement: row.sustainableProcurement,
    },
    medal: row.medal,
    validUntil: row.validUntil ? dateOnly(row.validUntil) : null,
    fetchedAt: row.fetchedAt.toISOString(),
  };
}

export function toSupplier(row: SupplierWithRating, today: string): Supplier {
  const documentationValidTo = dateOnly(row.documentationValidTo);
  return {
    id: row.id,
    name: row.name,
    country: row.country,
    ratingScore: row.ratingScore,
    result: row.result as SupplierResult,
    documentationValidTo,
    counted: documentationValidTo >= today,
    additionalInfoRequired: row.additionalInfoRequired,
    additionalInfoNote: row.additionalInfoNote,
    esg: row.esgRating ? toEsgRating(row.esgRating) : null,
    ecovadisLinked: row.ecovadisId !== null,
  };
}

export function toMaterial(row: MaterialWithSupplier, today: string): Material {
  const validFrom = row.epdValidFrom ? dateOnly(row.epdValidFrom) : null;
  const validTo = row.epdValidTo ? dateOnly(row.epdValidTo) : null;
  return {
    id: row.id,
    name: row.name,
    manufacturer: row.manufacturer,
    category: row.category as MaterialCategory,
    description: row.description,
    declaredUnit: row.declaredUnit,
    gwp: row.gwp,
    gwpUnit: row.gwpUnit,
    epd:
      row.epdNumber && validFrom && validTo
        ? {
            number: row.epdNumber,
            programOperator: row.epdProgramOperator ?? 'Unknown',
            validFrom,
            validTo,
            valid: validFrom <= today && today <= validTo,
          }
        : null,
    attributes: row.attributes as Material['attributes'],
    regions: row.regions as Jurisdiction[],
    supplier: toSupplier(row.supplier, today),
  };
}

export function toSelectedMaterial(
  row: ProjectMaterial & {
    material: MaterialWithSupplier;
    replaces: { id: string; name: string; gwp: number | null } | null;
  },
  today: string,
): SelectedMaterial {
  return {
    material: toMaterial(row.material, today),
    quantity: row.quantity,
    spendAmount: row.spendAmount,
    replaced: row.replaces,
  };
}

export function toEngineMaterial(selection: SelectedMaterial | Material): EngineMaterial {
  const { material, quantity, replaced } =
    'material' in selection ? selection : { material: selection, quantity: null, replaced: null };
  return {
    id: material.id,
    name: material.name,
    category: material.category,
    gwp: material.gwp,
    gwpUnit: material.gwpUnit,
    epdValid: material.epd?.valid ?? false,
    supplierCounted: material.supplier.counted,
    attributes: material.attributes,
    quantity,
    replaced: replaced ? { name: replaced.name, gwp: replaced.gwp } : null,
  };
}
