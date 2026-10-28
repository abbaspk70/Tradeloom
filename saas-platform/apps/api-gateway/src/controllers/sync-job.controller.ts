import {
  Controller,
  Get,
  Post,
  Put,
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
import {
  MESSAGE_PATTERNS,
  CreateSyncJobDto,
  UpdateSyncJobDto,
  SERVICES,
} from '@app/shared';

@Controller('integrations/sync-jobs')
@UseGuards(JwtAuthGuard, TenantGuard)
export class SyncJobController {
  constructor(
    @Inject(SERVICES.INTEGRATION) private readonly integrationClient: ClientProxy,
  ) {}

  @Post()
  create(@TenantId() tenantId: string, @Body() dto: CreateSyncJobDto) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.SYNC_JOB_CREATE, { tenantId, dto }),
    );
  }

  @Get()
  findAll(
    @TenantId() tenantId: string,
    @Query('provider') provider?: string,
    @Query('status') status?: string,
  ) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.SYNC_JOB_FIND_ALL, { tenantId, provider, status }),
    );
  }

  @Get('pending')
  findPending(@TenantId() tenantId: string, @Query('provider') provider?: string) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.SYNC_JOB_FIND_PENDING, { tenantId, provider }),
    );
  }

  @Get(':id')
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.SYNC_JOB_FIND_ONE, { tenantId, id }),
    );
  }

  @Put(':id')
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() dto: UpdateSyncJobDto,
  ) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.SYNC_JOB_UPDATE, { tenantId, id, dto }),
    );
  }

  @Delete(':id')
  delete(@TenantId() tenantId: string, @Param('id') id: string) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.SYNC_JOB_DELETE, { tenantId, id }),
    );
  }
}

