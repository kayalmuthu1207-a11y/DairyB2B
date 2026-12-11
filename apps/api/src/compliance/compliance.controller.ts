import { Body, Controller, Get, Param, Post, Query, Req, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Request, Response } from 'express';
import { ComplianceService } from './compliance.service';

@Controller()
export class ComplianceController {
  constructor(private readonly complianceService: ComplianceService) {}

  @Get('compliance')
  async listBusinessCompliance(@Req() req: Request) {
    return this.complianceService.listBusinessCompliance(req);
  }

  @Post('compliance')
  async createComplianceRecord(@Req() req: Request, @Body() body: any) {
    return this.complianceService.createComplianceRecord(req, body);
  }

  @Post('compliance/:id/document')
  @UseInterceptors(FileInterceptor('file'))
  async attachDocument(
    @Req() req: Request,
    @Param('id') id: string,
    @UploadedFile() file: { originalname: string; mimetype: string; buffer: Buffer } | undefined,
    @Body() body: any,
  ) {
    return this.complianceService.attachDocument(req, id, file, body);
  }

  @Get('compliance/documents/:id')
  async downloadDocument(@Req() req: Request, @Param('id') id: string, @Res() res: Response) {
    const file = await this.complianceService.getDocumentFile(req, id);
    res.setHeader('Content-Type', file.mimeType);
    res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(file.fileName)}"`);
    res.send(file.buffer);
  }

  @Get('admin/compliance')
  async adminListCompliance(
    @Req() req: Request,
    @Query('status') status?: string,
    @Query('businessId') businessId?: string,
  ) {
    return this.complianceService.adminListCompliance(req, status, businessId);
  }

  @Post('admin/compliance/:id/review')
  async adminReviewCompliance(@Req() req: Request, @Param('id') id: string, @Body() body: any) {
    return this.complianceService.adminReviewCompliance(req, id, body);
  }
}
