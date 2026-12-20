import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, Put, Query } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  type AdminOverview,
  AdminOverviewSchema,
  type AdminSupplier,
  AdminSupplierSchema,
  type AuditEvent,
  AuditEventSchema,
  type AuditQuery,
  AuditQuerySchema,
  IdSchema,
  type IntegrationStatus,
  IntegrationStatusSchema,
  type LinkEcovadisRequest,
  LinkEcovadisRequestSchema,
  type OrganizationSummary,
  OrganizationSummarySchema,
  type RuleLibraryEntry,
  RuleLibraryEntrySchema,
  RuleParamsSchema,
  type SignOffRequest,
  SignOffRequestSchema,
  type SyncResult,
  SyncResultSchema,
  type TeamResponse,
  TeamResponseSchema,
  type User,
} from '@greenforce/shared';
import { z } from 'zod';
import { CurrentUser, RequirePermission } from '../auth/auth.decorators.js';
import { EcovadisService } from '../integrations/ecovadis.service.js';
import { AdminService } from './admin.service.js';

@ApiTags('admin')
@Controller('admin')
@RequirePermission('review.read')
export class AdminController {
  constructor(
    private readonly admin: AdminService,
    private readonly ecovadis: EcovadisService,
  ) {}

  @Get('overview')
  @ApiOperation({ summary: 'Review KPIs: queue sizes, SLA risk and median decision time' })
  @ApiResponse({ status: 200, standardSchema: AdminOverviewSchema })
  overview(): Promise<AdminOverview> {
    return this.admin.overview();
  }

  @Get('organizations')
  @ApiOperation({ summary: 'Client organisations (tier Seed/Sprout/Bloom) and Green Wave' })
  @ApiResponse({ status: 200, standardSchema: z.array(OrganizationSummarySchema) })
  organizations(): Promise<OrganizationSummary[]> {
    return this.admin.organizations();
  }

  @Get('team')
  @ApiOperation({ summary: 'Green Wave team members, roles and open assignments' })
  @ApiResponse({ status: 200, standardSchema: TeamResponseSchema })
  team(@CurrentUser() user: User): Promise<TeamResponse> {
    return this.admin.team(user);
  }

  @Get('audit')
  @ApiOperation({ summary: 'Audit log across all projects and governance actions' })
  @ApiResponse({ status: 200, standardSchema: z.array(AuditEventSchema) })
  audit(@Query({ schema: AuditQuerySchema }) query: AuditQuery): Promise<AuditEvent[]> {
    return this.admin.auditLog(query.limit);
  }

  @Get('rules')
  @ApiOperation({ summary: 'Rule library with versions and Head of Compliance sign-off' })
  @ApiResponse({ status: 200, standardSchema: z.array(RuleLibraryEntrySchema) })
  rules(): Promise<RuleLibraryEntry[]> {
    return this.admin.rules();
  }

  @Post('rules/:ruleId/sign-off')
  @RequirePermission('rules.signOff')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Sign off the rule version in code and set its next review date' })
  @ApiResponse({ status: 200, standardSchema: RuleLibraryEntrySchema })
  signOff(
    @CurrentUser() user: User,
    @Param({ schema: RuleParamsSchema }) params: z.infer<typeof RuleParamsSchema>,
    @Body({ schema: SignOffRequestSchema }) body: SignOffRequest,
  ): Promise<RuleLibraryEntry> {
    return this.admin.signOff(user, params.ruleId, body);
  }

  @Get('suppliers')
  @ApiOperation({ summary: 'Suppliers with EcoVadis link and rating' })
  @ApiResponse({ status: 200, standardSchema: z.array(AdminSupplierSchema) })
  suppliers(): Promise<AdminSupplier[]> {
    return this.admin.suppliers();
  }

  @Put('suppliers/:supplierId/ecovadis')
  @RequirePermission('admin.manage')
  @ApiOperation({ summary: 'Link a supplier to its EcoVadis company id (null unlinks)' })
  @ApiResponse({ status: 200, standardSchema: AdminSupplierSchema })
  linkEcovadis(
    @CurrentUser() user: User,
    @Param('supplierId', { schema: IdSchema }) supplierId: string,
    @Body({ schema: LinkEcovadisRequestSchema }) body: LinkEcovadisRequest,
  ): Promise<AdminSupplier> {
    return this.admin.linkEcovadis(user, supplierId, body.ecovadisId);
  }

  @Post('integrations/ecovadis/sync')
  @RequirePermission('admin.manage')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Fetch EcoVadis scorecards for every linked supplier' })
  @ApiResponse({ status: 200, standardSchema: SyncResultSchema })
  syncEcovadis(): Promise<SyncResult> {
    return this.ecovadis.sync();
  }

  @Get('integrations')
  @ApiOperation({ summary: 'Status of EPREL, EcoVadis and the passport seal' })
  @ApiResponse({ status: 200, standardSchema: IntegrationStatusSchema })
  integrations(): IntegrationStatus {
    return this.admin.integrations();
  }
}
