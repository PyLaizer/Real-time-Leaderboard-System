import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class CreateQuestionDto {
  @ApiProperty({
    description: 'Question prompt text',
    example: 'What is the time complexity of binary search on a sorted array?',
    minLength: 5,
    maxLength: 2000,
  })
  @Transform(({ value }: { value: unknown }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(5)
  @MaxLength(2000)
  prompt: string;

  @ApiPropertyOptional({
    description: 'Optional code snippet accompanying the question',
    example: 'const mid = Math.floor((lo + hi) / 2);',
    maxLength: 5000,
  })
  @IsOptional()
  @IsString()
  @MaxLength(5000)
  codeSnippet?: string;

  @ApiProperty({
    description: 'Answer choices (2 to 6 options)',
    example: ['O(1)', 'O(log N)', 'O(N)', 'O(N log N)'],
    type: [String],
  })
  @IsArray()
  @ArrayMinSize(2)
  @ArrayMaxSize(6)
  @IsString({ each: true })
  @IsNotEmpty({ each: true })
  @MaxLength(500, { each: true })
  options: string[];

  @ApiProperty({
    description: 'Zero-based index of the correct option in the options array',
    example: 1,
    minimum: 0,
  })
  @IsInt()
  @Min(0)
  correctOptionIndex: number;

  @ApiPropertyOptional({
    description: 'Base points awarded for answering this question correctly',
    example: 100,
    default: 100,
    minimum: 10,
    maximum: 1000,
  })
  @IsOptional()
  @IsInt()
  @Min(10)
  @Max(1000)
  points?: number = 100;
}
