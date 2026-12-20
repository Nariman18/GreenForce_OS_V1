import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import type {
  Material,
  MaterialListQuery,
  MaterialRecommendation,
  ProjectMaterialsResponse,
  SelectMaterialRequest,
  User,
} from '@greenforce/shared';
import { todayIso } from '../../common/clock.js';
import { type Database, PRISMA } from '../../db/prisma.js';
import { AuditService } from '../audit/audit.service.js';
import { ComplianceService } from '../compliance/compliance.service.js';
import { materialFits } from '../compliance/engine/engine.js';
import { ProjectsRepository } from '../projects/projects.repository.js';
import { MATERIAL_INCLUDE, toEngineMaterial, toMaterial } from './material-mapper.js';

@Injectable()
export class MaterialsService {
  constructor(
    @Inject(PRISMA) private readonly db: Database,
    private readonly compliance: ComplianceService,
    private readonly repository: ProjectsRepository,
    private readonly audit: AuditService,
  ) {}

  async list(query: MaterialListQuery = {}): Promise<Material[]> {
    const today = todayIso();
    const rows = await this.db.material.findMany({
      where: {
        ...(query.category ? { category: query.category } : {}),
        ...(query.jurisdiction ? { regions: { has: query.jurisdiction } } : {}),
      },
      include: MATERIAL_INCLUDE,
      orderBy: [{ category: 'asc' }, { name: 'asc' }],
    });
    return rows.map((row) => toMaterial(row, today));
  }

  /**
   * Compliance → materials → suppliers: catalog materials scored against the rules that apply to this project.
   * Only materials related to at least one applicable rule (or already selected) are returned. A selected material
   * that is not recommended gets a `swapTo` suggestion: the best recommended material of the same category.
   */
  async recommendations(user: User, projectId: string): Promise<ProjectMaterialsResponse> {
    const { input, result, selected } = await this.compliance.evaluateFor(projectId, user);
    const selections = new Map(selected.map((entry) => [entry.material.id, entry]));
    const catalog = await this.list({ jurisdiction: input.setup.jurisdiction });

    const scored = catalog.map((material) => {
      const fits = materialFits(input, toEngineMaterial(material), result);
      const failing = fits.filter((fit) => fit.result === 'FAIL');
      const recommended =
        fits.length > 0 &&
        failing.length === 0 &&
        material.epd?.valid !== false &&
        material.supplier.counted &&
        material.supplier.result !== 'NOT_QUALIFIED';
      return { material, fits, recommended };
    });

    const bestAlternative = (material: Material) =>
      scored
        .filter((entry) => entry.recommended && entry.material.category === material.category)
        .filter((entry) => entry.material.id !== material.id && !selections.has(entry.material.id))
        .sort((a, b) => (a.material.gwp ?? Infinity) - (b.material.gwp ?? Infinity))[0]?.material;

    const recommendations: MaterialRecommendation[] = scored
      .filter((entry) => entry.fits.length > 0 || selections.has(entry.material.id))
      .map(({ material, fits, recommended }) => {
        const selection = selections.get(material.id);
        const alternative = selection && !recommended ? bestAlternative(material) : undefined;
        return {
          material,
          fits,
          recommended,
          selected: Boolean(selection),
          quantity: selection?.quantity ?? null,
          spendAmount: selection?.spendAmount ?? null,
          swapTo: alternative
            ? {
                materialId: alternative.id,
                name: alternative.name,
                reason: swapReason(material, alternative),
              }
            : null,
          warnings: materialWarnings(material),
        };
      })
      .sort(
        (a, b) =>
          Number(b.selected) - Number(a.selected) ||
          Number(b.recommended) - Number(a.recommended) ||
          a.material.category.localeCompare(b.material.category) ||
          (a.material.gwp ?? Infinity) - (b.material.gwp ?? Infinity),
      );

    return { recommendations, selectedCount: selections.size };
  }

