import { ApiProperty } from '@nestjs/swagger';
import { Difficulty } from '@prisma/client';

export class AttemptResultDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440010' })
  submissionId: string;

  @ApiProperty({ example: 'big-o-and-trees' })
  quizSlug: string;

  @ApiProperty({ example: 'algorithms' })
  topicSlug: string;

  @ApiProperty({ example: 345 })
  score: number;

  @ApiProperty({ example: 300 })
  baseScore: number;

  @ApiProperty({ example: 45 })
  speedBonus: number;

  @ApiProperty({ example: 0 })
  previousBestScore: number;

  @ApiProperty({ example: 345 })
  scoreDelta: number;

  @ApiProperty({ example: true })
  isNewPersonalBest: boolean;

  @ApiProperty({ example: 3 })
  correctCount: number;

  @ApiProperty({ example: 3 })
  totalQuestions: number;

  @ApiProperty({ example: 45000 })
  completionTimeMs: number;

  @ApiProperty({ example: '2026-06-15T14:30:00.000Z' })
  submittedAt: Date;
}

export class ScoreHistoryQuizDto {
  @ApiProperty({ example: 'big-o-and-trees' })
  slug: string;

  @ApiProperty({ example: 'Big-O Complexity & Binary Trees' })
  title: string;

  @ApiProperty({ enum: Difficulty, example: Difficulty.EASY })
  difficulty: Difficulty;
}

export class ScoreHistoryTopicDto {
  @ApiProperty({ example: 'algorithms' })
  slug: string;

  @ApiProperty({ example: 'Algorithms & Data Structures' })
  name: string;
}

export class ScoreHistoryItemDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440010' })
  id: string;

  @ApiProperty({ example: 345 })
  score: number;

  @ApiProperty({ example: 300 })
  baseScore: number;

  @ApiProperty({ example: 45 })
  speedBonus: number;

  @ApiProperty({ example: 345 })
  scoreDelta: number;

  @ApiProperty({ example: 3 })
  correctCount: number;

  @ApiProperty({ example: 3 })
  totalQuestions: number;

  @ApiProperty({ example: 45000 })
  completionTimeMs: number;

  @ApiProperty({ example: '2026-06-15T14:30:00.000Z' })
  submittedAt: Date;

  @ApiProperty({ type: ScoreHistoryQuizDto })
  quiz: ScoreHistoryQuizDto;

  @ApiProperty({ type: ScoreHistoryTopicDto })
  topic: ScoreHistoryTopicDto;
}

export class PaginatedScoreHistoryDto {
  @ApiProperty({ type: [ScoreHistoryItemDto] })
  items: ScoreHistoryItemDto[];

  @ApiProperty({ example: 12 })
  total: number;

  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 20 })
  limit: number;
}
