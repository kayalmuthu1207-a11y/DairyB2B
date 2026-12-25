import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';
import { trimLowerString, trimString } from '../common/dto.helpers.js';

export class AdminListBusinessesQueryDto {
  @IsOptional()
  @Transform(trimString)
  @IsIn(['pending_review', 'approved', 'rejected', 'suspended'])
  status?: 'pending_review' | 'approved' | 'rejected' | 'suspended';

  @IsOptional()
  @Transform(trimString)
  @IsIn(['manufacturer', 'retailer'])
  type?: 'manufacturer' | 'retailer';
}

export class AdminListUsersQueryDto {
  @IsOptional()
  @Transform(trimString)
  @IsIn([
    'platform_admin',
    'manufacturer_owner',
    'manufacturer_staff',
    'retailer_owner',
    'retailer_staff',
  ])
  role?:
    | 'platform_admin'
    | 'manufacturer_owner'
    | 'manufacturer_staff'
    | 'retailer_owner'
    | 'retailer_staff';

  @IsOptional()
  @Transform(trimString)
  @IsIn(['active', 'disabled'])
  status?: 'active' | 'disabled';

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(64)
  businessId?: string;
}

export class AdminReviewBusinessDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(1000)
  reviewNote?: string;
}

export class AdminCreateCategoryDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'name and slug are required' })
  @MaxLength(120)
  name!: string;

  @Transform(trimLowerString)
  @IsString()
  @IsNotEmpty({ message: 'name and slug are required' })
  @MaxLength(120)
  slug!: string;

  @IsOptional()
  @IsBoolean()
  tracksBatches?: boolean;

  @IsOptional()
  @IsBoolean()
  tracksExpiry?: boolean;
}

export class AdminUpdateCategoryDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @Transform(trimLowerString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  slug?: string;

  @IsOptional()
  @IsBoolean()
  tracksBatches?: boolean;

  @IsOptional()
  @IsBoolean()
  tracksExpiry?: boolean;
}
