import { Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { Request } from 'express';
import { NotificationsService } from './notifications.service';

@Controller()
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Get('notifications')
  async listNotifications(@Req() req: Request) {
    return this.notificationsService.listNotifications(req);
  }

  @Post('notifications/:id/read')
  async markRead(@Req() req: Request, @Param('id') id: string) {
    return this.notificationsService.markRead(req, id);
  }

  @Get('dashboards/manufacturer')
  async getManufacturerDashboard(@Req() req: Request) {
    return this.notificationsService.getManufacturerDashboard(req);
  }

  @Get('dashboards/retailer')
  async getRetailerDashboard(@Req() req: Request, @Query('branchId') branchId?: string) {
    return this.notificationsService.getRetailerDashboard(req, branchId);
  }
}
