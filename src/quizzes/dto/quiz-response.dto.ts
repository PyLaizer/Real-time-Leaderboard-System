import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Difficulty } from '@prisma/client';

export class TopicSummaryDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  id: string;

  @ApiProperty({ example: 'algorithms' })
  slug: string;

  @ApiProperty({ example: 'Algorithms & Data Structures' })
  name: string;
}

export class TopicResponseDto extends TopicSummaryDto {
  @ApiPropertyOptional({ example: 'Time complexity, graph traversal, and dynamic programming.' })
  description: string | null;

  @ApiProperty({ example: 2, description: 'Number of published quizzes in this topic' })
  quizCount: number;
}

export class QuizSummaryDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440001' })
  id: string;

  @ApiProperty({ example: 'big-o-and-trees' })
  slug: string;

  @ApiProperty({ example: 'Big-O Complexity & Binary Trees' })
  title: string;

  @ApiPropertyOptional({ example: 'Test your intuition on algorithmic complexity.' })
  description: string | null;

  @ApiProperty({ enum: Difficulty, example: Difficulty.EASY })
  difficulty: Difficulty;

  @ApiProperty({ example: 180 })
  timeLimitSeconds: number;

  @ApiProperty({ example: 3 })
  questionCount: number;

  @ApiProperty({ type: TopicSummaryDto })
  topic: TopicSummaryDto;

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z' })
  createdAt: Date;
}

export class PublicQuestionDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440002' })
  id: string;

  @ApiProperty({ example: 'What is the time complexity of searching a balanced BST?' })
  prompt: string;

  @ApiPropertyOptional({ example: 'function search(node, target) { ... }' })
  codeSnippet: string | null;

  @ApiProperty({ example: ['O(1)', 'O(log N)', 'O(N)', 'O(N log N)'], type: [String] })
  options: string[];

  @ApiProperty({ example: 100 })
  points: number;

  @ApiProperty({ example: 0 })
  orderIndex: number;
}

export class QuizDetailDto extends QuizSummaryDto {
  @ApiProperty({ type: [PublicQuestionDto] })
  questions: PublicQuestionDto[];
}

export class PaginatedQuizzesResponseDto {
  @ApiProperty({ type: [QuizSummaryDto] })
  items: QuizSummaryDto[];

  @ApiProperty({ example: 5 })
  total: number;

  @ApiProperty({ example: 1 })
  page: number;

  @ApiProperty({ example: 20 })
  limit: number;
}
