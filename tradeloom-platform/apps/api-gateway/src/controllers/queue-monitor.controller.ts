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

import { JwtAuthGuard, TenantGuard } from '../guards';
import { TenantId } from '../decorators/tenant.decorator';
import { CurrentUser } from '../decorators/current-user.decorator';
import {
  MESSAGE_PATTERNS,
  QueueNameSchema,
  SERVICES,
  UserRole,
  sendMessage,
} from '@app/shared';
import { ADMIN_ROLES, Roles } from '../decorators/roles.decorator';
import { ZodBody, ZodParam, ZodQuery } from '../decorators/zod.decorator';
import {
  CleanQueueBodySchema,
  JobRangeQuerySchema,
  QueueJobsQuerySchema,
} from '@app/shared';
import type {
  AuthenticatedUser,
  CleanQueueBody,
  JobRangeQuery,
  QueueJobsQuery,
  QueueName,
} from '@app/shared';
import { RequiresFeature } from '../decorators/requires-feature.decorator';

// Integrations are admin-only (docs/design/team-members.md): one wrong mapping or sync
// changes the live store
@Roles(...ADMIN_ROLES)
@RequiresFeature('store_sync')
@Controller('integrations/queues')
@UseGuards(JwtAuthGuard, TenantGuard)
export class QueueMonitorController {
  constructor(
    @Inject(SERVICES.INTEGRATION)
    private readonly integrationClient: ClientProxy,
  ) {}

  /**
   * Job counts per queue: the caller's own jobs, or every tenant's for a super admin
   */
  @Get('stats')
  getAllStats(@CurrentUser() user: AuthenticatedUser) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.QUEUE_GET_ALL_STATS,
      {
        tenantId: user.tenantId,
        allTenants: user.role === UserRole.SUPER_ADMIN,
      },
    );
  }

  /**
   * Get jobs from a specific queue
   */
  @Get(':queueName/jobs')
  getJobs(
    @TenantId() tenantId: string,
    @ZodParam('queueName', QueueNameSchema) queueName: QueueName,
    @ZodQuery(QueueJobsQuerySchema) query: QueueJobsQuery,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.QUEUE_GET_JOBS,
      {
        tenantId,
        queueName,
        ...query,
      },
    );
  }

  /**
   * Get a specific job by ID
   */
  @Get(':queueName/jobs/:jobId')
  getJob(
    @TenantId() tenantId: string,
    @ZodParam('queueName', QueueNameSchema) queueName: QueueName,
    @Param('jobId') jobId: string,
  ) {
    return sendMessage(this.integrationClient, MESSAGE_PATTERNS.QUEUE_GET_JOB, {
      tenantId,
      queueName,
      jobId,
    });
  }

  /**
   * Retry a failed job
   */
  @Post(':queueName/jobs/:jobId/retry')
  retryJob(
    @TenantId() tenantId: string,
    @ZodParam('queueName', QueueNameSchema) queueName: QueueName,
    @Param('jobId') jobId: string,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.QUEUE_RETRY_JOB,
      {
        tenantId,
        queueName,
        jobId,
      },
    );
  }

  /**
   * Retry all failed jobs in a queue
   */
  @Post(':queueName/retry-all')
  retryAllFailed(
    @TenantId() tenantId: string,
    @ZodParam('queueName', QueueNameSchema) queueName: QueueName,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.QUEUE_RETRY_ALL_FAILED,
      {
        tenantId,
        queueName,
      },
    );
  }

  /**
   * Remove a job from a queue
   */
  @Delete(':queueName/jobs/:jobId')
  removeJob(
    @TenantId() tenantId: string,
    @ZodParam('queueName', QueueNameSchema) queueName: QueueName,
    @Param('jobId') jobId: string,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.QUEUE_REMOVE_JOB,
      {
        tenantId,
        queueName,
        jobId,
      },
    );
  }

  /**
   * Clean old jobs from a queue
   */
  @Post(':queueName/clean')
  @Roles(UserRole.SUPER_ADMIN) // affects every tenant's jobs
  cleanQueue(
    @ZodParam('queueName', QueueNameSchema) queueName: QueueName,
    @ZodBody(CleanQueueBodySchema) body: CleanQueueBody,
  ) {
    return sendMessage(this.integrationClient, MESSAGE_PATTERNS.QUEUE_CLEAN, {
      queueName,
      status: body.status,
      olderThanMs: body.olderThanMs,
    });
  }

  /**
   * Pause a queue
   */
  @Post(':queueName/pause')
  @Roles(UserRole.SUPER_ADMIN) // affects every tenant's jobs
  pauseQueue(@ZodParam('queueName', QueueNameSchema) queueName: QueueName) {
    return sendMessage(this.integrationClient, MESSAGE_PATTERNS.QUEUE_PAUSE, {
      queueName,
    });
  }

  /**
   * Resume a queue
   */
  @Post(':queueName/resume')
  @Roles(UserRole.SUPER_ADMIN) // affects every tenant's jobs
  resumeQueue(@ZodParam('queueName', QueueNameSchema) queueName: QueueName) {
    return sendMessage(this.integrationClient, MESSAGE_PATTERNS.QUEUE_RESUME, {
      queueName,
    });
  }

  /**
   * Get failed jobs from dead-letter queue for current tenant
   */
  @Get('dead-letter/my-jobs')
  getMyDeadLetterJobs(
    @TenantId() tenantId: string,
    @ZodQuery(JobRangeQuerySchema) query: JobRangeQuery,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.QUEUE_GET_DEAD_LETTER_BY_TENANT,
      {
        tenantId,
        ...query,
      },
    );
  }

  /**
   * Reprocess a job from dead-letter queue
   */
  @Post('dead-letter/jobs/:jobId/reprocess')
  reprocessDeadLetterJob(
    @TenantId() tenantId: string,
    @Param('jobId') jobId: string,
  ) {
    return sendMessage(
      this.integrationClient,
      MESSAGE_PATTERNS.QUEUE_REPROCESS_DEAD_LETTER,
      {
        tenantId,
        jobId,
      },
    );
  }
}
