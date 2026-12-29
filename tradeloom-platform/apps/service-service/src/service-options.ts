import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma, ServiceOption } from '@prisma/client';
import { serviceOptionsArgs, toSlug, apiError } from '@app/shared';
import type { ServiceOptionInput } from '@app/shared';

// An option as sent (form) or derived (CSV names, a new type's unnamed option)
type OptionInput = Partial<ServiceOptionInput>;

// The key of a newly named option, unique within its type ("Premium" → "premium")
export function optionKeyFromLabel(label: string, taken: Set<string>): string {
  const base = toSlug(label).slice(0, 45) || 'option';
  let key = base;
  for (let n = 2; taken.has(key); n++) key = `${base}-${n}`;
  return key;
}

/**
 * Writes a service type's options (docs/design/service-model.md): the list sent is the
 * whole list in display order. An option keeps its key once it has one; options left
 * out are deleted, which services still using them refuse.
 */
@Injectable()
export class ServiceOptionWriter {
  /** The options of a new type: an unnamed one when none are given. */
  async create(
    tx: Prisma.TransactionClient,
    tenantId: string,
    serviceTemplateId: string,
    inputs: OptionInput[] = [{}],
  ): Promise<void> {
    await this.save(tx, tenantId, serviceTemplateId, inputs, []);
  }

  /** Replaces a type's options with the list sent. */
  async replace(
    tx: Prisma.TransactionClient,
    tenantId: string,
    serviceTemplateId: string,
    inputs: OptionInput[],
  ): Promise<void> {
    const existing = await tx.serviceOption.findMany({
      where: { tenantId, serviceTemplateId },
    });
    const kept = new Set(inputs.flatMap((input) => input.id ?? []));
    const removed = existing.filter((option) => !kept.has(option.id));
    if (removed.length > 0) {
      const usedBy = await tx.service.count({
        where: { tenantId, serviceOptionId: { in: removed.map((o) => o.id) } },
      });
      if (usedBy > 0) {
        const names = removed.map((option) => option.label ?? '(unnamed)');
        throw new ConflictException(
          apiError('optionInUse', { names: names.join(', '), count: usedBy }),
        );
      }
      await tx.serviceOption.deleteMany({
        where: { tenantId, id: { in: removed.map((option) => option.id) } },
      });
    }
    await this.save(
      tx,
      tenantId,
      serviceTemplateId,
      inputs,
      existing.filter((option) => kept.has(option.id)),
    );
  }

  /**
   * Adds the names a CSV file lists that the type does not have yet (by name or key).
   * The first name goes to the type's unnamed option, so its services keep it.
   */
  async addNames(
    tx: Prisma.TransactionClient,
    tenantId: string,
    serviceTemplateId: string,
    names: string[],
  ): Promise<void> {
    const existing = await tx.serviceOption.findMany({
      where: { tenantId, serviceTemplateId },
      ...serviceOptionsArgs,
    });
    const known = (name: string) =>
      existing.some(
        (option) =>
          option.label?.toLowerCase() === name.toLowerCase() ||
          option.key === name.toLowerCase(),
      );
    const added = [...new Set(names)].filter((name) => !known(name));
    if (added.length === 0) return;
    const unnamed = existing.length === 1 && existing[0].label == null;
    const inputs: OptionInput[] = [
      ...existing.map((option, index) =>
        unnamed && index === 0
          ? { id: option.id, label: added[0] }
          : { id: option.id, label: option.label },
      ),
      ...added.slice(unnamed ? 1 : 0).map((label) => ({ label })),
    ];
    await this.save(tx, tenantId, serviceTemplateId, inputs, existing);
  }

  private async save(
    tx: Prisma.TransactionClient,
    tenantId: string,
    serviceTemplateId: string,
    inputs: OptionInput[],
    existing: ServiceOption[],
  ): Promise<void> {
    if (inputs.length > 1 && inputs.some((input) => !input.label)) {
      throw new BadRequestException(apiError('optionsNeedNames'));
    }
    const byId = new Map(existing.map((option) => [option.id, option]));
    const taken = new Set(existing.flatMap((option) => option.key ?? []));
    const total = inputs.length;

    // Keys first, so a new option cannot take a key another option is about to get
    for (const input of inputs) {
      if (input.key) taken.add(input.key);
    }
    for (const [index, input] of inputs.entries()) {
      const stored = input.id ? byId.get(input.id) : undefined;
      if (input.id && !stored) {
        throw new NotFoundException(
          apiError('optionNotFound', { id: input.id }),
        );
      }
      if (stored?.key && input.key && input.key !== stored.key) {
        throw new BadRequestException(
          apiError('optionKeyFixed', {
            name: stored.label ?? '',
            key: stored.key,
          }),
        );
      }
      if (stored?.label && !input.label) {
        throw new BadRequestException(
          apiError('optionKeepsName', { name: stored.label }),
        );
      }
      const key =
        stored?.key ??
        (input.label
          ? (input.key ?? optionKeyFromLabel(input.label, taken))
          : null);
      if (key) taken.add(key);
      const data = {
        key,
        label: input.label ?? null,
        // First in the list = highest position, like every reorder
        position: total - 1 - index,
        ...(input.isActive !== undefined && { isActive: input.isActive }),
        ...(input.warrantyMonths !== undefined && {
          warrantyMonths: input.warrantyMonths,
        }),
        ...(input.durationMinutes !== undefined && {
          durationMinutes: input.durationMinutes,
        }),
        ...(input.durationMaxMinutes !== undefined && {
          durationMaxMinutes: input.durationMaxMinutes,
        }),
        ...(input.description !== undefined && {
          description: input.description || null,
        }),
      };
      if (stored) {
        await tx.serviceOption.updateMany({
          where: { tenantId, id: stored.id },
          data,
        });
      } else {
        await tx.serviceOption.create({
          data: { ...data, tenantId, serviceTemplateId },
        });
      }
    }
  }
}
