import { Transform } from 'class-transformer';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { trimString } from '../common/dto.helpers.js';

export class RetailerDashboardQueryDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(64)
  branchId?: string;
}
