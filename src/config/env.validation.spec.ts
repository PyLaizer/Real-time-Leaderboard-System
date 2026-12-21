import 'reflect-metadata';
import { NodeEnv, validateEnv } from './env.validation';

describe('validateEnv', () => {
  const baseEnv = {
    DATABASE_URL: 'postgresql://user:pass@localhost:5432/db',
    JWT_ACCESS_SECRET: 'a-very-strong-secret-that-is-at-least-32-chars',
  };

  it('converts numeric string environment variables (from process.env) into integers', () => {
    const result = validateEnv({
      ...baseEnv,
      NODE_ENV: 'test',
      PORT: '3001',
      REDIS_PORT: '6379',
      JWT_REFRESH_EXPIRES_DAYS: '14',
    });

    expect(result.NODE_ENV).toBe(NodeEnv.Test);
    expect(result.PORT).toBe(3001);
    expect(result.REDIS_PORT).toBe(6379);
    expect(result.JWT_REFRESH_EXPIRES_DAYS).toBe(14);
  });

  it('applies defaults when optional variables are omitted', () => {
    const result = validateEnv(baseEnv);

    expect(result.NODE_ENV).toBe(NodeEnv.Development);
    expect(result.PORT).toBe(3000);
    expect(result.REDIS_HOST).toBe('localhost');
    expect(result.REDIS_PORT).toBe(6379);
    expect(result.JWT_ACCESS_EXPIRES_IN).toBe('15m');
    expect(result.JWT_REFRESH_EXPIRES_DAYS).toBe(7);
  });

  it('throws descriptive error for invalid numeric or missing required variables', () => {
    expect(() =>
      validateEnv({
        ...baseEnv,
        PORT: 'not-a-port',
        JWT_ACCESS_EXPIRES_IN: '15mins',
      }),
    ).toThrow(/Environment validation failed/);
  });
});
