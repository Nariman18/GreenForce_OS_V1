import { Controller, Get, Header, Module, Param, Req } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  type PassportVerification,
  PassportVerificationSchema,
  type SharedPassport,
  SharedPassportSchema,
  ShareTokenParamsSchema,
  VerifyParamsSchema,
} from '@greenforce/shared';
import type { Request } from 'express';
import type { z } from 'zod';
import { Public } from '../auth/auth.decorators.js';
import { PassportModule } from '../passport/passport.module.js';
import { PassportService } from '../passport/passport.service.js';
import { SharesService } from '../passport/shares.service.js';
import { SealService } from '../seal/seal.service.js';

/** Public, session-less endpoints for third parties holding a passport (lender, authority, buyer). */
@ApiTags('public')
@Controller('public')
@Public()
export class PublicController {
  constructor(
    private readonly passports: PassportService,
    private readonly shares: SharesService,
    private readonly sealer: SealService,
  ) {}

  @Get('verify/:greenforceId/:version')
  @ApiOperation({ summary: 'Verify a verified passport: content intact, seal valid, EU core' })
  @ApiResponse({ status: 200, standardSchema: PassportVerificationSchema })
  async verify(
    @Param({ schema: VerifyParamsSchema }) params: z.infer<typeof VerifyParamsSchema>,
  ): Promise<PassportVerification> {
    return this.passports.verification(
      await this.passports.findByGreenforceId(params.greenforceId, params.version),
    );
  }

  @Get('shares/:token')
  @Header('Cache-Control', 'no-store')
  @Header('X-Robots-Tag', 'noindex')
  @ApiOperation({ summary: 'Open a read-only passport share link (every access is logged)' })
  @ApiResponse({ status: 200, standardSchema: SharedPassportSchema })
  share(
    @Param({ schema: ShareTokenParamsSchema }) params: z.infer<typeof ShareTokenParamsSchema>,
    @Req() req: Request,
  ): Promise<SharedPassport> {
    return this.shares.open(params.token, { ip: req.ip, userAgent: req.get('user-agent') });
  }

  @Get('seal/keys')
  @ApiOperation({ summary: 'Public key of the GreenForce passport seal (JWKS)' })
  keys(): { keys: Record<string, string>[] } {
    return this.sealer.jwks();
  }
}

@Module({ imports: [PassportModule], controllers: [PublicController] })
export class PublicModule {}
