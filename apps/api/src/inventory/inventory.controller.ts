import { Body, Controller, Get, Post, Query, Req } from '@nestjs/common';
import { Request } from 'express';
import { InventoryService } from './inventory.service';

@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get()
  async listInventory(
    @Req() req: Request,
    @Query('productionUnitId') productionUnitId?: string,
    @Query('variantId') variantId?: string,
  ) {
    return this.inventoryService.listInventory(req, productionUnitId, variantId);
  }

  @Get('movements')
  async listMovements(
    @Req() req: Request,
    @Query('productionUnitId') productionUnitId?: string,
    @Query('variantId') variantId?: string,
  ) {
    return this.inventoryService.listMovements(req, productionUnitId, variantId);
  }

  @Get('expiries')
  async listExpiries(@Req() req: Request, @Query('productionUnitId') productionUnitId?: string) {
    return this.inventoryService.listExpiries(req, productionUnitId);
  }

  @Post('receipts')
  async receiveStock(@Req() req: Request, @Body() body: any) {
    return this.inventoryService.receiveStock(req, body);
  }

  @Post('adjustments')
  async adjustStock(@Req() req: Request, @Body() body: any) {
    return this.inventoryService.adjustStock(req, body);
  }
}
