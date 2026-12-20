import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { LeaderboardGateway } from './leaderboard.gateway';
import { RealtimeService } from './realtime.service';

@Module({
  imports: [AuthModule],
  providers: [RealtimeService, LeaderboardGateway],
  exports: [RealtimeService],
})
export class RealtimeModule {}
