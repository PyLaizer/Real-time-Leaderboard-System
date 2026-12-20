import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsUUID,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export class QuizAnswerDto {
  @ApiProperty({
    description: 'UUID of the question being answered',
    example: '550e8400-e29b-41d4-a716-446655440002',
  })
  @IsUUID()
  questionId: string;

  @ApiProperty({
    description: 'Zero-based index of the selected option',
    example: 1,
    minimum: 0,
    maximum: 10,
  })
  @IsInt()
  @Min(0)
  @Max(10)
  selectedOptionIndex: number;
}

export class SubmitAttemptDto {
  @ApiProperty({
    description: 'List of answers for the quiz questions',
    type: [QuizAnswerDto],
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => QuizAnswerDto)
  answers: QuizAnswerDto[];

  @ApiProperty({
    description: 'Total completion time in milliseconds',
    example: 45000,
    minimum: 0,
    maximum: 86400000,
  })
  @IsInt()
  @Min(0)
  @Max(86_400_000)
  completionTimeMs: number;
}
