import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class ReportUserSummaryDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  id: string;

  @ApiProperty({ example: 'coder_42' })
  username: string;

  @ApiProperty({ example: 'Ada Lovelace' })
  displayName: string;
}

export class TopPlayerReportEntryDto {
  @ApiProperty({ example: 1 })
  rank: number;

  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  userId: string;

  @ApiProperty({ example: 'coder_42' })
  username: string;

  @ApiProperty({ example: 'Ada Lovelace' })
  displayName: string;

  @ApiProperty({ example: 680 })
  totalPointsGained: number;

  @ApiProperty({ example: 3 })
  attemptsCount: number;

  @ApiProperty({ example: 295.33 })
  averageScore: number;

  @ApiProperty({ example: 91.67 })
  averageAccuracy: number;

  @ApiProperty({ example: 350 })
  bestScore: number;

  @ApiProperty({ example: '2026-06-15T14:30:00.000Z' })
  lastSubmittedAt: Date;
}

export class TopPlayersReportResponseDto {
  @ApiProperty({ example: '2026-06-09' })
  from: string;

  @ApiProperty({ example: '2026-06-15' })
  to: string;

  @ApiPropertyOptional({ nullable: true, example: null })
  topicSlug: string | null;

  @ApiProperty({ example: 10 })
  limit: number;

  @ApiProperty({ type: [TopPlayerReportEntryDto] })
  entries: TopPlayerReportEntryDto[];
}

export class TopicTopPlayerDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  userId: string;

  @ApiProperty({ example: 'coder_42' })
  username: string;

  @ApiProperty({ example: 'Ada Lovelace' })
  displayName: string;

  @ApiProperty({ example: 540 })
  totalPointsGained: number;
}

export class TopicSummaryEntryDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440020' })
  topicId: string;

  @ApiProperty({ example: 'algorithms' })
  topicSlug: string;

  @ApiProperty({ example: 'Algorithms & Data Structures' })
  topicName: string;

  @ApiProperty({ example: 42 })
  attemptsCount: number;

  @ApiProperty({ example: 18 })
  uniquePlayersCount: number;

  @ApiProperty({ example: 6420 })
  totalPointsAwarded: number;

  @ApiProperty({ example: 274.5 })
  averageScore: number;

  @ApiPropertyOptional({ nullable: true, type: TopicTopPlayerDto })
  topPlayer: TopicTopPlayerDto | null;
}

export class TopicsSummaryReportResponseDto {
  @ApiProperty({ example: '2026-06-09' })
  from: string;

  @ApiProperty({ example: '2026-06-15' })
  to: string;

  @ApiProperty({ type: [TopicSummaryEntryDto] })
  topics: TopicSummaryEntryDto[];
}

export class PlayerTopicStatDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440020' })
  topicId: string;

  @ApiProperty({ example: 'algorithms' })
  topicSlug: string;

  @ApiProperty({ example: 'Algorithms & Data Structures' })
  topicName: string;

  @ApiProperty({ example: 540 })
  totalPointsEarned: number;

  @ApiProperty({ example: 3 })
  attemptsCount: number;

  @ApiProperty({ example: 290.5 })
  averageScore: number;

  @ApiProperty({ example: 345 })
  bestScore: number;

  @ApiProperty({ example: 88.89 })
  accuracyPercent: number;
}

export class PlayerStatsResponseDto {
  @ApiProperty({ type: ReportUserSummaryDto })
  user: ReportUserSummaryDto;

  @ApiProperty({ example: 1240 })
  totalPointsEarned: number;

  @ApiProperty({ example: 4 })
  quizzesCompleted: number;

  @ApiProperty({ example: 7 })
  totalAttempts: number;

  @ApiProperty({ example: 85.71 })
  overallAccuracyPercent: number;

  @ApiProperty({ example: 282.14 })
  averageScore: number;

  @ApiProperty({ example: 52340 })
  averageCompletionTimeMs: number;

  @ApiProperty({ example: 355 })
  personalBestScore: number;

  @ApiProperty({ type: [PlayerTopicStatDto] })
  topicBreakdown: PlayerTopicStatDto[];
}
