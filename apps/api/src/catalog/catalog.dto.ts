import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { trimString } from '../common/dto.helpers.js';

export class CreateProductDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  categoryId!: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(160)
  brandName?: string;

  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name!: string;

  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(2000)
  description!: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(1000)
  imageUrl?: string | null;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(2000)
  ingredients?: string | null;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(1000)
  allergenInfo?: string | null;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(1000)
  storageNotes?: string | null;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(1000)
  shelfLifeNotes?: string | null;
}

export class UpdateProductDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  categoryId?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(160)
  brandName?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  name?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(2000)
  description?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(1000)
  imageUrl?: string | null;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(2000)
  ingredients?: string | null;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(1000)
  allergenInfo?: string | null;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(1000)
  storageNotes?: string | null;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(1000)
  shelfLifeNotes?: string | null;

  @IsOptional()
  @Transform(trimString)
  @IsIn(['draft', 'published', 'archived'])
  status?: 'draft' | 'published' | 'archived';
}

export class CreateVariantDto {
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(64)
  sku!: string;

  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  displayName!: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(240)
  packageDescription?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(120)
  packageSizeText?: string | null;

  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  saleUnit!: string;

  @IsInt()
  @Min(1)
  moq!: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  quantityIncrement?: number | null;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(1000)
  imageUrl?: string | null;
}

export class UpdateVariantDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MinLength(2)
  @MaxLength(120)
  displayName?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(240)
  packageDescription?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(120)
  packageSizeText?: string | null;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  saleUnit?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  moq?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  quantityIncrement?: number | null;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(1000)
  imageUrl?: string | null;

  @IsOptional()
  @Transform(trimString)
  @IsIn(['active', 'inactive'])
  status?: 'active' | 'inactive';
}

export class PriceTierDto {
  @IsInt()
  @Min(1)
  minQuantity!: number;

  @IsInt()
  @Min(1)
  unitPricePaise!: number;
}

export class ReplacePriceTiersDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PriceTierDto)
  tiers!: PriceTierDto[];
}

export class VariantUnitAvailabilityDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  productionUnitId!: string;

  @IsBoolean()
  isAvailable!: boolean;
}

export class SetVariantAvailabilityDto {
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => VariantUnitAvailabilityDto)
  units!: VariantUnitAvailabilityDto[];
}

export class DiscoverManufacturersQueryDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(120)
  q?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(100)
  city?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(100)
  state?: string;
}

export class DiscoverProductsQueryDto extends DiscoverManufacturersQueryDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(64)
  categoryId?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(64)
  manufacturerId?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(160)
  brandName?: string;
}
