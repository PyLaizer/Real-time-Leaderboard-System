import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { LEADERBOARD_PERIODS, LeaderboardPeriod } from '../../common/leaderboard-score.util';

export type LeaderboardScope = 'global' | 'topic';

export class LeaderboardEntryDto {
  @ApiProperty({ example: 1 })
  rank: number;

  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  userId: string;

  @ApiProperty({ example: 'coder_42' })
  username: string;

  @ApiProperty({ example: 'Ada Lovelace' })
  displayName: string;

  @ApiProperty({ example: 345 })
  score: number;

  @ApiPropertyOptional({ example: true })
  isCurrentUser?: boolean;
}

export class LeaderboardPageResponseDto {
  @ApiProperty({ enum: ['global', 'topic'], example: 'global' })
  scope: LeaderboardScope;

  @ApiPropertyOptional({ nullable: true, example: null })
  topicSlug: string | null;

  @ApiProperty({ enum: LEADERBOARD_PERIODS, example: 'all_time' })
  period: LeaderboardPeriod;

  @ApiProperty({ example: 'leaderboard:global:all_time' })
  leaderboardKey: string;

  @ApiProperty({ example: 120 })
  totalPlayers: number;

  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 20 })
  limit: number;

  @ApiProperty({ type: [LeaderboardEntryDto] })
  entries: LeaderboardEntryDto[];
}

export class RankedUserSummaryDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  id: string;

  @ApiProperty({ example: 'coder_42' })
  username: string;

  @ApiProperty({ example: 'Ada Lovelace' })
  displayName: string;
}

export class UserRankResponseDto {
  @ApiProperty({ enum: ['global', 'topic'], example: 'global' })
  scope: LeaderboardScope;

  @ApiPropertyOptional({ nullable: true, example: null })
  topicSlug: string | null;

  @ApiProperty({ enum: LEADERBOARD_PERIODS, example: 'all_time' })
  period: LeaderboardPeriod;

  @ApiProperty({ example: 'leaderboard:global:all_time' })
  leaderboardKey: string;

  @ApiProperty({ type: RankedUserSummaryDto })
  user: RankedUserSummaryDto;

  @ApiProperty({ example: true })
  ranked: boolean;

  @ApiPropertyOptional({ nullable: true, example: 4 })
  rank: number | null;

  @ApiPropertyOptional({ nullable: true, example: 345 })
  score: number | null;

  @ApiPropertyOptional({ nullable: true, example: 97.5 })
  percentile: number | null;

  @ApiProperty({ example: 120 })
  totalPlayers: number;
}

export class MyRankResponseDto extends UserRankResponseDto {
  @ApiProperty({ type: [LeaderboardEntryDto] })
  nearby: LeaderboardEntryDto[];
}
