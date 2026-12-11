import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { JobQueue } from '@tickee/contracts';
import type { PgBoss } from 'pg-boss';
import { describe, expect, it, vi } from 'vitest';
import { BOSS, deleteRetiredQueues, RETIRED_QUEUES } from '../../src/platform/jobs/index.js';
import { WorkerModule } from '../../src/worker.module.js';
import { workerConfig } from '../helpers.js';

/*
 * Story 10.5-c: queue đã gỡ khỏi mã (`RETIRED_QUEUES`) bị vai `worker` xóa lúc khởi động. Danh sách cố định, gọi lại
 * không sao, lỗi xóa chỉ ghi log và không chặn khởi động.
 */

describe('RETIRED_QUEUES', () => {
  it('có queue đã gỡ (lời mời vào BTC, lời mời vào Sự kiện, job một lần của Google Sheets), queue gốc đứng trước dead-letter', () => {
    expect(RETIRED_QUEUES).toEqual([
      'organizer.send-admin-invitation',
      'organizer.send-admin-invitation.dead-letter',
      'event-access.send-invitation',
      'event-access.send-invitation.dead-letter',
      'integration.revoke-non-owner-sheet-grants',
    ]);
    for (const name of RETIRED_QUEUES.filter((queue) => queue.endsWith('.dead-letter'))) {
      const origin = name.slice(0, -'.dead-letter'.length);
      expect(RETIRED_QUEUES.indexOf(origin), name).toBeGreaterThanOrEqual(0);
      expect(RETIRED_QUEUES.indexOf(origin), name).toBeLessThan(RETIRED_QUEUES.indexOf(name));
    }
  });

  it('không trùng tên queue nào đang dùng', () => {
    const live = new Set<string>(Object.values(JobQueue));
    expect(RETIRED_QUEUES.filter((name) => live.has(name))).toEqual([]);
  });
});

describe('deleteRetiredQueues (boss giả)', () => {
  it('xóa từng queue theo thứ tự; một queue lỗi → ghi log tên queue rồi làm tiếp, không ném', async () => {
    const calls: string[] = [];
    const failure = new Error('mất kết nối');
    const boss = {
      deleteQueue: vi.fn(async (name: string) => {
        calls.push(name);
        if (name === 'a.goc') throw failure;
      }),
    };
    const logger = { warn: vi.fn() };
    await expect(deleteRetiredQueues(boss, logger, ['a.goc', 'a.goc.dead-letter', 'b.goc'])).resolves.toBeUndefined();
    expect(calls).toEqual(['a.goc', 'a.goc.dead-letter', 'b.goc']);
    expect(logger.warn).toHaveBeenCalledTimes(1);
    expect(logger.warn.mock.calls[0]![0]).toEqual({ err: failure, queue: 'a.goc' });
  });
});

describe('vai worker lúc khởi động (pg-boss thật)', () => {
  it('queue đã gỡ còn trong pg-boss (kèm job và dead-letter) bị xóa; queue đang dùng giữ nguyên; khởi động lại khi không còn gì để xóa vẫn chạy', async () => {
    const [origin, deadLetter] = RETIRED_QUEUES as [string, string];
    // Dựng trạng thái của môi trường đã chạy bản cũ: queue gốc trỏ dead-letter, mỗi queue còn một job.
    const first = await NestFactory.createApplicationContext(WorkerModule.forRoot(workerConfig()), { logger: false });
    try {
      await first.init();
      const boss = first.get<PgBoss>(BOSS);
      await boss.createQueue(deadLetter);
      await boss.createQueue(origin, { deadLetter });
      await boss.send(origin, { invitationId: 'cu' }, { startAfter: 3600 });
      await boss.send(deadLetter, { invitationId: 'cu' }, { startAfter: 3600 });
      expect((await boss.getQueue(origin))?.name).toBe(origin);
      expect((await boss.getQueue(deadLetter))?.name).toBe(deadLetter);
    } finally {
      await first.close();
    }

    const second = await NestFactory.createApplicationContext(WorkerModule.forRoot(workerConfig()), { logger: false });
    try {
      await second.init();
      const boss = second.get<PgBoss>(BOSS);
      expect(await boss.getQueue(origin)).toBeNull();
      expect(await boss.getQueue(deadLetter)).toBeNull();
      // Queue đang dùng không bị đụng.
      expect((await boss.getQueue(JobQueue.EVENT_REVALIDATE_PUBLIC_PAGE))?.name).toBe(JobQueue.EVENT_REVALIDATE_PUBLIC_PAGE);
    } finally {
      await second.close();
    }

    // Không còn queue nào để xóa: khởi động bình thường.
    const third = await NestFactory.createApplicationContext(WorkerModule.forRoot(workerConfig()), { logger: false });
    try {
      await third.init();
      expect(await third.get<PgBoss>(BOSS).getQueue(origin)).toBeNull();
    } finally {
      await third.close();
    }
  });
});
