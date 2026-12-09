import 'reflect-metadata';
import { Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { PgBoss } from 'pg-boss';
import { describe, expect, it } from 'vitest';
import { BOSS, BOSS_STOP_TIMEOUT_MS, JobsModule } from '../../src/platform/jobs/index.js';
import { databaseUrl } from '../helpers.js';

/*
 * Story 10.5-c: dừng êm của pg-boss có thời hạn khai rõ (`BOSS_STOP_TIMEOUT_MS`, 30 giây). Handler còn chạy quá hạn thì
 * pg-boss buộc dừng: `app.close()` vẫn trả về (tiến trình thoát 0), job dở không ở lại trạng thái `active`. Ca buộc dừng
 * chờ đủ thời hạn nên dài khoảng 30 giây.
 */

@Module({ imports: [JobsModule.forRoot({ connectionString: databaseUrl(), applicationName: 'tickee-test-jobs-stop' })] })
class StopTestModule {}

describe('dừng pg-boss', () => {
  it('không có handler đang chạy → dừng ngay, xa dưới thời hạn', async () => {
    const app = await NestFactory.createApplicationContext(StopTestModule, { logger: false });
    await app.init();
    const startedAt = Date.now();
    await app.close();
    expect(Date.now() - startedAt).toBeLessThan(5_000);
  });

  it(
    'handler treo quá thời hạn → buộc dừng sau BOSS_STOP_TIMEOUT_MS, close() vẫn xong; job dở không còn active',
    async () => {
      const app = await NestFactory.createApplicationContext(StopTestModule, { logger: false });
      await app.init();
      const boss = app.get<PgBoss>(BOSS);
      const queue = `platform.stop_check_${Date.now()}`;
      await boss.createQueue(queue, { retryLimit: 0 });
      let started!: () => void;
      const running = new Promise<void>((resolve) => (started = resolve));
      // Handler không bao giờ xong: giả lập một lần gọi ngoài bị treo lúc tắt.
      await boss.work(queue, { pollingIntervalSeconds: 0.5 }, async () => {
        started();
        await new Promise(() => {});
      });
      const jobId = await boss.send(queue, { n: 1 });
      await running;

      const startedAt = Date.now();
      await app.close();
      const elapsed = Date.now() - startedAt;
      // Chờ đủ thời hạn dừng êm (không cắt sớm việc đang chạy), rồi buộc dừng trong vài giây.
      expect(elapsed).toBeGreaterThanOrEqual(BOSS_STOP_TIMEOUT_MS - 500);
      expect(elapsed).toBeLessThan(BOSS_STOP_TIMEOUT_MS + 5_000);

      // Job dở được pg-boss đánh dấu lỗi lúc buộc dừng (không kẹt `active` tới khi hết hạn job).
      const check = await NestFactory.createApplicationContext(StopTestModule, { logger: false });
      try {
        await check.init();
        const reader = check.get<PgBoss>(BOSS);
        expect((await reader.getJobById(queue, jobId!))?.state).not.toBe('active');
        await reader.deleteQueue(queue);
      } finally {
        await check.close();
      }
    },
    BOSS_STOP_TIMEOUT_MS + 15_000,
  );
});
