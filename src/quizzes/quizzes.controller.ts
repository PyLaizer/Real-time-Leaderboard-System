import { Body, Controller, Get, Param, Post, Query, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CreateQuizDto } from './dto/create-quiz.dto';
import { ListQuizzesQueryDto } from './dto/list-quizzes-query.dto';
import { PaginatedQuizzesResponseDto, QuizDetailDto } from './dto/quiz-response.dto';
import { QuizzesService } from './quizzes.service';

@ApiTags('Quizzes')
@Controller('quizzes')
export class QuizzesController {
  constructor(private readonly quizzesService: QuizzesService) {}

  @Get()
  @ApiOperation({ summary: 'List published coding quizzes with optional topic/difficulty filters' })
  @ApiOkResponse({
    description: 'Paginated list of published quizzes',
    type: PaginatedQuizzesResponseDto,
  })
  listQuizzes(@Query() query: ListQuizzesQueryDto): Promise<PaginatedQuizzesResponseDto> {
    return this.quizzesService.listQuizzes(query);
  }

  @Get(':slug')
  @ApiOperation({ summary: 'Get a published quiz with questions (correct answers excluded)' })
  @ApiOkResponse({
    description: 'Quiz details with ordered questions',
    type: QuizDetailDto,
  })
  @ApiNotFoundResponse({ description: 'Quiz not found' })
  getQuizBySlug(@Param('slug') slug: string): Promise<QuizDetailDto> {
    return this.quizzesService.getQuizBySlug(slug);
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a new quiz with questions (admin only)' })
  @ApiCreatedResponse({
    description: 'Quiz created',
    type: QuizDetailDto,
  })
  @ApiBadRequestResponse({ description: 'Validation error or invalid correctOptionIndex' })
  @ApiNotFoundResponse({ description: 'Referenced topic not found' })
  @ApiConflictResponse({ description: 'Quiz slug already exists' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid access token' })
  @ApiForbiddenResponse({ description: 'Admin role required' })
  createQuiz(@Body() dto: CreateQuizDto): Promise<QuizDetailDto> {
    return this.quizzesService.createQuiz(dto);
  }
}
