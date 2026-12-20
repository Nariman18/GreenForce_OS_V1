import { Controller, Get, Injectable, Module, Param } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import { IdSchema, type SustainabilityScore, SustainabilityScoreSchema, type User } from '@greenforce/shared';
import { CurrentUser } from '../auth/auth.decorators.js';
import { ComplianceService } from '../compliance/compliance.service.js';
import { IntegrationsModule } from '../integrations/integrations.module.js';
import { ProductsService } from '../integrations/products.service.js';
import { ProjectsModule } from '../projects/projects.module.js';
import type { ProjectRow } from '../projects/projects.repository.js';
import { ProjectsRepository } from '../projects/projects.repository.js';
import { scoreSustainability } from './sustainability-score.js';

@Injectable()
export class SustainabilityService {
  constructor(
    private readonly compliance: ComplianceService,
    private readonly repository: ProjectsRepository,
    private readonly products: ProductsService,
  ) {}

  async forUser(user: User, projectId: string): Promise<SustainabilityScore> {
    return this.forRow(await this.repository.findAccessible(projectId, user));
  }

  async forRow(row: ProjectRow): Promise<SustainabilityScore> {
    const [{ result, selected }, products] = await Promise.all([
      this.compliance.evaluateRow(row),
      this.products.forProject(row.id),
    ]);
    return scoreSustainability({ result, selected, products });
  }
}

@ApiTags('sustainability')
@Controller('projects/:id/sustainability')
export class SustainabilityController {
  constructor(private readonly sustainability: SustainabilityService) {}

  @Get()
  @ApiOperation({
    summary: 'GreenForce sustainability grade A–G (illustrative preview, outside the fingerprint)',
  })
  @ApiResponse({ status: 200, standardSchema: SustainabilityScoreSchema })
  get(
    @CurrentUser() user: User,
    @Param('id', { schema: IdSchema }) projectId: string,
  ): Promise<SustainabilityScore> {
    return this.sustainability.forUser(user, projectId);
  }
}

@Module({
  imports: [ProjectsModule, IntegrationsModule],
  controllers: [SustainabilityController],
  providers: [SustainabilityService],
  exports: [SustainabilityService],
})
export class SustainabilityModule {}
