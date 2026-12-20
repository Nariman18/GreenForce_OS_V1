import { Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import { ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger';
import {
  type AddProjectProductRequest,
  AddProjectProductRequestSchema,
  IdSchema,
  type ProjectProduct,
  ProjectProductSchema,
  type User,
} from '@greenforce/shared';
import { z } from 'zod';
import { CurrentUser } from '../auth/auth.decorators.js';
import { ProductsService } from './products.service.js';

@ApiTags('products')
@Controller('projects/:id/products')
export class ProductsController {
  constructor(private readonly products: ProductsService) {}

  @Get()
  @ApiOperation({ summary: 'Energy-related products of the project, resolved against EPREL' })
  @ApiResponse({ status: 200, standardSchema: z.array(ProjectProductSchema) })
  list(
    @CurrentUser() user: User,
    @Param('id', { schema: IdSchema }) projectId: string,
  ): Promise<ProjectProduct[]> {
    return this.products.list(user, projectId);
  }

  @Post()
  @ApiOperation({ summary: 'Add a product by its EPREL registration number (looked up live)' })
  @ApiResponse({ status: 201, standardSchema: ProjectProductSchema })
  add(
    @CurrentUser() user: User,
    @Param('id', { schema: IdSchema }) projectId: string,
    @Body({ schema: AddProjectProductRequestSchema }) body: AddProjectProductRequest,
  ): Promise<ProjectProduct> {
    return this.products.add(user, projectId, body);
  }

  @Delete(':productId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Remove a product from the project' })
  remove(
    @CurrentUser() user: User,
    @Param('id', { schema: IdSchema }) projectId: string,
    @Param('productId', { schema: IdSchema }) productId: string,
  ): Promise<void> {
    return this.products.remove(user, projectId, productId);
  }
}
