import { Module } from '@nestjs/common';
import { IntegrationsModule } from '../integrations/integrations.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { AdminController } from './admin.controller.js';
import { AdminService } from './admin.service.js';

@Module({
  imports: [ProjectsModule, IntegrationsModule],
  controllers: [AdminController],
  providers: [AdminService],
})
export class AdminModule {}
