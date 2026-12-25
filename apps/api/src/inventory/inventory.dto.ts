import { Transform } from 'class-transformer';
import {
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { trimString } from '../common/dto.helpers.js';

export class InventoryFilterQueryDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(64)
  productionUnitId?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(64)
  variantId?: string;
}

export class ExpiriesFilterQueryDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(64)
  productionUnitId?: string;
}

export class ReceiveStockDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  productionUnitId!: string;

  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  variantId!: string;

  @IsInt()
  @Min(1)
  quantity!: number;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(500)
  reason?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(100)
  lotCode?: string | null;

  @IsOptional()
  @Transform(({ value }) => {
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    return trimmed === '' ? null : trimmed;
  })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'manufacturingDate must be a YYYY-MM-DD date.' })
  manufacturingDate?: string | null;

  @IsOptional()
  @Transform(({ value }) => {
    if (typeof value !== 'string') return value;
    const trimmed = value.trim();
    return trimmed === '' ? null : trimmed;
  })
  @Matches(/^\d{4}-\d{2}-\d{2}$/, { message: 'expiryDate must be a YYYY-MM-DD date.' })
  expiryDate?: string | null;
}

export class AdjustStockDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  batchId!: string;

  @IsInt()
  onHandDelta!: number;

  @Transform(trimString)
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}
