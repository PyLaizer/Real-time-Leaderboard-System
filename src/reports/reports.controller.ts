import { Controller, Get, Param, Query, Res, UseGuards } from '@nestjs/common';
import {
  ApiBadRequestResponse,
  ApiBearerAuth,
  ApiNotFoundResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import type { Response } from 'express';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AuthenticatedUser } from '../auth/types/jwt-payload.type';
import { formatTopPlayersCsv } from './csv.util';
import { DateRangeQueryDto } from './dto/date-range-query.dto';
import {
  PlayerStatsResponseDto,
  TopicsSummaryReportResponseDto,
  TopPlayersReportResponseDto,
} from './dto/report-response.dto';
import { TopPlayersReportQueryDto } from './dto/top-players-report-query.dto';
import { ReportsService } from './reports.service';

@ApiTags('Reports')
@Controller('reports')
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get('top-players')
  @ApiOperation({
    summary: 'Get top players report for a date range (JSON or CSV download)',
  })
  @ApiOkResponse({
    description: 'Top players report (JSON by default, or text/csv when format=csv)',
    type: TopPlayersReportResponseDto,
  })
  @ApiBadRequestResponse({ description: 'Invalid date range or query parameters' })
  @ApiNotFoundResponse({ description: 'Topic not found' })
  async getTopPlayersReport(
    @Query() query: TopPlayersReportQueryDto,
    @Res({ passthrough: true }) res: Response,
  ): Promise<TopPlayersReportResponseDto | string> {
    const report = await this.reportsService.getTopPlayersReport(query);

    if (query.format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="top-players-${report.from}-to-${report.to}.csv"`,
      );
      return formatTopPlayersCsv(report);
    }

    return report;
  }

  @Get('topics/summary')
  @ApiOperation({ summary: 'Get per-topic participation and top player summary for a date range' })
  @ApiOkResponse({
    description: 'Per-topic summary report',
    type: TopicsSummaryReportResponseDto,
  })
  @ApiBadRequestResponse({ description: 'Invalid date range' })
  getTopicsSummaryReport(
    @Query() query: DateRangeQueryDto,
  ): Promise<TopicsSummaryReportResponseDto> {
    return this.reportsService.getTopicsSummaryReport(query);
  }

  @Get('me/stats')
  @UseGuards(JwtAuthGuard)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Get lifetime statistics and topic breakdown for the current user' })
  @ApiOkResponse({
    description: 'Authenticated player lifetime statistics',
    type: PlayerStatsResponseDto,
  })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid access token' })
  getMyStats(@CurrentUser() user: AuthenticatedUser): Promise<PlayerStatsResponseDto> {
    return this.reportsService.getMyStats({
      id: user.id,
      username: user.username,
      displayName: user.displayName,
    });
  }

  @Get('users/:username/stats')
  @ApiOperation({ summary: 'Get lifetime statistics and topic breakdown for a user by username' })
  @ApiOkResponse({
    description: 'Player lifetime statistics',
    type: PlayerStatsResponseDto,
  })
  @ApiNotFoundResponse({ description: 'User not found' })
  getUserStatsByUsername(@Param('username') username: string): Promise<PlayerStatsResponseDto> {
    return this.reportsService.getUserStatsByUsername(username);
  }
}
