import { ApiPropertyOptional } from '@nestjs/swagger';
import { Transform, Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, IsString, Matches, Max, MaxLength, Min } from 'class-validator';
import { LEADERBOARD_PERIODS, LeaderboardPeriod } from '../../common/leaderboard-score.util';

export class MyRankQueryDto {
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
    description: 'Optional topic slug to scope the rank query (omit for global)',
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
    description: 'Number of neighboring ranks above and below the current user',
    default: 5,
    minimum: 1,
    maximum: 25,
  })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(25)
  radius = 5;
}
