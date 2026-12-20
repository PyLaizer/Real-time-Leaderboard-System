import { Difficulty, PrismaClient, Role } from '@prisma/client';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();

interface SeedQuestion {
  prompt: string;
  codeSnippet: string;
  options: string[];
  correctOptionIndex: number;
  points: number;
}

interface SeedQuiz {
  topicSlug: string;
  slug: string;
  title: string;
  description: string;
  difficulty: Difficulty;
  timeLimitSeconds: number;
  questions: SeedQuestion[];
}

const TOPICS = [
  {
    slug: 'algorithms',
    name: 'Algorithms & Data Structures',
    description: 'Time complexity, graph traversal, dynamic programming, and core data structures.',
  },
  {
    slug: 'typescript',
    name: 'TypeScript',
    description: 'Type narrowing, generics, utility types, and compiler behavior.',
  },
  {
    slug: 'system-design',
    name: 'System Design',
    description: 'Caching, partitioning, consistency models, and distributed architecture.',
  },
  {
    slug: 'sql',
    name: 'SQL & Databases',
    description: 'Indexing, query planning, window functions, and transaction isolation.',
  },
];

const QUIZZES: SeedQuiz[] = [
  {
    topicSlug: 'algorithms',
    slug: 'big-o-and-trees',
    title: 'Big-O Complexity & Binary Trees',
    description: 'Test your intuition on algorithmic complexity and tree operations.',
    difficulty: Difficulty.EASY,
    timeLimitSeconds: 180,
    questions: [
      {
        prompt: 'What is the time complexity of searching for a key in a balanced Binary Search Tree with N nodes?',
        codeSnippet: `function search(node: TreeNode | null, target: number): boolean {
  if (!node) return false;
  if (node.val === target) return true;
  return target < node.val ? search(node.left, target) : search(node.right, target);
}`,
        options: ['O(1)', 'O(log N)', 'O(N)', 'O(N log N)'],
        correctOptionIndex: 1,
        points: 100,
      },
      {
        prompt: 'Which traversal visits nodes of a Binary Search Tree in ascending sorted order?',
        codeSnippet: `// Tree:   4
//        / \\
//       2   6
//      / \\
//     1   3`,
        options: ['Pre-order', 'In-order', 'Post-order', 'Level-order (BFS)'],
        correctOptionIndex: 1,
        points: 100,
      },
      {
        prompt: 'What is the worst-case time complexity of inserting an element into a dynamic array (amortized O(1)) when a resize occurs?',
        codeSnippet: `const arr: number[] = [];
for (let i = 0; i < n; i++) {
  arr.push(i); // occasional reallocation
}`,
        options: ['O(1)', 'O(log N)', 'O(N)', 'O(N^2)'],
        correctOptionIndex: 2,
        points: 100,
      },
    ],
  },
  {
    topicSlug: 'algorithms',
    slug: 'graphs-and-dp-sprint',
    title: 'Graphs & Dynamic Programming Sprint',
    description: 'Shortest paths, topological ordering, and memoization patterns.',
    difficulty: Difficulty.HARD,
    timeLimitSeconds: 240,
    questions: [
      {
        prompt: 'Why does Dijkstra’s algorithm fail when edges can have negative weights?',
        codeSnippet: `// Priority queue extracts node u with smallest tentative dist[u]
// and marks u as finalized.`,
        options: [
          'Priority queues cannot store negative numbers',
          'A finalized node may later be reached with a shorter path via a negative edge',
          'It always enters an infinite loop on DAGs',
          'It requires an adjacency matrix instead of an adjacency list',
        ],
        correctOptionIndex: 1,
        points: 100,
      },
      {
        prompt: 'What is the time complexity of Kahn’s algorithm for topological sorting a DAG with V vertices and E edges?',
        codeSnippet: `// Track in-degree of each vertex, push 0-in-degree vertices to a queue
// and decrement neighbors' in-degrees as vertices are popped.`,
        options: ['O(V)', 'O(E log V)', 'O(V + E)', 'O(V * E)'],
        correctOptionIndex: 2,
        points: 100,
      },
      {
        prompt: 'In the 0/1 Knapsack problem with N items and capacity W, what is the space complexity after optimizing the 2D DP table to a 1D array?',
        codeSnippet: `for (const item of items) {
  for (let w = W; w >= item.weight; w--) {
    dp[w] = Math.max(dp[w], dp[w - item.weight] + item.value);
  }
}`,
        options: ['O(1)', 'O(N)', 'O(W)', 'O(N * W)'],
        correctOptionIndex: 2,
        points: 100,
      },
    ],
  },
  {
    topicSlug: 'typescript',
    slug: 'typescript-type-gymnastics',
    title: 'TypeScript Type Narrowing & Generics',
    description: 'Sharpen your mastery of strict TypeScript types and utility patterns.',
    difficulty: Difficulty.MEDIUM,
    timeLimitSeconds: 180,
    questions: [
      {
        prompt: 'What is the inferred return type of `identity` when called as `identity("hello")`?',
        codeSnippet: `function identity<const T>(value: T): T {
  return value;
}
const result = identity('hello');`,
        options: ['string', '"hello"', 'unknown', 'readonly string[]'],
        correctOptionIndex: 1,
        points: 100,
      },
      {
        prompt: 'Which utility type removes `null` and `undefined` from a union type `T`?',
        codeSnippet: `type Raw = string | number | null | undefined;
type Clean = /* ??? */<Raw>; // string | number`,
        options: ['Required<T>', 'NonNullable<T>', 'Exclude<T, never>', 'Omit<T, null>'],
        correctOptionIndex: 1,
        points: 100,
      },
      {
        prompt: 'Why is `unknown` preferred over `any` for untrusted external payloads?',
        codeSnippet: `function parsePayload(input: unknown): string {
  if (typeof input === 'string') return input.trim();
  throw new Error('Expected string');
}`,
        options: [
          'unknown is faster at runtime',
          'unknown forces type narrowing before performing operations on the value',
          'unknown automatically validates JSON schemas',
          'unknown disables strictNullChecks',
        ],
        correctOptionIndex: 1,
        points: 100,
      },
    ],
  },
  {
    topicSlug: 'system-design',
    slug: 'caching-and-leaderboards',
    title: 'Caching & Real-Time Leaderboards',
    description: 'Redis data structures, eviction policies, and high-throughput design.',
    difficulty: Difficulty.MEDIUM,
    timeLimitSeconds: 200,
    questions: [
      {
        prompt: 'Which Redis data structure provides O(log N) score updates and O(log N + M) top-K range queries?',
        codeSnippet: `ZADD leaderboard:global:all_time 420.99 user_123
ZREVRANGE leaderboard:global:all_time 0 9 WITHSCORES`,
        options: ['Hash', 'List', 'Sorted Set (ZSET)', 'HyperLogLog'],
        correctOptionIndex: 2,
        points: 100,
      },
      {
        prompt: 'Why are multi-step Redis read-modify-write operations often wrapped in a Lua script?',
        codeSnippet: `EVAL "local s = redis.call('ZSCORE', KEYS[1], ARGV[1]) ..." 1 key member`,
        options: [
          'Lua scripts run atomically on the Redis server without interleaving commands',
          'Lua scripts automatically replicate to PostgreSQL',
          'Lua scripts bypass Redis memory limits',
          'Lua scripts compress keys by 90%',
        ],
        correctOptionIndex: 0,
        points: 100,
      },
      {
        prompt: 'What is a "cache stampede" (thundering herd) problem?',
        codeSnippet: `// Popular key expires -> 10,000 concurrent requests miss cache
// and hit the primary database simultaneously.`,
        options: [
          'When Redis runs out of file descriptors',
          'When many concurrent requests miss an expired hot key and overload the origin DB',
          'When a CDN caches private user headers',
          'When database indexes exceed RAM',
        ],
        correctOptionIndex: 1,
        points: 100,
      },
    ],
  },
  {
    topicSlug: 'sql',
    slug: 'postgresql-indexes-and-windows',
    title: 'PostgreSQL Indexes & Window Functions',
    description: 'Composite B-tree indexes, ranking queries, and isolation levels.',
    difficulty: Difficulty.MEDIUM,
    timeLimitSeconds: 200,
    questions: [
      {
        prompt: 'Given a composite B-tree index on `(user_id, submitted_at)`, which query benefits most from the leftmost prefix rule?',
        codeSnippet: `CREATE INDEX idx_submissions_user_time
ON score_submissions (user_id, submitted_at DESC);`,
        options: [
          'WHERE submitted_at > NOW() - INTERVAL \'1 day\'',
          'WHERE user_id = $1 ORDER BY submitted_at DESC LIMIT 20',
          'WHERE score > 500',
          'WHERE quiz_id = $1',
        ],
        correctOptionIndex: 1,
        points: 100,
      },
      {
        prompt: 'What is the difference between `RANK()` and `DENSE_RANK()` when two rows tie for 1st place?',
        codeSnippet: `SELECT username, score,
  RANK() OVER (ORDER BY score DESC) AS rnk,
  DENSE_RANK() OVER (ORDER BY score DESC) AS drnk
FROM scores;`,
        options: [
          'RANK() assigns 1, 1, 3 while DENSE_RANK() assigns 1, 1, 2',
          'RANK() assigns 1, 2, 3 while DENSE_RANK() assigns 1, 1, 2',
          'DENSE_RANK() ignores NULL values while RANK() does not',
          'There is no difference in PostgreSQL',
        ],
        correctOptionIndex: 0,
        points: 100,
      },
      {
        prompt: 'What is PostgreSQL’s default transaction isolation level?',
        codeSnippet: `SHOW default_transaction_isolation;`,
        options: ['Read Uncommitted', 'Read Committed', 'Repeatable Read', 'Serializable'],
        correctOptionIndex: 1,
        points: 100,
      },
    ],
  },
];

