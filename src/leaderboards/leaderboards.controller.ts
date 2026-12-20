import { Controller, Get, Param, Query, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AuthenticatedUser } from '../auth/types/jwt-payload.type';
import { LeaderboardQueryDto } from './dto/leaderboard-query.dto';
import {
  LeaderboardPageResponseDto,
  MyRankResponseDto,
  UserRankResponseDto,
} from './dto/leaderboard-response.dto';
import { MyRankQueryDto } from './dto/my-rank-query.dto';
import { UserRankQueryDto } from './dto/user-rank-query.dto';
import { LeaderboardsService } from './leaderboards.service';

@ApiTags('Leaderboards')
@Controller('leaderboards')
export class LeaderboardsController {
  constructor(private readonly leaderboardsService: LeaderboardsService) {}

  @Get('global')
  @ApiOperation({ summary: 'Get paginated global leaderboard rankings' })
  @ApiOkResponse({
    description: 'Paginated global leaderboard',
    type: LeaderboardPageResponseDto,
  })
  @ApiBadRequestResponse({ description: 'Invalid query parameters or calendar date' })
  @ApiServiceUnavailableResponse({ description: 'Leaderboard service is temporarily unavailable' })
  getGlobalLeaderboard(@Query() query: LeaderboardQueryDto): Promise<LeaderboardPageResponseDto> {
    return this.leaderboardsService.getGlobalLeaderboard(query);
  }

  @Get('topics/:slug')
  @ApiOperation({ summary: 'Get paginated topic-scoped leaderboard rankings' })
  @ApiOkResponse({
    description: 'Paginated topic leaderboard',
    type: LeaderboardPageResponseDto,
  })
  @ApiBadRequestResponse({ description: 'Invalid query parameters or calendar date' })
  @ApiNotFoundResponse({ description: 'Topic not found' })
  @ApiServiceUnavailableResponse({ description: 'Leaderboard service is temporarily unavailable' })
  getTopicLeaderboard(
    @Param('slug') slug: string,
    @Query() query: LeaderboardQueryDto,
  ): Promise<LeaderboardPageResponseDto> {
    return this.leaderboardsService.getTopicLeaderboard(slug, query);
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get the authenticated user rank, percentile, and nearby competitors' })
  @ApiOkResponse({
    description: 'Authenticated user standing and nearby players',
    type: MyRankResponseDto,
  })
  @ApiBadRequestResponse({ description: 'Invalid query parameters or calendar date' })
  @ApiNotFoundResponse({ description: 'Topic not found' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid access token' })
  @ApiServiceUnavailableResponse({ description: 'Leaderboard service is temporarily unavailable' })
  getMyRank(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: MyRankQueryDto,
  ): Promise<MyRankResponseDto> {
    return this.leaderboardsService.getMyRank(
      {
        id: user.id,
        username: user.username,
        displayName: user.displayName,
      },
      query,
    );
  }

  @Get('users/:username')
  @ApiOperation({ summary: 'Get a specific user rank and percentile by username' })
  @ApiOkResponse({
    description: 'User standing on the requested leaderboard',
    type: UserRankResponseDto,
  })
  @ApiBadRequestResponse({ description: 'Invalid query parameters or calendar date' })
  @ApiNotFoundResponse({ description: 'User or topic not found' })
  @ApiServiceUnavailableResponse({ description: 'Leaderboard service is temporarily unavailable' })
  getUserRankByUsername(
    @Param('username') username: string,
    @Query() query: UserRankQueryDto,
  ): Promise<UserRankResponseDto> {
    return this.leaderboardsService.getUserRankByUsername(username, query);
  }
}
