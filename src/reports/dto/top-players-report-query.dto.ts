import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';
import { DateRangeQueryDto } from './date-range-query.dto';

export type TopPlayersReportFormat = 'json' | 'csv';

export class TopPlayersReportQueryDto extends DateRangeQueryDto {
  @ApiPropertyOptional({
    description: 'Optional topic slug to scope the report',
    example: 'algorithms',
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsString()
  @MaxLength(64)
  topic?: string;

  @ApiPropertyOptional({
    description: 'Maximum number of top players to include',
    default: 10,
    minimum: 1,
    maximum: 100,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 10;

  @ApiPropertyOptional({
    description: 'Response format',
    enum: ['json', 'csv'],
    default: 'json',
  })
  @IsOptional()
  @IsIn(['json', 'csv'])
  format: TopPlayersReportFormat = 'json';
}
