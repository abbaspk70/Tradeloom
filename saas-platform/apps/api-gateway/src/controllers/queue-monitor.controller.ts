import {
  Controller,
  Get,
  Post,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
  Inject,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { firstValueFrom } from 'rxjs';
import { JwtAuthGuard, TenantGuard } from '../guards';
import { TenantId } from '../decorators/tenant.decorator';
import { MESSAGE_PATTERNS, SERVICES } from '@app/shared';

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
    @Query('type') type?: string,
    @Query('start') start?: string,
    @Query('end') end?: string,
  ) {
    const types = type ? type.split(',') : undefined;
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.QUEUE_GET_JOBS, {
        queueName,
        type: types,
        start: start ? parseInt(start, 10) : undefined,
        end: end ? parseInt(end, 10) : undefined,
      }),
    );
  }

  /**
   * Get a specific job by ID
   */
  @Get(':queueName/jobs/:jobId')
  getJob(
    @Param('queueName') queueName: string,
    @Param('jobId') jobId: string,
  ) {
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
    @Body() body: { status: 'completed' | 'failed'; olderThanMs?: number },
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
    @Query('start') start?: string,
    @Query('end') end?: string,
  ) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.QUEUE_GET_DEAD_LETTER_BY_TENANT, {
        tenantId,
        start: start ? parseInt(start, 10) : undefined,
        end: end ? parseInt(end, 10) : undefined,
      }),
    );
  }

  /**
   * Reprocess a job from dead-letter queue
   */
  @Post('dead-letter/jobs/:jobId/reprocess')
  reprocessDeadLetterJob(@Param('jobId') jobId: string) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.QUEUE_REPROCESS_DEAD_LETTER, {
        jobId,
      }),
    );
  }
}

