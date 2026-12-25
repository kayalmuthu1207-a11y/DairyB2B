import { Body, Controller, Param, Post, Put, Req } from '@nestjs/common';
import { IsInt, IsString, Max, MaxLength, Min } from 'class-validator';
import { AccessService } from './access.service.js';
import { Roles } from './auth.decorators.js';
import { UploadsService } from './uploads.service.js';

class CreateUploadDto {
  @IsString() @MaxLength(255) fileName!: string;
  @IsString() @MaxLength(100) mimeType!: string;
  @IsInt() @Min(1) @Max(5 * 1024 * 1024) byteSize!: number;
}
class UploadPartDto {
  @IsString() @MaxLength(699052) base64!: string;
}

@Controller('uploads')
@Roles('manufacturer_owner', 'retailer_owner', 'retailer_staff')
export class UploadsController {
  constructor(private readonly uploads: UploadsService, private readonly access: AccessService) {}

  @Post()
  async create(@Req() req: any, @Body() body: CreateUploadDto) {
    const user = await this.access.requireUser(req);
    return this.uploads.create(user.id, body);
  }

  @Put(':id/parts/:index')
  async part(@Req() req: any, @Param('id') id: string, @Param('index') index: string, @Body() body: UploadPartDto) {
    const user = await this.access.requireUser(req);
    return this.uploads.putPart(user.id, id, /^\d+$/.test(index) ? Number(index) : -1, body.base64);
  }
}
