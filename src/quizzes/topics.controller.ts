import { Body, Controller, Get, Post, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiConflictResponse,
  ApiCreatedResponse,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
} from '@nestjs/swagger';
import { Role } from '@prisma/client';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CreateTopicDto } from './dto/create-topic.dto';
import { TopicResponseDto } from './dto/quiz-response.dto';
import { QuizzesService } from './quizzes.service';

@ApiTags('Topics')
@Controller('topics')
export class TopicsController {
  constructor(private readonly quizzesService: QuizzesService) {}

  @Get()
  @ApiOperation({ summary: 'List all coding quiz topics' })
  @ApiOkResponse({
    description: 'Topics ordered alphabetically with published quiz counts',
    type: [TopicResponseDto],
  })
  listTopics(): Promise<TopicResponseDto[]> {
    return this.quizzesService.listTopics();
  }

  @Post()
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles(Role.ADMIN)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a new quiz topic (admin only)' })
  @ApiCreatedResponse({
    description: 'Topic created',
    type: TopicResponseDto,
  })
  @ApiConflictResponse({ description: 'Topic slug already exists' })
  @ApiUnauthorizedResponse({ description: 'Missing or invalid access token' })
  @ApiForbiddenResponse({ description: 'Admin role required' })
  createTopic(@Body() dto: CreateTopicDto): Promise<TopicResponseDto> {
    return this.quizzesService.createTopic(dto);
  }
}
