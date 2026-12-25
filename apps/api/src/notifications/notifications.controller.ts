import { Controller, Get, Param, Post, Query, Req } from '@nestjs/common';
import { Request } from 'express';
import { Roles } from '../common/auth.decorators.js';
import { RetailerDashboardQueryDto } from './notifications.dto.js';
import { NotificationsService } from './notifications.service.js';

@Controller()
export class NotificationsController {
  constructor(private readonly notificationsService: NotificationsService) {}

  @Roles('platform_admin', 'manufacturer_owner', 'manufacturer_staff', 'retailer_owner', 'retailer_staff')
  @Get('notifications')
  async listNotifications(@Req() req: Request) {
    return this.notificationsService.listNotifications(req);
  }

  @Roles('platform_admin', 'manufacturer_owner', 'manufacturer_staff', 'retailer_owner', 'retailer_staff')
  @Get('notifications/unread-count')
  async getUnreadCount(@Req() req: Request) {
    return this.notificationsService.getUnreadCount(req);
  }

  @Roles('platform_admin', 'manufacturer_owner', 'manufacturer_staff', 'retailer_owner', 'retailer_staff')
  @Post('notifications/read-all')
  async markAllRead(@Req() req: Request) {
    return this.notificationsService.markAllRead(req);
  }

  @Roles('platform_admin', 'manufacturer_owner', 'manufacturer_staff', 'retailer_owner', 'retailer_staff')
  @Post('notifications/:id/read')
  async markRead(@Req() req: Request, @Param('id') id: string) {
    return this.notificationsService.markRead(req, id);
  }

  @Roles('manufacturer_owner', 'manufacturer_staff')
  @Get('dashboards/manufacturer')
  async getManufacturerDashboard(@Req() req: Request) {
    return this.notificationsService.getManufacturerDashboard(req);
  }

  @Roles('retailer_owner', 'retailer_staff')
  @Get('dashboards/retailer')
  async getRetailerDashboard(@Req() req: Request, @Query() query: RetailerDashboardQueryDto) {
    return this.notificationsService.getRetailerDashboard(req, query.branchId);
  }
}
