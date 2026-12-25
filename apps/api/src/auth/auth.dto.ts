import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

const trimString = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

export class RegisterDto {
  @Transform(trimString)
  @IsEmail({}, { message: 'email must be a valid email address.' })
  @MaxLength(254)
  email!: string;

  @IsString()
  @MinLength(12, { message: 'password must be between 12 and 72 characters' })
  @MaxLength(72, { message: 'password must be between 12 and 72 characters' })
  @Matches(/^(?=.*[A-Za-z])(?=.*[0-9]).+$/, {
    message: 'password must contain at least one letter and one number',
  })
  password!: string;

  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'fullName is required' })
  @MaxLength(160)
  fullName!: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(32)
  phone?: string | null;

  @Transform(trimString)
  @IsIn(['manufacturer_owner', 'retailer_owner'], {
    message: 'role must be manufacturer_owner or retailer_owner',
  })
  role!: 'manufacturer_owner' | 'retailer_owner';
}

export class LoginDto {
  @Transform(trimString)
  @IsEmail({}, { message: 'email must be a valid email address.' })
  @MaxLength(254)
  email!: string;

  @IsString()
  @IsNotEmpty({ message: 'email and password are required' })
  @MaxLength(256)
  password!: string;
}

export class ChangePasswordDto {
  @IsString()
  @IsNotEmpty({ message: 'currentPassword and newPassword are required' })
  @MaxLength(256)
  currentPassword!: string;

  @IsString()
  @MinLength(12, { message: 'newPassword must be between 12 and 72 characters' })
  @MaxLength(72, { message: 'newPassword must be between 12 and 72 characters' })
  @Matches(/^(?=.*[A-Za-z])(?=.*[0-9]).+$/, {
    message: 'newPassword must contain at least one letter and one number',
  })
  newPassword!: string;
}

export class ForgotPasswordDto {
  @Transform(trimString)
  @IsEmail({}, { message: 'email must be a valid email address.' })
  @MaxLength(254)
  email!: string;
}

export class ResetPasswordDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'Reset token is required.' })
  @MaxLength(256)
  token!: string;

  @IsString()
  @MinLength(12, { message: 'newPassword must be between 12 and 72 characters' })
  @MaxLength(72, { message: 'newPassword must be between 12 and 72 characters' })
  @Matches(/^(?=.*[A-Za-z])(?=.*[0-9]).+$/, {
    message: 'newPassword must contain at least one letter and one number',
  })
  newPassword!: string;
}

export class VerifyEmailDto {
  @Transform(trimString)
  @IsString()
  @IsNotEmpty({ message: 'Verification token is required.' })
  @MaxLength(256)
  token!: string;
}

export class ResendVerificationDto {
  @Transform(trimString)
  @IsEmail({}, { message: 'email must be a valid email address.' })
  @MaxLength(254)
  email!: string;
}

export class DemoLoginDto {
  @Transform(trimString)
  @IsIn(['manufacturer', 'retailer'], {
    message: 'role must be manufacturer or retailer',
  })
  role!: 'manufacturer' | 'retailer';
}
