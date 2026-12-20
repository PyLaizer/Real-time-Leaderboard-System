import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateQuizDto } from './dto/create-quiz.dto';
import { CreateTopicDto } from './dto/create-topic.dto';
import { ListQuizzesQueryDto } from './dto/list-quizzes-query.dto';
import {
  PaginatedQuizzesResponseDto,
  QuizDetailDto,
  TopicResponseDto,
} from './dto/quiz-response.dto';

const PUBLIC_QUESTION_SELECT = {
  id: true,
  prompt: true,
  codeSnippet: true,
  options: true,
  points: true,
  orderIndex: true,
} as const;

const TOPIC_SUMMARY_SELECT = {
  id: true,
  slug: true,
  name: true,
} as const;

@Injectable()
export class QuizzesService {
  constructor(private readonly prisma: PrismaService) {}

  async listTopics(): Promise<TopicResponseDto[]> {
    const topics = await this.prisma.topic.findMany({
      orderBy: { name: 'asc' },
      select: {
        id: true,
        slug: true,
        name: true,
        description: true,
        _count: {
          select: {
            quizzes: {
              where: { isPublished: true },
            },
          },
        },
      },
    });

    return topics.map((topic) => ({
      id: topic.id,
      slug: topic.slug,
      name: topic.name,
      description: topic.description,
      quizCount: topic._count.quizzes,
    }));
  }

  async createTopic(dto: CreateTopicDto): Promise<TopicResponseDto> {
    try {
      const topic = await this.prisma.topic.create({
        data: {
          slug: dto.slug.trim().toLowerCase(),
          name: dto.name.trim(),
          description: dto.description?.trim() || null,
        },
        select: {
          id: true,
          slug: true,
          name: true,
          description: true,
        },
      });

      return {
        ...topic,
        quizCount: 0,
      };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Topic slug already exists');
      }
      throw error;
    }
  }

  async listQuizzes(query: ListQuizzesQueryDto): Promise<PaginatedQuizzesResponseDto> {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const skip = (page - 1) * limit;

    const where: Prisma.QuizWhereInput = {
      isPublished: true,
      ...(query.difficulty ? { difficulty: query.difficulty } : {}),
      ...(query.topic ? { topic: { slug: query.topic.trim().toLowerCase() } } : {}),
    };

    const [quizzes, total] = await Promise.all([
      this.prisma.quiz.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        select: {
          id: true,
          slug: true,
          title: true,
          description: true,
          difficulty: true,
          timeLimitSeconds: true,
          createdAt: true,
          topic: {
            select: TOPIC_SUMMARY_SELECT,
          },
          _count: {
            select: {
              questions: true,
            },
          },
        },
      }),
      this.prisma.quiz.count({ where }),
    ]);

    return {
      items: quizzes.map((quiz) => ({
        id: quiz.id,
        slug: quiz.slug,
        title: quiz.title,
        description: quiz.description,
        difficulty: quiz.difficulty,
        timeLimitSeconds: quiz.timeLimitSeconds,
        questionCount: quiz._count.questions,
        topic: quiz.topic,
        createdAt: quiz.createdAt,
      })),
      total,
      page,
      limit,
    };
  }

  async getQuizBySlug(slug: string): Promise<QuizDetailDto> {
    const normalizedSlug = slug.trim().toLowerCase();

    const quiz = await this.prisma.quiz.findFirst({
      where: {
        slug: normalizedSlug,
        isPublished: true,
      },
      select: {
        id: true,
        slug: true,
        title: true,
        description: true,
        difficulty: true,
        timeLimitSeconds: true,
        createdAt: true,
        topic: {
          select: TOPIC_SUMMARY_SELECT,
        },
        questions: {
          orderBy: { orderIndex: 'asc' },
          select: PUBLIC_QUESTION_SELECT,
        },
      },
    });

    if (!quiz) {
      throw new NotFoundException(`Quiz '${normalizedSlug}' not found`);
    }

    return {
      id: quiz.id,
      slug: quiz.slug,
      title: quiz.title,
      description: quiz.description,
      difficulty: quiz.difficulty,
      timeLimitSeconds: quiz.timeLimitSeconds,
      questionCount: quiz.questions.length,
      topic: quiz.topic,
      createdAt: quiz.createdAt,
      questions: quiz.questions,
    };
  }

  async createQuiz(dto: CreateQuizDto): Promise<QuizDetailDto> {
    const topicSlug = dto.topicSlug.trim().toLowerCase();
    const quizSlug = dto.slug.trim().toLowerCase();

    const topic = await this.prisma.topic.findUnique({
      where: { slug: topicSlug },
      select: { id: true },
    });

    if (!topic) {
      throw new NotFoundException(`Topic '${topicSlug}' not found`);
    }

    for (const [index, question] of dto.questions.entries()) {
      if (question.correctOptionIndex >= question.options.length) {
        throw new BadRequestException(
          `Question at index ${index} has correctOptionIndex (${question.correctOptionIndex}) out of bounds for ${question.options.length} options`,
        );
      }
    }

    try {
      const quiz = await this.prisma.quiz.create({
        data: {
          topicId: topic.id,
          slug: quizSlug,
          title: dto.title.trim(),
          description: dto.description?.trim() || null,
          difficulty: dto.difficulty,
          timeLimitSeconds: dto.timeLimitSeconds,
          isPublished: dto.isPublished ?? true,
          questions: {
            create: dto.questions.map((question, orderIndex) => ({
              prompt: question.prompt.trim(),
              codeSnippet: question.codeSnippet ?? null,
              options: question.options,
              correctOptionIndex: question.correctOptionIndex,
              points: question.points ?? 100,
              orderIndex,
            })),
          },
        },
        select: {
          id: true,
          slug: true,
          title: true,
          description: true,
          difficulty: true,
          timeLimitSeconds: true,
          createdAt: true,
          topic: {
            select: TOPIC_SUMMARY_SELECT,
          },
          questions: {
            orderBy: { orderIndex: 'asc' },
            select: PUBLIC_QUESTION_SELECT,
          },
        },
      });

      return {
        id: quiz.id,
        slug: quiz.slug,
        title: quiz.title,
        description: quiz.description,
        difficulty: quiz.difficulty,
        timeLimitSeconds: quiz.timeLimitSeconds,
        questionCount: quiz.questions.length,
        topic: quiz.topic,
        createdAt: quiz.createdAt,
        questions: quiz.questions,
      };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new ConflictException('Quiz slug already exists');
      }
      throw error;
    }
  }
}
