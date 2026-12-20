import { LeaderboardPeriod } from '../common/leaderboard-score.util';
import {
  LeaderboardEntryDto,
  LeaderboardScope,
} from '../leaderboards/dto/leaderboard-response.dto';

export interface ScoreUpdateEventInput {
  userId: string;
  topicSlug: string;
  quizSlug: string;
  score: number;
  scoreDelta: number;
  submittedAt: Date;
  previousGlobalRank: number | null;
  previousTopicRank: number | null;
}

export interface LeaderboardUpdateTrigger {
  userId: string;
  username: string;
  displayName: string;
  quizSlug: string;
  scoreDelta: number;
  newScore: number | null;
  previousRank: number | null;
  newRank: number | null;
}

export interface LeaderboardUpdatedPayload {
  scope: LeaderboardScope;
  topicSlug: string | null;
  period: LeaderboardPeriod;
  updatedAt: string;
  trigger: LeaderboardUpdateTrigger;
  totalPlayers: number;
  entries: LeaderboardEntryDto[];
}

export interface RankChangedPayload {
  scope: LeaderboardScope;
  topicSlug: string | null;
  period: LeaderboardPeriod;
  previousRank: number | null;
  newRank: number;
  score: number;
  scoreDelta: number;
  rankDelta: number | null;
  updatedAt: string;
}
