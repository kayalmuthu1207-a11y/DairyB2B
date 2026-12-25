import { Transform } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { trimString } from '../common/dto.helpers.js';

export class PaymentNoteDto {
  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(500)
  note?: string;
}

export class CreateCreditApprovalDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty()
  @MaxLength(64)
  retailerBusinessId!: string;

  @Transform(trimString)
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  termsText!: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  creditLimitPaise?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  paymentTermDays?: number | null;
}

export class UpdateCreditApprovalDto {
  @IsOptional()
  @Transform(trimString)
  @IsIn(['approved', 'revoked'])
  status?: 'approved' | 'revoked';

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MinLength(3)
  @MaxLength(500)
  termsText?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  creditLimitPaise?: number | null;

  @IsOptional()
  @IsInt()
  @Min(1)
  paymentTermDays?: number | null;
}
