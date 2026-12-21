import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AuthenticatedUser } from '../auth/types/jwt-payload.type';
import { ScoreHistoryQueryDto } from './dto/score-history-query.dto';
import { AttemptResultDto, PaginatedScoreHistoryDto } from './dto/score-response.dto';
import { SubmitAttemptDto } from './dto/submit-attempt.dto';
import { ScoresService } from './scores.service';

@ApiTags('Scores')
@Controller()
export class ScoresController {
  constructor(private readonly scoresService: ScoresService) {}

  @Post('quizzes/:slug/attempts')
  @Throttle({ default: { ttl: 60_000, limit: 30 } })
  @HttpCode(HttpStatus.CREATED)
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Submit a coding quiz attempt for server-side grading and ranking' })
  @ApiCreatedResponse({
    description: 'Quiz attempt graded, persisted, and synced to leaderboards',
    type: AttemptResultDto,
  })
  @ApiBadRequestResponse({ description: 'Invalid answers, duplicate questionId, or bad payload' })
  @ApiNotFoundResponse({ description: 'Published quiz not found' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid access token' })
  submitAttempt(
    @CurrentUser() user: AuthenticatedUser,
    @Param('slug') slug: string,
    @Body() dto: SubmitAttemptDto,
  ): Promise<AttemptResultDto> {
    return this.scoresService.submitQuizAttempt(user.id, slug, dto);
  }

  @Get('scores/me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get paginated score submission history for the current user' })
  @ApiOkResponse({
    description: 'Paginated score submission history',
    type: PaginatedScoreHistoryDto,
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid access token' })
  getMyScoreHistory(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: ScoreHistoryQueryDto,
  ): Promise<PaginatedScoreHistoryDto> {
    return this.scoresService.getMyScoreHistory(user.id, query);
  }
}
