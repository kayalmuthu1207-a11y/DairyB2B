import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, MaxLength } from 'class-validator';
import { trimString } from '../common/dto.helpers.js';

export class RecordDeliveryEventDto {
  @Transform(trimString)
  @IsIn(['in_transit', 'delivered', 'exception'])
  status!: 'in_transit' | 'delivered' | 'exception';

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(500)
  note?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(500)
  proofOfDeliveryNote?: string;

  @IsOptional()
  @Transform(trimString)
  @IsString()
  @MaxLength(120)
  trackingReference?: string | null;
}
