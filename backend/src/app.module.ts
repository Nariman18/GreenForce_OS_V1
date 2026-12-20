import { Module } from '@nestjs/common';
import { ConfigModule } from './config/config.module.js';
import { PrismaModule } from './db/prisma.module.js';
import { AdminModule } from './modules/admin/admin.module.js';
import { AuditModule } from './modules/audit/audit.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { DemoModule } from './modules/demo/demo.module.js';
import { EvidenceModule } from './modules/evidence/evidence.module.js';
import { FundingModule } from './modules/funding/funding.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { IntegrationsModule } from './modules/integrations/integrations.module.js';
import { MaterialsModule } from './modules/materials/materials.module.js';
import { PassportModule } from './modules/passport/passport.module.js';
import { ProjectsModule } from './modules/projects/projects.module.js';
import { PropertiesModule } from './modules/properties/properties.module.js';
import { PublicModule } from './modules/public/public.module.js';
import { SealModule } from './modules/seal/seal.module.js';
import { SubmissionsModule } from './modules/submissions/submissions.module.js';
import { SustainabilityModule } from './modules/sustainability/sustainability.module.js';

@Module({
  imports: [
    ConfigModule,
    PrismaModule,
    AuditModule,
    SealModule,
    AuthModule,
    HealthModule,
    PropertiesModule,
    ProjectsModule,
    EvidenceModule,
    MaterialsModule,
    FundingModule,
    IntegrationsModule,
    SustainabilityModule,
    PassportModule,
    SubmissionsModule,
    AdminModule,
    PublicModule,
    DemoModule,
  ],
})
export class AppModule {}
