import { Transform } from 'class-transformer';
import { IsIn, IsOptional, IsString, Matches, MaxLength, ValidateIf } from 'class-validator';
import { LEADERBOARD_PERIODS, LeaderboardPeriod } from '../../common/leaderboard-score.util';

export class SubscribeLeaderboardDto {
  @IsIn(['global', 'topic'])
  scope: 'global' | 'topic';

  @IsOptional()
  @IsIn(LEADERBOARD_PERIODS)
  period: LeaderboardPeriod = 'all_time';

  @ValidateIf((dto: SubscribeLeaderboardDto) => dto.scope === 'topic')
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim().toLowerCase() : value,
  )
  @IsString()
  @MaxLength(64)
  @Matches(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, {
    message: 'topicSlug must be lowercase kebab-case when scope is topic',
  })
  topicSlug?: string;
}
