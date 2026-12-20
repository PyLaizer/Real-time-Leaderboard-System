import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { QuizzesController } from './quizzes.controller';
import { QuizzesService } from './quizzes.service';
import { TopicsController } from './topics.controller';

@Module({
  imports: [AuthModule],
  controllers: [TopicsController, QuizzesController],
  providers: [QuizzesService],
  exports: [QuizzesService],
})
export class QuizzesModule {}
