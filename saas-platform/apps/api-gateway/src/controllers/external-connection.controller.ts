import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Param,
  UseGuards,
  Inject,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { firstValueFrom } from 'rxjs';
import { JwtAuthGuard, TenantGuard } from '../guards';
import { TenantId } from '../decorators/tenant.decorator';
import {
  CreateExternalConnectionSchema,
  MESSAGE_PATTERNS,
  ProviderSchema,
  SERVICES,
  UpdateExternalConnectionSchema,
} from '@app/shared';
import type {
  CreateExternalConnectionDto,
  Provider,
  UpdateExternalConnectionDto,
} from '@app/shared';
import { ZodBody, ZodParam } from '../decorators/zod.decorator';

@Controller('integrations/connections')
@UseGuards(JwtAuthGuard, TenantGuard)
export class ExternalConnectionController {
  constructor(
    @Inject(SERVICES.INTEGRATION)
    private readonly integrationClient: ClientProxy,
  ) {}

  @Post()
  create(
    @TenantId() tenantId: string,
    @ZodBody(CreateExternalConnectionSchema) dto: CreateExternalConnectionDto,
  ) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.EXTERNAL_CONNECTION_CREATE, {
        tenantId,
        dto,
      }),
    );
  }

  @Get()
  findAll(@TenantId() tenantId: string) {
    return firstValueFrom(
      this.integrationClient.send(
        MESSAGE_PATTERNS.EXTERNAL_CONNECTION_FIND_ALL,
        { tenantId },
      ),
    );
  }

  @Get(':id')
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return firstValueFrom(
      this.integrationClient.send(
        MESSAGE_PATTERNS.EXTERNAL_CONNECTION_FIND_ONE,
        { tenantId, id },
      ),
    );
  }

  @Get('provider/:provider')
  findByProvider(
    @TenantId() tenantId: string,
    @ZodParam('provider', ProviderSchema) provider: Provider,
  ) {
    return firstValueFrom(
      this.integrationClient.send(
        MESSAGE_PATTERNS.EXTERNAL_CONNECTION_FIND_BY_PROVIDER,
        { tenantId, provider },
      ),
    );
  }

  @Put(':id')
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @ZodBody(UpdateExternalConnectionSchema) dto: UpdateExternalConnectionDto,
  ) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.EXTERNAL_CONNECTION_UPDATE, {
        tenantId,
        id,
        dto,
      }),
    );
  }

  @Delete(':id')
  delete(@TenantId() tenantId: string, @Param('id') id: string) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.EXTERNAL_CONNECTION_DELETE, {
        tenantId,
        id,
      }),
    );
  }
}
