import { ApiProperty } from '@nestjs/swagger';
import type { ServiceStatus } from '../health.service';

export class HealthServicesDto {
  @ApiProperty({ enum: ['up', 'down'], example: 'up' })
  database: ServiceStatus;

  @ApiProperty({ enum: ['up', 'down'], example: 'up' })
  redis: ServiceStatus;
}

export class HealthCheckResponseDto {
  @ApiProperty({ enum: ['ok', 'degraded'], example: 'ok' })
  status: 'ok' | 'degraded';

  @ApiProperty({ example: '2026-01-01T00:00:00.000Z' })
  timestamp: string;

  @ApiProperty({ example: 42.5 })
  uptime: number;

  @ApiProperty({ type: HealthServicesDto })
  services: HealthServicesDto;
}
