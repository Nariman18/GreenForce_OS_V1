import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  type CreateShareRequest,
  CreateShareRequestSchema,
  IdSchema,
  type LivePassport,
  LivePassportSchema,
  type PassportShare,
  PassportShareSchema,
  type PassportVersion,
  PassportVersionSchema,
  type PassportVersionSummary,
  PassportVersionSummarySchema,
  type ShareAccess,
  ShareAccessSchema,
  type User,
} from '@greenforce/shared';
import { z } from 'zod';
import { CurrentUser, RequirePermission } from '../auth/auth.decorators.js';
import { PassportService } from './passport.service.js';
import { SharesService } from './shares.service.js';

@ApiTags('passport')
@Controller('projects/:id/passport')
export class PassportController {
  constructor(
    private readonly passport: PassportService,
    private readonly shares: SharesService,
  ) {}

  @Get()
  @ApiOperation({
    summary: 'Live passport — always a draft, "not verified" until Green Wave approves a submission',
  })
  @ApiResponse({ status: 200, standardSchema: LivePassportSchema })
  live(
    @CurrentUser() user: User,
    @Param('id', { schema: IdSchema }) projectId: string,
  ): Promise<LivePassport> {
    return this.passport.live(user, projectId);
  }

  @Get('versions')
  @ApiOperation({
    summary: 'Passport versions (verified by Green Wave, plus legacy unverified), newest first',
  })
  @ApiResponse({ status: 200, standardSchema: z.array(PassportVersionSummarySchema) })
  versions(
    @CurrentUser() user: User,
    @Param('id', { schema: IdSchema }) projectId: string,
  ): Promise<PassportVersionSummary[]> {
    return this.passport.versions(user, projectId);
  }

  @Get('versions/:version')
  @ApiOperation({ summary: 'A passport version with its frozen content and seal' })
  @ApiResponse({ status: 200, standardSchema: PassportVersionSchema })
  version(
    @CurrentUser() user: User,
    @Param('id', { schema: IdSchema }) projectId: string,
    @Param('version', { schema: z.coerce.number().int().positive() }) version: number,
  ): Promise<PassportVersion> {
    return this.passport.version(user, projectId, version);
  }

  @Get('shares')
  @ApiOperation({ summary: 'Read-only share links of verified passports' })
  @ApiResponse({ status: 200, standardSchema: z.array(PassportShareSchema) })
  listShares(
    @CurrentUser() user: User,
    @Param('id', { schema: IdSchema }) projectId: string,
  ): Promise<PassportShare[]> {
    return this.shares.list(user, projectId);
  }

  @Post('shares')
  @RequirePermission('passport.share')
  @ApiOperation({ summary: 'Create a read-only share link (the URL is returned only once)' })
  @ApiResponse({ status: 201, standardSchema: PassportShareSchema })
  createShare(
    @CurrentUser() user: User,
    @Param('id', { schema: IdSchema }) projectId: string,
    @Body({ schema: CreateShareRequestSchema }) body: CreateShareRequest,
  ): Promise<PassportShare> {
    return this.shares.create(user, projectId, body);
  }

  @Delete('shares/:shareId')
  @RequirePermission('passport.share')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Revoke a share link' })
  revokeShare(
    @CurrentUser() user: User,
    @Param('id', { schema: IdSchema }) projectId: string,
    @Param('shareId', { schema: IdSchema }) shareId: string,
  ): Promise<void> {
    return this.shares.revoke(user, projectId, shareId);
  }

  @Get('shares/:shareId/accesses')
  @ApiOperation({ summary: 'Access log of a share link' })
  @ApiResponse({ status: 200, standardSchema: z.array(ShareAccessSchema) })
  accesses(
    @CurrentUser() user: User,
    @Param('id', { schema: IdSchema }) projectId: string,
    @Param('shareId', { schema: IdSchema }) shareId: string,
  ): Promise<ShareAccess[]> {
    return this.shares.accesses(user, projectId, shareId);
  }
}
