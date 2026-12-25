import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Request, Response } from 'express';
import { Roles } from '../common/auth.decorators.js';
import { applySecureDownloadHeaders, MAX_UPLOAD_BYTES, streamPrivateFile } from '../common/upload.security.js';
import {
  AttachComplaintEvidenceDto,
  CreateComplaintDto,
  UpdateComplaintDto,
} from './complaints.dto.js';
import { ComplaintsService } from './complaints.service.js';

@Controller()
export class ComplaintsController {
  constructor(private readonly complaintsService: ComplaintsService) {}

  @Roles('platform_admin', 'manufacturer_owner', 'manufacturer_staff', 'retailer_owner', 'retailer_staff')
  @Get('complaints')
  async listComplaints(@Req() req: Request) {
    return this.complaintsService.listComplaints(req);
  }

  @Roles('retailer_owner', 'retailer_staff')
  @Post('orders/:id/complaints')
  async createComplaint(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() body: CreateComplaintDto,
  ) {
    return this.complaintsService.createComplaint(req, id, body);
  }

  @Roles('manufacturer_owner', 'platform_admin')
  @Patch('complaints/:id')
  async updateComplaint(
    @Req() req: Request,
    @Param('id') id: string,
    @Body() body: UpdateComplaintDto,
  ) {
    return this.complaintsService.updateComplaint(req, id, body);
  }

  @Roles('retailer_owner', 'retailer_staff')
  @Post('complaints/:id/evidence')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_UPLOAD_BYTES, files: 1 },
    }),
  )
  async attachEvidence(
    @Req() req: Request,
    @Param('id') id: string,
    @UploadedFile() file: { originalname: string; mimetype: string; buffer: Buffer } | undefined,
    @Body() body: AttachComplaintEvidenceDto,
  ) {
    return this.complaintsService.attachEvidence(req, id, file, body);
  }

  @Roles('platform_admin', 'manufacturer_owner', 'manufacturer_staff', 'retailer_owner', 'retailer_staff')
  @Get('complaints/evidence/:evidenceId')
  async downloadEvidence(
    @Req() req: Request,
    @Param('evidenceId') evidenceId: string,
    @Res() res: Response,
  ) {
    const file = await this.complaintsService.getEvidenceFile(req, evidenceId);
    applySecureDownloadHeaders(res, {
      fileName: file.fileName,
      mimeType: file.contentType,
      fallbackName: 'complaint-evidence',
    });
    streamPrivateFile(res, file.buffer);
  }
}
