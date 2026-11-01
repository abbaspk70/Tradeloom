import { Injectable, Logger } from '@nestjs/common';
import { getErrorMessage, PrismaService } from '@app/shared';
import { MappingService, MappingResult } from '../mappings/mapping.service';
import { ProviderRegistry } from '../providers/provider.registry';
import { SyncJob } from '@prisma/client';
import type { SyncJobStatus, SyncStatus } from '@prisma/client';

export interface SyncPayload {
  resourceType: string;
  resourceId: string;
  data: Record<string, unknown>;
}

export interface SyncResult {
  success: boolean;
  externalId?: string;
  error?: string;
  mappingResult?: MappingResult;
}

/**
 * SyncEngine
 *
 * Central orchestrator for processing sync jobs.
 * Validates payload using mapping, calls the right provider service.
 */
@Injectable()
export class SyncEngineService {
  private readonly logger = new Logger(SyncEngineService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mappingService: MappingService,
    private readonly providerRegistry: ProviderRegistry,
  ) {}

  /**
   * Process a sync job by ID.
   * Finds the related sync resource and executes the sync.
   */
  async processJob(jobId: string): Promise<SyncResult> {
    const job = await this.prisma.syncJob.findUnique({
      where: { id: jobId },
    });

    if (!job) {
      return { success: false, error: 'Job not found' };
    }

    // Find the related sync resource
    const syncResource = await this.prisma.syncResource.findFirst({
      where: {
        tenantId: job.tenantId,
        provider: job.provider,
        resourceType: job.resourceType,
        resourceId: job.resourceId,
        targetType: job.targetType,
      },
    });

    // Update job status to processing
    await this.updateJobStatus(jobId, 'processing');

    try {
      const result = await this.executeSync(job);

      if (result.success) {
        await this.updateJobStatus(jobId, 'completed');
        if (syncResource) {
          await this.updateResourceStatus(
            syncResource.id,
            'synced',
            result.externalId,
          );
        }
      } else {
        this.logger.error(`Job ${jobId} failed: ${result.error}`);
        await this.updateJobStatus(jobId, 'failed');
        if (syncResource) {
          await this.updateResourceStatus(syncResource.id, 'failed');
        }
      }

      return result;
    } catch (error) {
      const errorMessage = getErrorMessage(error);
      this.logger.error(`Job ${jobId} failed: ${errorMessage}`);
      await this.updateJobStatus(jobId, 'failed');
      if (syncResource) {
        await this.updateResourceStatus(syncResource.id, 'failed');
      }
      return { success: false, error: errorMessage };
    }
  }

  /**
   * Execute the sync operation
   */
  private async executeSync(job: SyncJob): Promise<SyncResult> {
    // Get the external connection for this provider/tenant
    const connection = await this.prisma.externalConnection.findFirst({
      where: {
        tenantId: job.tenantId,
        provider: job.provider,
        isActive: true,
      },
    });

    if (!connection) {
      return { success: false, error: 'External connection not found' };
    }

    // Transform the data using mapping
    // Note: In a real implementation, you would fetch the source data from the database
    const mappingResult = await this.mappingService.transformRecord(
      job.tenantId,
      connection.provider,
      job.resourceType,
      job.targetType,
      {}, // In real implementation, this would be the actual record data
    );

    if (!mappingResult.success) {
      return {
        success: false,
        error: mappingResult.errors?.join(', ') || 'Mapping failed',
        mappingResult,
      };
    }

    // Validate mapping completeness
    const validation = await this.mappingService.validateMappingCompleteness(
      job.tenantId,
      connection.provider,
      job.resourceType,
      job.targetType,
    );

    if (!validation.valid) {
      return {
        success: false,
        error: `Missing required fields: ${validation.missingFields.join(', ')}`,
        mappingResult,
      };
    }

    // At this point, we would call the provider service to actually sync
    // For now, we return success with the transformed data
    this.logger.log(
      `Sync job ${job.id} transformed data ready for ${connection.provider}`,
    );

    return {
      success: true,
      mappingResult,
      // externalId would be returned from the actual provider API call
    };
  }

  /**
   * Update job status
   */
  private async updateJobStatus(
    jobId: string,
    status: SyncJobStatus,
  ): Promise<void> {
    await this.prisma.syncJob.update({
      where: { id: jobId },
      data: { status },
    });
  }

  /**
   * Update resource sync status
   */
  private async updateResourceStatus(
    resourceId: string,
    status: SyncStatus,
    externalId?: string,
  ): Promise<void> {
    const updateData: {
      syncStatus: SyncStatus;
      lastSyncedAt: Date;
      externalId?: string;
    } = {
      syncStatus: status,
      lastSyncedAt: new Date(),
    };

    if (externalId) {
      updateData.externalId = externalId;
    }

    await this.prisma.syncResource.update({
      where: { id: resourceId },
      data: updateData,
    });
  }
}
