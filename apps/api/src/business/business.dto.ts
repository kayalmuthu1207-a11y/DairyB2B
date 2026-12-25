import { Transform, Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { trimLowerString, trimString } from '../common/dto.helpers.js';

export class CreateAddressDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'address line1 is required.' })
  @MaxLength(200)
  line1!: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(200)
  line2?: string | null;

  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'address city is required.' })
  @MaxLength(100)
  city!: string;

  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'address state is required.' })
  @MaxLength(100)
  state!: string;

  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'address postalCode is required.' })
  @MaxLength(20)
  postalCode!: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(10)
  country?: string | null;
}

export class UpdateAddressDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  line1?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(200)
  line2?: string | null;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  city?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  state?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(20)
  postalCode?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(10)
  country?: string | null;
}

export class CreateBusinessDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'legalName is required.' })
  @MaxLength(200)
  legalName!: string;

  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'displayName is required.' })
  @MaxLength(200)
  displayName!: string;

  @Transform(trimLowerString)
  @IsEmail({}, { message: 'business email must be valid.' })
  @MaxLength(254)
  email!: string;

  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'phone is required.' })
  @MaxLength(32)
  phone!: string;

  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'submittedDetails is required.' })
  @MaxLength(2000)
  submittedDetails!: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(20)
  gstin?: string | null;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(32)
  fssaiNumber?: string | null;

  @ValidateNested()
  @Type(() => CreateAddressDto)
  @IsNotEmpty({ message: 'address is required.' })
  address!: CreateAddressDto;
}

export class UpdateBusinessDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  legalName?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  displayName?: string;

  @IsOptional()
  @Transform(trimLowerString)
  @IsEmail()
  @MaxLength(254)
  email?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(32)
  phone?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(2000)
  submittedDetails?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(20)
  gstin?: string | null;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(32)
  fssaiNumber?: string | null;

  @IsOptional()
  @ValidateNested()
  @Type(() => UpdateAddressDto)
  address?: UpdateAddressDto;
}

export class UpsertDeliverySettingsDto {
  @IsNumber()
  @Min(0)
  chargePaise!: number;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(1000)
  conditionsNote?: string | null;

  @IsOptional()
  @IsNumber()
  @Min(0)
  minimumOrderPaise?: number | null;
}

export class UpdateExpiryAlertDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(3650)
  expiryAlertLeadDays?: number | null;
}

export class CreateLocationDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'name is required.' })
  @MaxLength(160)
  name!: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(160)
  contactName?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(32)
  contactPhone?: string;

  @IsOptional()
  @IsIn(['active', 'inactive'])
  status?: 'active' | 'inactive';

  @ValidateNested()
  @Type(() => CreateAddressDto)
  @IsNotEmpty({ message: 'address is required.' })
  address!: CreateAddressDto;
}

export class UpdateLocationDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(160)
  name?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(160)
  contactName?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(32)
  contactPhone?: string;

  @IsOptional()
  @IsIn(['active', 'inactive'])
  status?: 'active' | 'inactive';

  @IsOptional()
  @ValidateNested()
  @Type(() => UpdateAddressDto)
  address?: UpdateAddressDto;
}

export class StaffAssignmentDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  productionUnitId?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  retailerBranchId?: string;
}

export class CreateStaffDto {
  @Transform(trimLowerString)
  @IsEmail({}, { message: 'email must be valid.' })
  @MaxLength(254)
  email!: string;

  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'fullName is required.' })
  @MaxLength(160)
  fullName!: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(32)
  phone?: string | null;

  @IsString()
  @MinLength(12, { message: 'initialPassword must be between 12 and 72 characters.' })
  @MaxLength(72, { message: 'initialPassword must be between 12 and 72 characters.' })
  @Matches(/^(?=.*[A-Za-z])(?=.*[0-9]).+$/, {
    message: 'initialPassword must contain at least one letter and one number.',
  })
  initialPassword!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => StaffAssignmentDto)
  assignments!: StaffAssignmentDto[];
}

export class UpdateStaffDto {
  @IsOptional()
  @IsIn(['active', 'disabled'])
  status?: 'active' | 'disabled';

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => StaffAssignmentDto)
  assignments?: StaffAssignmentDto[];
}
