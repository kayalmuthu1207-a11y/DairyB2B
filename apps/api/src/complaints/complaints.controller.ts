import { Body, Controller, Get, Param, Patch, Post, Req } from '@nestjs/common';
import { Request } from 'express';
import { ComplaintsService } from './complaints.service';

@Controller()
export class ComplaintsController {
  constructor(private readonly complaintsService: ComplaintsService) {}

  @Get('complaints')
  async listComplaints(@Req() req: Request) {
    return this.complaintsService.listComplaints(req);
  }

  @Post('orders/:id/complaints')
  async createComplaint(@Req() req: Request, @Param('id') id: string, @Body() body: any) {
    return this.complaintsService.createComplaint(req, id, body);
  }

  @Patch('complaints/:id')
  async updateComplaint(@Req() req: Request, @Param('id') id: string, @Body() body: any) {
    return this.complaintsService.updateComplaint(req, id, body);
  }
}
