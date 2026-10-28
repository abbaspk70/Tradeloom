import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  UseGuards,
  Inject,
} from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { firstValueFrom } from 'rxjs';
import { JwtAuthGuard, TenantGuard } from '../guards';
import { TenantId } from '../decorators/tenant.decorator';
import {
  MESSAGE_PATTERNS,
  CreateMappingSetDto,
  UpdateMappingSetDto,
  SERVICES,
} from '@app/shared';
import { ZodQuery } from '../decorators/zod.decorator';
import {
  MappingSetByProviderQuerySchema,
  ProviderQuerySchema,
} from '@app/shared';
import type { MappingSetByProviderQuery, ProviderQuery } from '@app/shared';

@Controller('integrations/mapping-sets')
@UseGuards(JwtAuthGuard, TenantGuard)
export class MappingSetController {
  constructor(
    @Inject(SERVICES.INTEGRATION)
    private readonly integrationClient: ClientProxy,
  ) {}

  @Post()
  create(@TenantId() tenantId: string, @Body() data: CreateMappingSetDto) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.MAPPING_SET_CREATE, {
        tenantId,
        data,
      }),
    );
  }

  @Get()
  findAll(
    @TenantId() tenantId: string,
    @ZodQuery(ProviderQuerySchema) query: ProviderQuery,
  ) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.MAPPING_SET_FIND_ALL, {
        tenantId,
        ...query,
      }),
    );
  }

  @Get(':id')
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.MAPPING_SET_FIND_ONE, {
        tenantId,
        id,
      }),
    );
  }

  @Get('by-provider/:provider')
  findByProvider(
    @TenantId() tenantId: string,
    @Param('provider') provider: string,
    @ZodQuery(MappingSetByProviderQuerySchema) query: MappingSetByProviderQuery,
  ) {
    return firstValueFrom(
      this.integrationClient.send(
        MESSAGE_PATTERNS.MAPPING_SET_FIND_BY_PROVIDER,
        {
          tenantId,
          provider,
          ...query,
        },
      ),
    );
  }

  @Put(':id')
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() data: UpdateMappingSetDto,
  ) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.MAPPING_SET_UPDATE, {
        tenantId,
        id,
        data,
      }),
    );
  }

  @Delete(':id')
  delete(@TenantId() tenantId: string, @Param('id') id: string) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.MAPPING_SET_DELETE, {
        tenantId,
        id,
      }),
    );
  }
}
