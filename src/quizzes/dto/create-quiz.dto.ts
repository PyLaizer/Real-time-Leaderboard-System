import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Difficulty } from '@prisma/client';
import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateNested,
} from 'class-validator';
import { CreateQuestionDto } from './create-question.dto';

export class CreateQuizDto {
  @ApiProperty({
    description: 'Slug of the existing topic this quiz belongs to',
    example: 'algorithms',
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsString()
  @MinLength(2)
  @MaxLength(64)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: 'topicSlug must be lowercase kebab-case',
  })
  topicSlug: string;

  @ApiProperty({
    description: 'Unique kebab-case quiz slug',
    example: 'big-o-and-trees',
    minLength: 3,
    maxLength: 96,
  })
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsString()
  @MinLength(3)
  @MaxLength(96)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: 'slug must be lowercase kebab-case',
  })
  slug: string;

  @ApiProperty({
    description: 'Quiz title',
    example: 'Big-O Complexity & Binary Trees',
    minLength: 3,
    maxLength: 120,
  })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(3)
  @MaxLength(120)
  title: string;

  @ApiPropertyOptional({
    description: 'Optional quiz description',
    example: 'Test your intuition on algorithmic complexity and tree operations.',
    maxLength: 1000,
  })
  @IsOptional()
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MaxLength(1000)
  description?: string;

  @ApiProperty({
    description: 'Difficulty level',
    enum: Difficulty,
    example: Difficulty.MEDIUM,
  })
  @IsEnum(Difficulty)
  difficulty: Difficulty;

  @ApiProperty({
    description: 'Time limit in seconds (used for speed bonus calculation)',
    example: 180,
    minimum: 30,
    maximum: 3600,
  })
  @IsInt()
  @Min(30)
  @Max(3600)
  timeLimitSeconds: number;

  @ApiPropertyOptional({
    description: 'Whether the quiz is published and visible to users',
    default: true,
  })
  @IsOptional()
  @IsBoolean()
  isPublished?: boolean = true;

  @ApiProperty({
    description: 'Ordered list of questions in the quiz',
    type: [CreateQuestionDto],
  })
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => CreateQuestionDto)
  questions: CreateQuestionDto[];
}