async function seed(): Promise<void> {
  console.log('Seeding topics...');
  const topicIdBySlug = new Map<string, string>();

  for (const topic of TOPICS) {
    const record = await prisma.topic.upsert({
      where: { slug: topic.slug },
      update: {
        name: topic.name,
        description: topic.description,
      },
      create: topic,
    });
    topicIdBySlug.set(record.slug, record.id);
  }

  console.log('Seeding quizzes and questions...');
  for (const quizData of QUIZZES) {
    const topicId = topicIdBySlug.get(quizData.topicSlug);
    if (!topicId) {
      throw new Error(`Missing seeded topic for slug: ${quizData.topicSlug}`);
    }

    const quiz = await prisma.quiz.upsert({
      where: { slug: quizData.slug },
      update: {
        topicId,
        title: quizData.title,
        description: quizData.description,
        difficulty: quizData.difficulty,
        timeLimitSeconds: quizData.timeLimitSeconds,
        isPublished: true,
      },
      create: {
        topicId,
        slug: quizData.slug,
        title: quizData.title,
        description: quizData.description,
        difficulty: quizData.difficulty,
        timeLimitSeconds: quizData.timeLimitSeconds,
        isPublished: true,
      },
    });

    for (const [orderIndex, q] of quizData.questions.entries()) {
      await prisma.question.upsert({
        where: {
          quizId_orderIndex: {
            quizId: quiz.id,
            orderIndex,
          },
        },
        update: {
          prompt: q.prompt,
          codeSnippet: q.codeSnippet,
          options: q.options,
          correctOptionIndex: q.correctOptionIndex,
          points: q.points,
        },
        create: {
          quizId: quiz.id,
          prompt: q.prompt,
          codeSnippet: q.codeSnippet,
          options: q.options,
          correctOptionIndex: q.correctOptionIndex,
          points: q.points,
          orderIndex,
        },
      });
    }
  }

  if (process.env.NODE_ENV !== 'production') {
    const adminPassword = process.env.SEED_ADMIN_PASSWORD ?? 'Admin1234!';
    const passwordHash = await argon2.hash(adminPassword, { type: argon2.argon2id });

    await prisma.user.upsert({
      where: { email: 'admin@leaderboard.dev' },
      update: {
        role: Role.ADMIN,
      },
      create: {
        username: 'admin',
        email: 'admin@leaderboard.dev',
        displayName: 'Leaderboard Admin',
        passwordHash,
        role: Role.ADMIN,
      },
    });
    console.log('Seeded development admin user: admin@leaderboard.dev (username: admin)');
  }

  console.log(`Seed complete: ${TOPICS.length} topics, ${QUIZZES.length} quizzes.`);
}

seed()
  .catch((error: unknown) => {
    console.error('Seed failed:', error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
