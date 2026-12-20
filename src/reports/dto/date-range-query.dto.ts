import { ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, Matches } from 'class-validator';

export class DateRangeQueryDto {
  @ApiPropertyOptional({
    description: 'UTC start date inclusive in YYYY-MM-DD format (defaults to 6 days before `to`)',
    example: '2026-06-09',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'from must be in YYYY-MM-DD format',
  })
  from?: string;

  @ApiPropertyOptional({
    description: 'UTC end date inclusive in YYYY-MM-DD format (defaults to today UTC)',
    example: '2026-06-15',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'to must be in YYYY-MM-DD format',
  })
  to?: string;
}
