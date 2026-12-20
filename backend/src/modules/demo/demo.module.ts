import { Controller, HttpCode, HttpStatus, Inject, Module, NotFoundException, Post } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { APP_CONFIG, type AppConfig } from '../../config/env.js';
import { RequirePermission } from '../auth/auth.decorators.js';
import { type Database, PRISMA } from '../../db/prisma.js';
import { seedDemo } from '../../db/seed/seed.js';

@ApiTags('demo')
@Controller('demo')
export class DemoController {
  constructor(
    @Inject(PRISMA) private readonly db: Database,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly moduleRef: ModuleRef,
  ) {}

  @Post('reset')
  @RequirePermission('demo.reset')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Restore the seeded demo state (Green Wave admin, only when DEMO_MODE=true)' })
  async reset(): Promise<void> {
    // Behaves as if the route does not exist outside demo mode.
    if (!this.config.DEMO_MODE) throw new NotFoundException();
    await seedDemo(this.db, this.config, this.moduleRef, { reset: true });
  }
}

@Module({ controllers: [DemoController] })
export class DemoModule {}
