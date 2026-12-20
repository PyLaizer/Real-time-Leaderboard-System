import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { Difficulty, Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { QuizzesService } from './quizzes.service';

describe('QuizzesService', () => {
  let service: QuizzesService;

  const topicFindManyMock = jest.fn();
  const topicFindUniqueMock = jest.fn();
  const topicCreateMock = jest.fn();
  const quizFindManyMock = jest.fn();
  const quizCountMock = jest.fn();
  const quizFindFirstMock = jest.fn();
  const quizCreateMock = jest.fn();

  const mockTopic = {
    id: '550e8400-e29b-41d4-a716-446655440000',
    slug: 'algorithms',
    name: 'Algorithms & Data Structures',
    description: 'Core algorithms',
  };

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        QuizzesService,
        {
          provide: PrismaService,
          useValue: {
            topic: {
              findMany: topicFindManyMock,
              findUnique: topicFindUniqueMock,
              create: topicCreateMock,
            },
            quiz: {
              findMany: quizFindManyMock,
              count: quizCountMock,
              findFirst: quizFindFirstMock,
              create: quizCreateMock,
            },
          },
        },
      ],
    }).compile();

    service = module.get<QuizzesService>(QuizzesService);
  });

  describe('listTopics', () => {
    it('returns topics ordered alphabetically with published quiz counts', async () => {
      topicFindManyMock.mockResolvedValueOnce([
        {
          ...mockTopic,
          _count: { quizzes: 2 },
        },
      ]);

      const result = await service.listTopics();

      expect(result).toEqual([
        {
          id: mockTopic.id,
          slug: mockTopic.slug,
          name: mockTopic.name,
          description: mockTopic.description,
          quizCount: 2,
        },
      ]);
    });
  });

  describe('createTopic', () => {
    it('creates a topic and returns it with quizCount 0', async () => {
      topicCreateMock.mockResolvedValueOnce(mockTopic);

      const result = await service.createTopic({
        slug: 'Algorithms',
        name: 'Algorithms & Data Structures',
        description: 'Core algorithms',
      });

      expect(topicCreateMock).toHaveBeenCalledWith(
        expect.objectContaining({
          data: {
            slug: 'algorithms',
            name: 'Algorithms & Data Structures',
            description: 'Core algorithms',
          },
        }),
      );
      expect(result).toEqual({ ...mockTopic, quizCount: 0 });
    });

    it('throws ConflictException when topic slug already exists (P2002)', async () => {
      topicCreateMock.mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: '6.5.0',
        }),
      );

      await expect(
        service.createTopic({
          slug: 'algorithms',
          name: 'Algorithms',
        }),
      ).rejects.toThrow(new ConflictException('Topic slug already exists'));
    });
  });

  describe('listQuizzes', () => {
    it('returns paginated published quizzes with topic and difficulty filters', async () => {
      const createdAt = new Date('2026-01-01T00:00:00.000Z');
      quizFindManyMock.mockResolvedValueOnce([
        {
          id: 'quiz-1',
          slug: 'big-o-and-trees',
          title: 'Big-O & Trees',
          description: 'Tree basics',
          difficulty: Difficulty.EASY,
          timeLimitSeconds: 180,
          createdAt,
          topic: { id: mockTopic.id, slug: mockTopic.slug, name: mockTopic.name },
          _count: { questions: 3 },
        },
      ]);
      quizCountMock.mockResolvedValueOnce(1);

      const result = await service.listQuizzes({
        topic: 'algorithms',
        difficulty: Difficulty.EASY,
        page: 1,
        limit: 10,
      });

      expect(quizFindManyMock).toHaveBeenCalledWith(
        expect.objectContaining({
          where: {
            isPublished: true,
            difficulty: Difficulty.EASY,
            topic: { slug: 'algorithms' },
          },
          skip: 0,
          take: 10,
        }),
      );
      expect(result).toEqual({
        items: [
          {
            id: 'quiz-1',
            slug: 'big-o-and-trees',
            title: 'Big-O & Trees',
            description: 'Tree basics',
            difficulty: Difficulty.EASY,
            timeLimitSeconds: 180,
            questionCount: 3,
            topic: { id: mockTopic.id, slug: mockTopic.slug, name: mockTopic.name },
            createdAt,
          },
        ],
        total: 1,
        page: 1,
        limit: 10,
      });
    });
  });

  describe('getQuizBySlug', () => {
    it('returns published quiz with questions and explicitly excludes correctOptionIndex', async () => {
      const createdAt = new Date('2026-01-01T00:00:00.000Z');
      quizFindFirstMock.mockResolvedValueOnce({
        id: 'quiz-1',
        slug: 'big-o-and-trees',
        title: 'Big-O & Trees',
        description: null,
        difficulty: Difficulty.EASY,
        timeLimitSeconds: 180,
        createdAt,
        topic: { id: mockTopic.id, slug: mockTopic.slug, name: mockTopic.name },
        questions: [
          {
            id: 'q-1',
            prompt: 'What is binary search complexity?',
            codeSnippet: null,
            options: ['O(1)', 'O(log N)'],
            points: 100,
            orderIndex: 0,
          },
        ],
      });

      const result = await service.getQuizBySlug('big-o-and-trees');

      const firstCallArgs = quizFindFirstMock.mock.calls[0] as
        [{ select: { questions: { select: Record<string, boolean> } } }] | undefined;
      expect(firstCallArgs?.[0].select.questions.select).not.toHaveProperty('correctOptionIndex');
      expect(result.questions[0]).not.toHaveProperty('correctOptionIndex');
      expect(result.questionCount).toBe(1);
    });

    it('throws NotFoundException when quiz is missing or unpublished', async () => {
      quizFindFirstMock.mockResolvedValueOnce(null);

      await expect(service.getQuizBySlug('missing-quiz')).rejects.toThrow(NotFoundException);
    });
  });

  describe('createQuiz', () => {
    const validCreateDto = {
      topicSlug: 'algorithms',
      slug: 'new-quiz',
      title: 'New Quiz',
      description: 'Desc',
      difficulty: Difficulty.MEDIUM,
      timeLimitSeconds: 180,
      isPublished: true,
      questions: [
        {
          prompt: 'Which data structure uses LIFO?',
          options: ['Queue', 'Stack'],
          correctOptionIndex: 1,
          points: 100,
        },
      ],
    };

    it('creates a quiz with nested ordered questions', async () => {
      const createdAt = new Date('2026-01-01T00:00:00.000Z');
      topicFindUniqueMock.mockResolvedValueOnce({ id: mockTopic.id });
      quizCreateMock.mockResolvedValueOnce({
        id: 'quiz-new',
        slug: 'new-quiz',
        title: 'New Quiz',
        description: 'Desc',
        difficulty: Difficulty.MEDIUM,
        timeLimitSeconds: 180,
        createdAt,
        topic: { id: mockTopic.id, slug: mockTopic.slug, name: mockTopic.name },
        questions: [
          {
            id: 'q-1',
            prompt: 'Which data structure uses LIFO?',
            codeSnippet: null,
            options: ['Queue', 'Stack'],
            points: 100,
            orderIndex: 0,
          },
        ],
      });

      const result = await service.createQuiz(validCreateDto);

      expect(quizCreateMock).toHaveBeenCalledTimes(1);
      expect(result.slug).toBe('new-quiz');
      expect(result.questionCount).toBe(1);
    });

    it('throws NotFoundException when topicSlug does not exist', async () => {
      topicFindUniqueMock.mockResolvedValueOnce(null);

      await expect(service.createQuiz(validCreateDto)).rejects.toThrow(NotFoundException);
      expect(quizCreateMock).not.toHaveBeenCalled();
    });

    it('throws BadRequestException when correctOptionIndex is out of bounds', async () => {
      topicFindUniqueMock.mockResolvedValueOnce({ id: mockTopic.id });

      await expect(
        service.createQuiz({
          ...validCreateDto,
          questions: [
            {
              prompt: 'Out of bounds question?',
              options: ['A', 'B'],
              correctOptionIndex: 2,
              points: 100,
            },
          ],
        }),
      ).rejects.toThrow(BadRequestException);
      expect(quizCreateMock).not.toHaveBeenCalled();
    });

    it('throws ConflictException when quiz slug already exists (P2002)', async () => {
      topicFindUniqueMock.mockResolvedValueOnce({ id: mockTopic.id });
      quizCreateMock.mockRejectedValueOnce(
        new Prisma.PrismaClientKnownRequestError('Unique constraint failed', {
          code: 'P2002',
          clientVersion: '6.5.0',
        }),
      );

      await expect(service.createQuiz(validCreateDto)).rejects.toThrow(
        new ConflictException('Quiz slug already exists'),
      );
    });
  });
});
