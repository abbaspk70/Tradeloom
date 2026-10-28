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
  CreateFieldMappingDto,
  UpdateFieldMappingDto,
  ReorderFieldMappingsDto,
  SERVICES,
} from '@app/shared';

@Controller('integrations/mapping-sets/:mappingSetId/field-mappings')
@UseGuards(JwtAuthGuard, TenantGuard)
export class FieldMappingController {
  constructor(
    @Inject(SERVICES.INTEGRATION) private readonly integrationClient: ClientProxy,
  ) {}

  @Post()
  create(
    @TenantId() tenantId: string,
    @Param('mappingSetId') mappingSetId: string,
    @Body() data: Omit<CreateFieldMappingDto, 'mappingSetId'>,
  ) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.FIELD_MAPPING_CREATE, {
        tenantId,
        data: { ...data, mappingSetId },
      }),
    );
  }

  @Get()
  findAll(
    @TenantId() tenantId: string,
    @Param('mappingSetId') mappingSetId: string,
  ) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.FIELD_MAPPING_FIND_ALL, {
        tenantId,
        mappingSetId,
      }),
    );
  }

  @Get(':id')
  findOne(@TenantId() tenantId: string, @Param('id') id: string) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.FIELD_MAPPING_FIND_ONE, { tenantId, id }),
    );
  }

  @Put('reorder')
  reorder(
    @TenantId() tenantId: string,
    @Param('mappingSetId') mappingSetId: string,
    @Body() data: ReorderFieldMappingsDto,
  ) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.FIELD_MAPPING_REORDER, {
        tenantId,
        mappingSetId,
        data,
      }),
    );
  }

  @Put(':id')
  update(
    @TenantId() tenantId: string,
    @Param('id') id: string,
    @Body() data: UpdateFieldMappingDto,
  ) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.FIELD_MAPPING_UPDATE, { tenantId, id, data }),
    );
  }

  @Delete(':id')
  delete(@TenantId() tenantId: string, @Param('id') id: string) {
    return firstValueFrom(
      this.integrationClient.send(MESSAGE_PATTERNS.FIELD_MAPPING_DELETE, { tenantId, id }),
    );
  }
}

