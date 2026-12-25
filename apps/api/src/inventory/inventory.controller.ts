import { Body, Controller, Get, Post, Query, Req } from '@nestjs/common';
import { Request } from 'express';
import { Roles } from '../common/auth.decorators.js';
import {
  AdjustStockDto,
  ExpiriesFilterQueryDto,
  InventoryFilterQueryDto,
  ReceiveStockDto,
} from './inventory.dto.js';
import { InventoryService } from './inventory.service.js';

@Roles('manufacturer_owner', 'manufacturer_staff')
@Controller('inventory')
export class InventoryController {
  constructor(private readonly inventoryService: InventoryService) {}

  @Get()
  async listInventory(@Req() req: Request, @Query() query: InventoryFilterQueryDto) {
    return this.inventoryService.listInventory(req, query.productionUnitId, query.variantId);
  }

  @Get('movements')
  async listMovements(@Req() req: Request, @Query() query: InventoryFilterQueryDto) {
    return this.inventoryService.listMovements(req, query.productionUnitId, query.variantId);
  }

  @Get('expiries')
  async listExpiries(@Req() req: Request, @Query() query: ExpiriesFilterQueryDto) {
    return this.inventoryService.listExpiries(req, query.productionUnitId);
  }

  @Post('receipts')
  async receiveStock(@Req() req: Request, @Body() body: ReceiveStockDto) {
    return this.inventoryService.receiveStock(req, body);
  }

  @Post('adjustments')
  async adjustStock(@Req() req: Request, @Body() body: AdjustStockDto) {
    return this.inventoryService.adjustStock(req, body);
  }
}
