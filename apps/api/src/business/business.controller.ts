import { Body, Controller, Get, Param, Patch, Post, Put, Req } from '@nestjs/common';
import { Request } from 'express';
import { BusinessService } from './business.service';

@Controller()
export class BusinessController {
  constructor(private readonly businessService: BusinessService) {}

  @Post('businesses')
  async createBusiness(@Req() req: Request, @Body() body: any) {
    const user = await this.businessService.requireAuthUser(req);
    return this.businessService.createBusiness(user.id, body);
  }

  @Get('businesses/current')
  async getCurrentBusiness(@Req() req: Request) {
    const user = await this.businessService.requireAuthUser(req);
    return this.businessService.getCurrentBusiness(user.id);
  }

  @Patch('businesses/current')
  async updateCurrentBusiness(@Req() req: Request, @Body() body: any) {
    const user = await this.businessService.requireAuthUser(req);
    return this.businessService.updateCurrentBusiness(user.id, body);
  }

  @Get('businesses/current/delivery-settings')
  async getDeliverySettings(@Req() req: Request) {
    const user = await this.businessService.requireAuthUser(req);
    return this.businessService.getDeliverySettings(user.id);
  }

  @Put('businesses/current/delivery-settings')
  async upsertDeliverySettings(@Req() req: Request, @Body() body: any) {
    const user = await this.businessService.requireAuthUser(req);
    return this.businessService.upsertDeliverySettings(user.id, body);
  }

  @Patch('businesses/current/expiry-alert')
  async updateExpiryAlert(@Req() req: Request, @Body() body: any) {
    const user = await this.businessService.requireAuthUser(req);
    return this.businessService.updateExpiryAlert(user.id, body);
  }

  @Get('production-units')
  async listProductionUnits(@Req() req: Request) {
    const user = await this.businessService.requireAuthUser(req);
    return this.businessService.listProductionUnits(user.id);
  }

  @Post('production-units')
  async createProductionUnit(@Req() req: Request, @Body() body: any) {
    const user = await this.businessService.requireAuthUser(req);
    return this.businessService.createProductionUnit(user.id, body);
  }

  @Patch('production-units/:id')
  async updateProductionUnit(@Req() req: Request, @Param('id') id: string, @Body() body: any) {
    const user = await this.businessService.requireAuthUser(req);
    return this.businessService.updateProductionUnit(user.id, id, body);
  }

  @Get('branches')
  async listBranches(@Req() req: Request) {
    const user = await this.businessService.requireAuthUser(req);
    return this.businessService.listBranches(user.id);
  }

  @Post('branches')
  async createBranch(@Req() req: Request, @Body() body: any) {
    const user = await this.businessService.requireAuthUser(req);
    return this.businessService.createBranch(user.id, body);
  }

  @Patch('branches/:id')
  async updateBranch(@Req() req: Request, @Param('id') id: string, @Body() body: any) {
    const user = await this.businessService.requireAuthUser(req);
    return this.businessService.updateBranch(user.id, id, body);
  }

  @Get('staff')
  async listStaff(@Req() req: Request) {
    const user = await this.businessService.requireAuthUser(req);
    return this.businessService.listBusinessStaff(user.id);
  }

  @Post('staff')
  async createStaff(@Req() req: Request, @Body() body: any) {
    const user = await this.businessService.requireAuthUser(req);
    return this.businessService.createStaff(user.id, body);
  }

  @Patch('staff/:id')
  async updateStaff(@Req() req: Request, @Param('id') id: string, @Body() body: any) {
    const user = await this.businessService.requireAuthUser(req);
    return this.businessService.updateStaff(user.id, id, body);
  }

  @Get('categories')
  async getCategories() {
    return this.businessService.getCategories();
  }
}
