import {
  BadRequestException,
  ConflictException,
  Injectable,
} from '@nestjs/common';
import { ServiceOption } from '@prisma/client';
import { PrismaService, serviceOptionsArgs, apiError } from '@app/shared';

// What makes a service unique (database: Service_combination_key and
// Service_combination_no_variant_key)
export interface ServiceCombination {
  entityId: string;
  serviceTemplateId: string;
  serviceOptionId: string;
  entityVariantId: string | null;
}

/** Why a service cannot have a combination another service holds. */
export const combinationTaken = (holderName: string) =>
  `"${holderName}" already exists for this entity, type, option and variant`;

/**
 * The rules every write of a service follows, whichever path it takes (form, CSV,
 * generation): its option belongs to its type, its entity variant to its entity, and
 * no other service has the same combination (docs/design/service-model.md).
 */
@Injectable()
export class ServiceIntegrity {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * The option a service gets: the one named (it must belong to the type), else the
   * type's only option. A type with several needs a choice.
   */
  async resolveOption(
    tenantId: string,
    serviceTemplateId: string,
    serviceOptionId?: string,
  ): Promise<ServiceOption> {
    const options = await this.prisma.serviceOption.findMany({
      where: { tenantId, serviceTemplateId },
      ...serviceOptionsArgs,
    });
    if (serviceOptionId) {
      const option = options.find((o) => o.id === serviceOptionId);
      if (!option) {
        throw new BadRequestException(apiError('optionNotOfType'));
      }
      return option;
    }
    if (options.length === 1) return options[0];
    throw new BadRequestException(
      apiError('chooseOption', {
        options: options.map((o) => o.label).join(', '),
      }),
    );
  }

  /** An entity variant must be one of its entity's own (linked) variants. */
  async assertVariantOfEntity(
    tenantId: string,
    entityId: string,
    entityVariantId: string | null | undefined,
  ): Promise<void> {
    if (!entityVariantId) return;
    const link = await this.prisma.entityEntityVariant.findFirst({
      where: { tenantId, entityId, entityVariantId },
      select: { id: true },
    });
    if (!link) {
      throw new BadRequestException(apiError('variantNotOfEntity'));
    }
  }

  /** 409 naming the service that already has this combination. */
  async assertCombinationFree(
    tenantId: string,
    combination: ServiceCombination,
    exceptServiceId?: string,
  ): Promise<void> {
    const existing = await this.prisma.service.findFirst({
      where: {
        tenantId,
        ...combination,
        ...(exceptServiceId && { id: { not: exceptServiceId } }),
      },
      select: { name: true },
    });
    if (existing) {
      throw new ConflictException(
        apiError('serviceCombinationTaken', { name: existing.name }),
      );
    }
  }
}