  /** Selects a material (or updates its recorded quantity/spend if it is already selected). */
  async select(
    user: User,
    projectId: string,
    materialId: string,
    request: SelectMaterialRequest = {},
  ): Promise<ProjectMaterialsResponse> {
    const project = await this.repository.findAccessible(projectId, user, 'write');
    const material = await this.findMaterial(materialId);
    if (!material.regions.includes(project.jurisdiction as Material['regions'][number])) {
      throw new BadRequestException(`${material.name} is not available in this jurisdiction`);
    }
    const values = { quantity: request.quantity ?? null, spendAmount: request.spendAmount ?? null };
    const existing = await this.db.projectMaterial.findUnique({
      where: { projectId_materialId: { projectId, materialId } },
    });
    if (existing) {
      await this.db.projectMaterial.update({
        where: { projectId_materialId: { projectId, materialId } },
        data: values,
      });
    } else {
      await this.db.projectMaterial.create({ data: { projectId, materialId, ...values } });
      await this.audit.record(
        projectId,
        user.id,
        'material.selected',
        `${material.name} selected (${material.supplier.name})`,
        {
          data: { materialId },
        },
      );
    }
    await this.repository.touch(projectId);
    return this.recommendations(user, projectId);
  }

  async deselect(user: User, projectId: string, materialId: string): Promise<ProjectMaterialsResponse> {
    await this.repository.findAccessible(projectId, user, 'write');
    const removed = await this.db.projectMaterial.deleteMany({ where: { projectId, materialId } });
    if (removed.count) {
      const material = await this.findMaterial(materialId);
      await this.repository.touch(projectId);
      await this.audit.record(
        projectId,
        user.id,
        'material.deselected',
        `${material.name} removed from selection`,
        {
          data: { materialId },
        },
      );
    }
    return this.recommendations(user, projectId);
  }

  /**
   * "Swap to recommended" (P1-07): replaces a selected material with another of the same category, keeping its
   * quantity and spend. The replaced material is remembered (the original one across repeated swaps) so the climate
   * check re-runs against the declared LCA with the GWP difference applied — the ring moves.
   */
  async swap(user: User, projectId: string, fromId: string, toId: string): Promise<ProjectMaterialsResponse> {
    await this.repository.findAccessible(projectId, user, 'write');
    const current = await this.db.projectMaterial.findUnique({
      where: { projectId_materialId: { projectId, materialId: fromId } },
    });
    if (!current) throw new BadRequestException('Only a selected material can be swapped');
    const [from, to] = await Promise.all([this.findMaterial(fromId), this.findMaterial(toId)]);
    if (from.category !== to.category)
      throw new BadRequestException('Swap to a material of the same category');

    await this.db.$transaction([
      this.db.projectMaterial.delete({ where: { projectId_materialId: { projectId, materialId: fromId } } }),
      this.db.projectMaterial.upsert({
        where: { projectId_materialId: { projectId, materialId: toId } },
        create: {
          projectId,
          materialId: toId,
          quantity: current.quantity,
          spendAmount: current.spendAmount,
          replacesMaterialId: current.replacesMaterialId ?? fromId,
        },
        update: { quantity: current.quantity, spendAmount: current.spendAmount },
      }),
    ]);
    await this.repository.touch(projectId);
    await this.audit.record(projectId, user.id, 'material.swapped', `${from.name} swapped for ${to.name}`, {
      data: { fromMaterialId: fromId, toMaterialId: toId },
    });
    return this.recommendations(user, projectId);
  }

  private async findMaterial(materialId: string): Promise<Material> {
    const row = await this.db.material.findUnique({ where: { id: materialId }, include: MATERIAL_INCLUDE });
    if (!row) throw new NotFoundException('Material not found');
    return toMaterial(row, todayIso());
  }
}

function swapReason(current: Material, alternative: Material): string {
  const reasons: string[] = [];
  if (current.epd && !current.epd.valid) reasons.push(`EPD expired ${current.epd.validTo}`);
  if (!current.epd) reasons.push('no EPD');
  if (current.gwp != null && alternative.gwp != null && alternative.gwp < current.gwp) {
    reasons.push(`${Math.round(current.gwp - alternative.gwp)} ${alternative.gwpUnit} lower GWP`);
  }
  return reasons.length ? reasons.join(' · ') : 'Recommended alternative in the same category';
}

function materialWarnings(material: Material): string[] {
  const warnings: string[] = [];
  if (!material.epd) warnings.push('No EPD — environmental performance cannot be documented.');
  else if (!material.epd.valid)
    warnings.push(`EPD ${material.epd.number} expired on ${material.epd.validTo}.`);
  if (!material.supplier.counted) {
    warnings.push(
      `Supplier documentation expired on ${material.supplier.documentationValidTo} — not currently counted.`,
    );
  }
  if (material.supplier.result === 'NOT_QUALIFIED') warnings.push('Supplier is not qualified.');
  if (material.supplier.additionalInfoRequired) {
    warnings.push(
      `Supplier must provide: ${material.supplier.additionalInfoNote ?? 'additional information'}.`,
    );
  }
  return warnings;
}
