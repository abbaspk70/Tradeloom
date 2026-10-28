import {
  Controller,
  Get,
  Post,
  Delete,
  Param,
  UseGuards,
  Inject,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { firstValueFrom } from 'rxjs';
import { JwtAuthGuard, TenantGuard } from '../guards';
import { TenantId } from '../decorators/tenant.decorator';
import { MESSAGE_PATTERNS, SERVICES } from '@app/shared';
import { ZodBody, ZodQuery } from '../decorators/zod.decorator';
import {
  CleanQueueBodySchema,
  JobRangeQuerySchema,
  QueueJobsQuerySchema,
} from '@app/shared';
import type {
  CleanQueueBody,
  JobRangeQuery,
  QueueJobsQuery,
} from '@app/shared';

@Controller('integrations/queues')
@UseGuards(JwtAuthGuard, TenantGuard)
export class QueueMonitorController {
  constructor(
    @Inject(SERVICES.INTEGRATION)
    private readonly integrationClient: ClientProxy,
  ) {}

  /**
   * Get statistics for all queues
   */
  @Get('stats')
  getAllStats() {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.QUEUE_GET_ALL_STATS, {}),
    );
  }

  /**
   * Get jobs from a specific queue
   */
  @Get(':queueName/jobs')
  getJobs(
    @Param('queueName') queueName: string,
    @ZodQuery(QueueJobsQuerySchema) query: QueueJobsQuery,
  ) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.QUEUE_GET_JOBS, {
        queueName,
        ...query,
      }),
    );
  }

  /**
   * Get a specific job by ID
   */
  @Get(':queueName/jobs/:jobId')
  getJob(@Param('queueName') queueName: string, @Param('jobId') jobId: string) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.QUEUE_GET_JOB, {
        queueName,
        jobId,
      }),
    );
  }

  /**
   * Retry a failed job
   */
  @Post(':queueName/jobs/:jobId/retry')
  retryJob(
    @Param('queueName') queueName: string,
    @Param('jobId') jobId: string,
  ) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.QUEUE_RETRY_JOB, {
        queueName,
        jobId,
      }),
    );
  }

  /**
   * Retry all failed jobs in a queue
   */
  @Post(':queueName/retry-all')
  retryAllFailed(@Param('queueName') queueName: string) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.QUEUE_RETRY_ALL_FAILED, {
        queueName,
      }),
    );
  }

  /**
   * Remove a job from a queue
   */
  @Delete(':queueName/jobs/:jobId')
  removeJob(
    @Param('queueName') queueName: string,
    @Param('jobId') jobId: string,
  ) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.QUEUE_REMOVE_JOB, {
        queueName,
        jobId,
      }),
    );
  }

  /**
   * Clean old jobs from a queue
   */
  @Post(':queueName/clean')
  cleanQueue(
    @Param('queueName') queueName: string,
    @ZodBody(CleanQueueBodySchema) body: CleanQueueBody,
  ) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.QUEUE_CLEAN, {
        queueName,
        status: body.status,
        olderThanMs: body.olderThanMs,
      }),
    );
  }

  /**
   * Pause a queue
   */
  @Post(':queueName/pause')
  pauseQueue(@Param('queueName') queueName: string) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.QUEUE_PAUSE, { queueName }),
    );
  }

  /**
   * Resume a queue
   */
  @Post(':queueName/resume')
  resumeQueue(@Param('queueName') queueName: string) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.QUEUE_RESUME, { queueName }),
    );
  }

  /**
   * Get failed jobs from dead-letter queue for current tenant
   */
  @Get('dead-letter/my-jobs')
  getMyDeadLetterJobs(
    @TenantId() tenantId: string,
    @ZodQuery(JobRangeQuerySchema) query: JobRangeQuery,
  ) {
    return firstValueFrom(
      this.integrationClient.send(
        MESSAGE_PATTERNS.QUEUE_GET_DEAD_LETTER_BY_TENANT,
        {
          tenantId,
          ...query,
        },
      ),
    );
  }

  /**
   * Reprocess a job from dead-letter queue
   */
  @Post('dead-letter/jobs/:jobId/reprocess')
  reprocessDeadLetterJob(@Param('jobId') jobId: string) {
    return firstValueFrom(
      this.integrationClient.send(
        MESSAGE_PATTERNS.QUEUE_REPROCESS_DEAD_LETTER,
        {
          jobId,
        },
      ),
    );
  }
}
