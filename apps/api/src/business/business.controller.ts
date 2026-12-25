import { Body, Controller, Get, Param, Patch, Post, Put, Req } from '@nestjs/common';
import { Request } from 'express';
import { Public, Roles } from '../common/auth.decorators.js';
import {
  CreateBusinessDto,
  CreateLocationDto,
  CreateStaffDto,
  UpdateBusinessDto,
  UpdateExpiryAlertDto,
  UpdateLocationDto,
  UpdateStaffDto,
  UpsertDeliverySettingsDto,
} from './business.dto.js';
import { BusinessService } from './business.service.js';

@Controller()
export class BusinessController {
  constructor(private readonly businessService: BusinessService) {}

  @Roles('manufacturer_owner', 'retailer_owner')
  @Post('businesses')
  async createBusiness(@Req() req: Request, @Body() body: CreateBusinessDto) {
    const user = await this.businessService.requireAuthUser(req);
    return this.businessService.createBusiness(user.id, body);
  }

  @Roles('manufacturer_owner', 'manufacturer_staff', 'retailer_owner', 'retailer_staff')
  @Get('businesses/current')
  async getCurrentBusiness(@Req() req: Request) {
    const user = await this.businessService.requireAuthUser(req);
    return this.businessService.getCurrentBusiness(user.id);
  }

  @Roles('manufacturer_owner', 'retailer_owner')
  @Patch('businesses/current')
  async updateCurrentBusiness(@Req() req: Request, @Body() body: UpdateBusinessDto) {
    const user = await this.businessService.requireAuthUser(req);
    return this.businessService.updateCurrentBusiness(user.id, body);
  }

  @Roles('manufacturer_owner', 'manufacturer_staff')
  @Get('businesses/current/delivery-settings')
  async getDeliverySettings(@Req() req: Request) {
    const user = await this.businessService.requireAuthUser(req);
    return this.businessService.getDeliverySettings(user.id);
  }

  @Roles('manufacturer_owner')
  @Put('businesses/current/delivery-settings')
  async upsertDeliverySettings(@Req() req: Request, @Body() body: UpsertDeliverySettingsDto) {
    const user = await this.businessService.requireAuthUser(req);
    return this.businessService.upsertDeliverySettings(user.id, body);
  }

  @Roles('manufacturer_owner')
  @Patch('businesses/current/expiry-alert')
  async updateExpiryAlert(@Req() req: Request, @Body() body: UpdateExpiryAlertDto) {
    const user = await this.businessService.requireAuthUser(req);
    return this.businessService.updateExpiryAlert(user.id, body);
  }

  @Roles('manufacturer_owner', 'manufacturer_staff')
  @Get('production-units')
  async listProductionUnits(@Req() req: Request) {
    const user = await this.businessService.requireAuthUser(req);
    return this.businessService.listProductionUnits(user.id);
  }

  @Roles('manufacturer_owner')
  @Post('production-units')
  async createProductionUnit(@Req() req: Request, @Body() body: CreateLocationDto) {
    const user = await this.businessService.requireAuthUser(req);
    return this.businessService.createProductionUnit(user.id, body);
  }

  @Roles('manufacturer_owner')
  @Patch('production-units/:id')
  async updateProductionUnit(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() body: UpdateLocationDto,
  ) {
    const user = await this.businessService.requireAuthUser(req);
    return this.businessService.updateProductionUnit(user.id, id, body);
  }

  @Roles('retailer_owner', 'retailer_staff')
  @Get('branches')
  async listBranches(@Req() req: Request) {
    const user = await this.businessService.requireAuthUser(req);
    return this.businessService.listBranches(user.id);
  }

  @Roles('retailer_owner')
  @Post('branches')
  async createBranch(@Req() req: Request, @Body() body: CreateLocationDto) {
    const user = await this.businessService.requireAuthUser(req);
    return this.businessService.createBranch(user.id, body);
  }

  @Roles('retailer_owner')
  @Patch('branches/:id')
  async updateBranch(@Req() req: Request, @Param('id') id: string, @Body() body: UpdateLocationDto) {
    const user = await this.businessService.requireAuthUser(req);
    return this.businessService.updateBranch(user.id, id, body);
  }

  @Roles('manufacturer_owner', 'retailer_owner')
  @Get('staff')
  async listStaff(@Req() req: Request) {
    const user = await this.businessService.requireAuthUser(req);
    return this.businessService.listBusinessStaff(user.id);
  }

  @Roles('manufacturer_owner', 'retailer_owner')
  @Post('staff')
  async createStaff(@Req() req: Request, @Body() body: CreateStaffDto) {
    const user = await this.businessService.requireAuthUser(req);
    return this.businessService.createStaff(user.id, body);
  }

  @Roles('manufacturer_owner', 'retailer_owner')
  @Patch('staff/:id')
  async updateStaff(@Req() req: Request, @Param('id') id: string, @Body() body: UpdateStaffDto) {
    const user = await this.businessService.requireAuthUser(req);
    return this.businessService.updateStaff(user.id, id, body);
  }

  @Public()
  @Get('categories')
  async getCategories() {
    return this.businessService.getCategories();
  }
}
