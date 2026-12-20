import { Module } from '@nestjs/common';
import { ProjectsModule } from '../projects/projects.module.js';
import { EcovadisClient } from './ecovadis.client.js';
import { EcovadisService } from './ecovadis.service.js';
import { EprelClient } from './eprel.client.js';
import { ProductsController } from './products.controller.js';
import { ProductsService } from './products.service.js';

/** External data sources: EPREL (energy-labelled products) and EcoVadis (supplier ESG ratings). */
@Module({
  imports: [ProjectsModule],
  controllers: [ProductsController],
  providers: [EprelClient, ProductsService, EcovadisClient, EcovadisService],
  exports: [EprelClient, ProductsService, EcovadisService],
})
export class IntegrationsModule {}
