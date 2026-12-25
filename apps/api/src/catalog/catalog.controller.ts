import { Body, Controller, Get, Param, Patch, Post, Put, Query, Req } from '@nestjs/common';
import { Request } from 'express';
import { Roles } from '../common/auth.decorators.js';
import {
  CreateProductDto,
  CreateVariantDto,
  DiscoverManufacturersQueryDto,
  DiscoverProductsQueryDto,
  ReplacePriceTiersDto,
  SetVariantAvailabilityDto,
  UpdateProductDto,
  UpdateVariantDto,
} from './catalog.dto.js';
import { CatalogService } from './catalog.service.js';

@Controller()
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @Roles('manufacturer_owner', 'manufacturer_staff')
  @Get('products')
  async listManufacturerProducts(@Req() req: Request) {
    return this.catalogService.listManufacturerProducts(req);
  }

  @Roles('manufacturer_owner', 'manufacturer_staff')
  @Get('products/:id')
  async getManufacturerProduct(@Req() req: Request, @Param('id') id: string) {
    return this.catalogService.getManufacturerProductById(req, id);
  }

  @Roles('manufacturer_owner')
  @Post('products')
  async createProduct(@Req() req: Request, @Body() body: CreateProductDto) {
    return this.catalogService.createProduct(req, body);
  }

  @Roles('manufacturer_owner')
  @Patch('products/:id')
  async updateProduct(@Req() req: Request, @Param('id') id: string, @Body() body: UpdateProductDto) {
    return this.catalogService.updateProduct(req, id, body);
  }

  @Roles('manufacturer_owner')
  @Post('products/:id/variants')
  async createVariant(@Req() req: Request, @Param('id') id: string, @Body() body: CreateVariantDto) {
    return this.catalogService.createVariant(req, id, body);
  }

  @Roles('manufacturer_owner')
  @Patch('variants/:id')
  async updateVariant(@Req() req: Request, @Param('id') id: string, @Body() body: UpdateVariantDto) {
    return this.catalogService.updateVariant(req, id, body);
  }

  @Roles('manufacturer_owner')
  @Put('variants/:id/price-tiers')
  async replacePriceTiers(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() body: ReplacePriceTiersDto,
  ) {
    return this.catalogService.replacePriceTiers(req, id, body);
  }

  @Roles('manufacturer_owner')
  @Put('variants/:id/availability')
  async setVariantAvailability(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() body: SetVariantAvailabilityDto,
  ) {
    return this.catalogService.setVariantAvailability(req, id, body);
  }

  @Roles('platform_admin', 'retailer_owner', 'retailer_staff')
  @Get('discovery/manufacturers')
  async discoverManufacturers(@Req() req: Request, @Query() query: DiscoverManufacturersQueryDto) {
    return this.catalogService.discoverManufacturers(req, query);
  }

  @Roles('platform_admin', 'retailer_owner', 'retailer_staff')
  @Get('discovery/manufacturers/:id')
  async discoverManufacturerById(@Req() req: Request, @Param('id') id: string) {
    return this.catalogService.discoverManufacturerById(req, id);
  }

  @Roles('platform_admin', 'retailer_owner', 'retailer_staff')
  @Get('discovery/products')
  async discoverProducts(@Req() req: Request, @Query() query: DiscoverProductsQueryDto) {
    return this.catalogService.discoverProducts(req, query);
  }
}
