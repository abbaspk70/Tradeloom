import { Controller } from '@nestjs/common';
import { MessagePattern, Payload } from '@nestjs/microservices';
import { ExternalConnectionService } from './external-connection.service';
import { MESSAGE_PATTERNS } from '@app/shared';
import type {
  CreateExternalConnectionDto,
  UpdateExternalConnectionDto,
} from '@app/shared';

@Controller()
export class ExternalConnectionController {
  constructor(
    private readonly externalConnectionService: ExternalConnectionService,
  ) {}

  @MessagePattern(MESSAGE_PATTERNS.EXTERNAL_CONNECTION_CREATE)
  create(
    @Payload() data: { tenantId: string; dto: CreateExternalConnectionDto },
  ) {
    return this.externalConnectionService.create(data.tenantId, data.dto);
  }

  @MessagePattern(MESSAGE_PATTERNS.EXTERNAL_CONNECTION_FIND_ALL)
  findAll(@Payload() data: { tenantId: string }) {
    return this.externalConnectionService.findAll(data.tenantId);
  }

  @MessagePattern(MESSAGE_PATTERNS.EXTERNAL_CONNECTION_FIND_ONE)
  findOne(@Payload() data: { tenantId: string; id: string }) {
    return this.externalConnectionService.findOne(data.tenantId, data.id);
  }

  @MessagePattern(MESSAGE_PATTERNS.EXTERNAL_CONNECTION_FIND_BY_PROVIDER)
  findByProvider(@Payload() data: { tenantId: string; provider: string }) {
    return this.externalConnectionService.findByProvider(
      data.tenantId,
      data.provider,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.EXTERNAL_CONNECTION_UPDATE)
  update(
    @Payload()
    data: {
      tenantId: string;
      id: string;
      dto: UpdateExternalConnectionDto;
    },
  ) {
    return this.externalConnectionService.update(
      data.tenantId,
      data.id,
      data.dto,
    );
  }

  @MessagePattern(MESSAGE_PATTERNS.EXTERNAL_CONNECTION_DELETE)
  remove(@Payload() data: { tenantId: string; id: string }) {
    return this.externalConnectionService.remove(data.tenantId, data.id);
  }
}
