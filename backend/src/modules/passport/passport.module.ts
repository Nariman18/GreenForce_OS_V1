import { Module } from '@nestjs/common';
import { IntegrationsModule } from '../integrations/integrations.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { PassportController } from './passport.controller.js';
import { PassportService } from './passport.service.js';
import { SharesService } from './shares.service.js';

@Module({
  imports: [ProjectsModule, IntegrationsModule],
  controllers: [PassportController],
  providers: [PassportService, SharesService],
  exports: [PassportService, SharesService],
})
export class PassportModule {}
