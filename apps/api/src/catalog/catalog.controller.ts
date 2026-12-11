import { Body, Controller, Get, Param, Patch, Post, Put, Query, Req } from '@nestjs/common';
import { Request } from 'express';
import { CatalogService } from './catalog.service';

@Controller()
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @Get('products')
  async listManufacturerProducts(@Req() req: Request) {
    return this.catalogService.listManufacturerProducts(req);
  }

  @Post('products')
  async createProduct(@Req() req: Request, @Body() body: any) {
    return this.catalogService.createProduct(req, body);
  }

  @Patch('products/:id')
  async updateProduct(@Req() req: Request, @Param('id') id: string, @Body() body: any) {
    return this.catalogService.updateProduct(req, id, body);
  }

  @Post('products/:id/variants')
  async createVariant(@Req() req: Request, @Param('id') id: string, @Body() body: any) {
    return this.catalogService.createVariant(req, id, body);
  }

  @Patch('variants/:id')
  async updateVariant(@Req() req: Request, @Param('id') id: string, @Body() body: any) {
    return this.catalogService.updateVariant(req, id, body);
  }

  @Put('variants/:id/price-tiers')
  async replacePriceTiers(@Req() req: Request, @Param('id') id: string, @Body() body: any) {
    return this.catalogService.replacePriceTiers(req, id, body);
  }

  @Put('variants/:id/availability')
  async setVariantAvailability(@Req() req: Request, @Param('id') id: string, @Body() body: any) {
    return this.catalogService.setVariantAvailability(req, id, body);
  }

  @Get('discovery/manufacturers')
  async discoverManufacturers(
    @Req() req: Request,
    @Query('q') q?: string,
    @Query('city') city?: string,
    @Query('state') state?: string,
  ) {
    return this.catalogService.discoverManufacturers(req, { q, city, state });
  }

  @Get('discovery/manufacturers/:id')
  async discoverManufacturerById(@Req() req: Request, @Param('id') id: string) {
    return this.catalogService.discoverManufacturerById(req, id);
  }

  @Get('discovery/products')
  async discoverProducts(
    @Req() req: Request,
    @Query('q') q?: string,
    @Query('categoryId') categoryId?: string,
    @Query('manufacturerId') manufacturerId?: string,
    @Query('brandName') brandName?: string,
    @Query('city') city?: string,
    @Query('state') state?: string,
  ) {
    return this.catalogService.discoverProducts(req, {
      q,
      categoryId,
      manufacturerId,
      brandName,
      city,
      state,
    });
  }
}
