import { Module } from '@nestjs/common';
import { PassportModule } from '../passport/passport.module.js';
import { ProjectsModule } from '../projects/projects.module.js';
import { SustainabilityModule } from '../sustainability/sustainability.module.js';
import { ReviewController, SubmissionsController } from './submissions.controller.js';
import { ReviewService } from './review.service.js';
import { SubmissionsService } from './submissions.service.js';

/** The Green Wave review gate (CTO feedback §2). */
@Module({
  imports: [ProjectsModule, PassportModule, SustainabilityModule],
  controllers: [SubmissionsController, ReviewController],
  providers: [SubmissionsService, ReviewService],
  exports: [ReviewService],
})
export class SubmissionsModule {}
