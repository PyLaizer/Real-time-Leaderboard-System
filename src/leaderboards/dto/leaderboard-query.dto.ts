import { ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Matches, Max, Min } from 'class-validator';
import { LEADERBOARD_PERIODS, LeaderboardPeriod } from '../../common/leaderboard-score.util';

export class LeaderboardQueryDto {
  @ApiPropertyOptional({
    description: 'Leaderboard time window',
    enum: LEADERBOARD_PERIODS,
    default: 'all_time',
  })
  @IsOptional()
  @IsIn(LEADERBOARD_PERIODS)
  period: LeaderboardPeriod = 'all_time';

  @ApiPropertyOptional({
    description: 'UTC reference date in YYYY-MM-DD format (defaults to current UTC date)',
    example: '2026-06-15',
  })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/, {
    message: 'date must be in YYYY-MM-DD format',
  })
  date?: string;

  @ApiPropertyOptional({
    description: 'Page number (1-indexed)',
    default: 1,
    minimum: 1,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page = 1;

  @ApiPropertyOptional({
    description: 'Entries per page',
    default: 20,
    minimum: 1,
    maximum: 100,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit = 20;
}
