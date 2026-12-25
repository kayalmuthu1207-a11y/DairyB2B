import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { trimString } from '../common/dto.helpers.js';

export class CreateComplaintDto {
  @Transform(trimString)
  @IsIn(['damaged', 'missing', 'expired'])
  type!: 'damaged' | 'missing' | 'expired';

  @Transform(trimString)
  @IsString()
  @MinLength(5)
  @MaxLength(1000)
  description!: string;
}

export class UpdateComplaintDto {
  @Transform(trimString)
  @IsIn(['open', 'in_review', 'resolved'])
  status!: 'open' | 'in_review' | 'resolved';

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(1000)
  resolutionNote?: string | null;
}

export class AttachComplaintEvidenceDto {
  @IsOptional()
  @IsString()
  @MaxLength(64)
  uploadId?: string;
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(255)
  fileName?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(100)
  contentType?: string;

  @IsOptional()
  @IsString()
  @MaxLength(7500000)
  base64Content?: string;
}
