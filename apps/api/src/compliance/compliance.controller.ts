import { Body, Controller, Get, Param, Post, Query, Req, Res, UploadedFile, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Request, Response } from 'express';
import { Roles } from '../common/auth.decorators.js';
import { applySecureDownloadHeaders, MAX_UPLOAD_BYTES, streamPrivateFile } from '../common/upload.security.js';
import {
  AdminListComplianceQueryDto,
  AdminReviewComplianceDto,
  AttachComplianceDocumentDto,
  CreateComplianceRecordDto,
} from './compliance.dto.js';
import { ComplianceService } from './compliance.service.js';

@Controller()
export class ComplianceController {
  constructor(private readonly complianceService: ComplianceService) {}

  @Roles('manufacturer_owner', 'manufacturer_staff', 'retailer_owner', 'retailer_staff')
  @Get('compliance')
  async listBusinessCompliance(@Req() req: Request) {
    return this.complianceService.listBusinessCompliance(req);
  }

  @Roles('manufacturer_owner', 'retailer_owner')
  @Post('compliance')
  async createComplianceRecord(@Req() req: Request, @Body() body: CreateComplianceRecordDto) {
    return this.complianceService.createComplianceRecord(req, body);
  }

  @Roles('manufacturer_owner', 'retailer_owner')
  @Post('compliance/:id/document')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
    }),
  )
  async attachDocument(
    @Req() req: Request,
    @Param('id') id: string,
    @UploadedFile() file: { originalname: string; mimetype: string; buffer: Buffer } | undefined,
    @Body() body: AttachComplianceDocumentDto,
  ) {
    return this.complianceService.attachDocument(req, id, file, body);
  }

  @Roles('platform_admin', 'manufacturer_owner', 'manufacturer_staff', 'retailer_owner', 'retailer_staff')
  @Get('compliance/documents/:id')
  async downloadDocument(@Req() req: Request, @Param('id') id: string, @Res() res: Response) {
    const file = await this.complianceService.getDocumentFile(req, id);
    applySecureDownloadHeaders(res, {
      fileName: file.fileName,
      mimeType: file.mimeType,
      fallbackName: 'compliance-document',
    });
    streamPrivateFile(res, file.buffer);
  }

  @Roles('platform_admin')
  @Get('admin/compliance')
  async adminListCompliance(@Req() req: Request, @Query() query: AdminListComplianceQueryDto) {
    return this.complianceService.adminListCompliance(req, query.status, query.businessId);
  }

  @Roles('platform_admin')
  @Post('admin/compliance/:id/review')
  async adminReviewCompliance(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() body: AdminReviewComplianceDto,
  ) {
    return this.complianceService.adminReviewCompliance(req, id, body);
  }
}
