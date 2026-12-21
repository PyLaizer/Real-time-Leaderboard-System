import { Controller, Get, ServiceUnavailableException } from '@nestjs/common';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { HealthCheckResponseDto } from './dto/health-check-response.dto';
import { HealthCheckResult, HealthService } from './health.service';

@ApiTags('Health')
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(private readonly healthService: HealthService) {}

  @Get()
  @ApiOperation({ summary: 'Check application, PostgreSQL, and Redis health' })
  @ApiOkResponse({
    description: 'All services are healthy',
    type: HealthCheckResponseDto,
  })
  @ApiServiceUnavailableResponse({
    description: 'One or more dependencies are degraded',
    type: HealthCheckResponseDto,
  })
  async check(): Promise<HealthCheckResult> {
    const result = await this.healthService.check();

    if (result.status !== 'ok') {
      throw new ServiceUnavailableException(result);
    }

    return result;
  }
}
