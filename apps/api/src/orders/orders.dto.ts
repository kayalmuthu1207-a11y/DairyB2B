import { Transform, Type } from 'class-transformer';
import {
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  Max,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { trimString } from '../common/dto.helpers.js';

export class CartItemInputDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  variantId!: string;

  @IsInt()
  @Min(1)
  @Max(1000000)
  quantity!: number;
}

export class ReplaceCartDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(64)
  manufacturerBusinessId?: string | null;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(64)
  retailerBranchId?: string | null;

  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => CartItemInputDto)
  items!: CartItemInputDto[];
}

export class QuoteOrCreateOrderDto {
  @IsOptional()
  @Transform(trimString)
  @IsIn(['prepaid', 'pay_on_delivery', 'business_credit'])
  paymentMethod?: 'prepaid' | 'pay_on_delivery' | 'business_credit';

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(64)
  retailerBranchId?: string | null;
}

export class ListOrdersQueryDto {
  @IsOptional()
  @Transform(trimString)
  @IsIn([
    'submitted',
    'rejected',
    'accepted',
    'reserved',
    'processing',
    'dispatched',
    'completed',
    'cancellation_requested',
    'cancelled',
    'exception',
  ])
  status?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(64)
  branchId?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(64)
  productionUnitId?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(64)
  manufacturerBusinessId?: string;
}

export class OrderReasonDto {
  @Transform(trimString)
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}

export class OptionalOrderReasonDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(500)
  reason?: string;
}

export class AllocateOrderDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  productionUnitId!: string;
}

export class DispatchOrderDto {
  @IsOptional()
  @Transform(trimString)
  @IsIn(['manufacturer_managed', 'retailer_pickup', 'third_party'])
  mode?: 'manufacturer_managed' | 'retailer_pickup' | 'third_party';

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(100)
  providerKey?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(120)
  personnelName?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(32)
  personnelPhone?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(120)
  partnerName?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(120)
  bookingReference?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(120)
  trackingReference?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(500)
  pickupNotes?: string;
}

export class DecideCancellationDto {
  @IsBoolean()
  approved!: boolean;

  @Transform(trimString)
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  reason!: string;
}
