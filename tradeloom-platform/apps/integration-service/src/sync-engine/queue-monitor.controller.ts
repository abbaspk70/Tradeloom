import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import type { JobType } from 'bullmq';
import { MESSAGE_PATTERNS } from '@app/shared';
import { QueueMonitorService } from './queue-monitor.service';
import type { MessagePayload } from '@app/shared';

@Controller()
export class QueueMonitorController {
  constructor(private readonly queueMonitorService: QueueMonitorService) {}

  @MessagePattern(MESSAGE_PATTERNS.QUEUE_GET_ALL_STATS)
  async getAllQueueStats(
    @Payload()
    data: MessagePayload<typeof MESSAGE_PATTERNS.QUEUE_GET_ALL_STATS>,
  ) {
    return this.queueMonitorService.getAllQueueStats(
      data.tenantId,
      data.allTenants,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.QUEUE_GET_JOBS)
  async getJobs(
    @Payload()
    payload: MessagePayload<typeof MESSAGE_PATTERNS.QUEUE_GET_JOBS>,
  ) {
    const types = payload.type || ['failed', 'waiting', 'active'];
    return this.queueMonitorService.getJobs(
      payload.tenantId,
      payload.queueName,
      types as JobType | JobType[],
      payload.start,
      payload.end,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.QUEUE_GET_JOB)
  async getJob(
    @Payload() payload: MessagePayload<typeof MESSAGE_PATTERNS.QUEUE_GET_JOB>,
  ) {
    return this.queueMonitorService.getJob(
      payload.tenantId,
      payload.queueName,
      payload.jobId,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.QUEUE_RETRY_JOB)
  async retryJob(
    @Payload() payload: MessagePayload<typeof MESSAGE_PATTERNS.QUEUE_RETRY_JOB>,
  ) {
    return this.queueMonitorService.retryJob(
      payload.tenantId,
      payload.queueName,
      payload.jobId,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.QUEUE_RETRY_ALL_FAILED)
  async retryAllFailed(
    @Payload()
    payload: MessagePayload<typeof MESSAGE_PATTERNS.QUEUE_RETRY_ALL_FAILED>,
  ) {
    return this.queueMonitorService.retryAllFailed(
      payload.tenantId,
      payload.queueName,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.QUEUE_REMOVE_JOB)
  async removeJob(
    @Payload()
    payload: MessagePayload<typeof MESSAGE_PATTERNS.QUEUE_REMOVE_JOB>,
  ) {
    await this.queueMonitorService.removeJob(
      payload.tenantId,
      payload.queueName,
      payload.jobId,
    );
    return { success: true };
  }

  @MessagePattern(MESSAGE_PATTERNS.QUEUE_CLEAN)
  async cleanQueue(
    @Payload()
    payload: MessagePayload<typeof MESSAGE_PATTERNS.QUEUE_CLEAN>,
  ) {
    return this.queueMonitorService.cleanQueue(
      payload.queueName,
      payload.status,
      payload.olderThanMs,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.QUEUE_PAUSE)
  async pauseQueue(
    @Payload() payload: MessagePayload<typeof MESSAGE_PATTERNS.QUEUE_PAUSE>,
  ) {
    await this.queueMonitorService.pauseQueue(payload.queueName);
    return { success: true };
  }

  @MessagePattern(MESSAGE_PATTERNS.QUEUE_RESUME)
  async resumeQueue(
    @Payload() payload: MessagePayload<typeof MESSAGE_PATTERNS.QUEUE_RESUME>,
  ) {
    await this.queueMonitorService.resumeQueue(payload.queueName);
    return { success: true };
  }

  @MessagePattern(MESSAGE_PATTERNS.QUEUE_GET_DEAD_LETTER_BY_TENANT)
  async getDeadLetterJobsByTenant(
    @Payload()
    payload: MessagePayload<
      typeof MESSAGE_PATTERNS.QUEUE_GET_DEAD_LETTER_BY_TENANT
    >,
  ) {
    return this.queueMonitorService.getDeadLetterJobsByTenant(
      payload.tenantId,
      payload.start,
      payload.end,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.QUEUE_REPROCESS_DEAD_LETTER)
  async reprocessDeadLetterJob(
    @Payload()
    payload: MessagePayload<
      typeof MESSAGE_PATTERNS.QUEUE_REPROCESS_DEAD_LETTER
    >,
  ) {
    return this.queueMonitorService.reprocessDeadLetterJob(
      payload.tenantId,
      payload.jobId,
    );
  }
}
