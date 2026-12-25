import { Transform } from 'class-transformer';
import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { trimString } from '../common/dto.helpers.js';

export class CreateComplianceRecordDto {
  @Transform(trimString)
  @IsString()
  @MinLength(6)
  @MaxLength(32)
  fssaiNumber!: string;

  @Transform(trimString)
  @IsIn(['basic_registration', 'state_licence', 'central_licence'])
  licenceType!: 'basic_registration' | 'state_licence' | 'central_licence';

  @Transform(trimString)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'validFrom must be a YYYY-MM-DD date.' })
  validFrom!: string;

  @Transform(trimString)
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'expiryDate must be a YYYY-MM-DD date.' })
  expiryDate!: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(20)
  gstin?: string | null;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(300)
  documentReference?: string | null;
}

export class AttachComplianceDocumentDto {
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

export class AdminListComplianceQueryDto {
  @IsOptional()
  @Transform(trimString)
  @IsIn(['pending', 'verified', 'rejected', 'expired'])
  status?: 'pending' | 'verified' | 'rejected' | 'expired';

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(64)
  businessId?: string;
}

export class AdminReviewComplianceDto {
  @Transform(trimString)
  @IsIn(['verified', 'rejected', 'expired'])
  status!: 'verified' | 'rejected' | 'expired';

  @Transform(trimString)
  @IsString()
  @MinLength(3)
  @MaxLength(1000)
  @IsNotEmpty()
  reviewNotes!: string;
}
