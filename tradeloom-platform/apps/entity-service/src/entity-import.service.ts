import { Injectable, Logger } from '@nestjs/common';
import { Entity } from '@prisma/client';
import {
  entitySnapshotSelect,
  getErrorMessage,
  getErrorStack,
  found,
  idOfCell,
  RecordIndex,
  PrismaService,
  toEntitySnapshot,
  toSlug,
  wouldCreateParentCycle,
  isImageUrl,
  imageChange,
  IMAGE_URL_MESSAGE,
} from '@app/shared';
import type { BulkImportEntitiesDto, EntitySnapshot } from '@app/shared';
import { EntityEvents } from './entity-events';
import { EntityService } from './entity.service';

import { refuseUnlinkInUse } from './entity-variant-links';
import { refuseUnassignPricedSizes } from './trade-in/priced-sizes';
import { attributeValueKey } from './attribute-value-key';
/**
 * CSV bulk import of entities: parents and variants by id, slug or name, types by id, key or
 * label (a name several records share is the row's error), attributes by key; creates or
 * updates each row (matched by slug) and reports per-row errors.
 */
@Injectable()
export class EntityImportService {
  private readonly logger = new Logger(EntityImportService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly events: EntityEvents,
    private readonly entities: EntityService,
  ) {}

  async bulkImport(
    tenantId: string,
    dto: BulkImportEntitiesDto,
  ): Promise<{
    created: number;
    updated: number;
    errors: Array<{ row: number; error: string }>;
  }> {
    const errors: Array<{ row: number; error: string }> = [];
    const createdEntities: Entity[] = [];
    const updatedEntities: Entity[] = [];
    // Updated rows the copy's write-back syncs instead (rowAwaitsCopy)
    const awaitingCopy = new Set<string>();

    // Get existing entities for name and slug lookups
    const existingEntities = await this.prisma.entity.findMany({
      where: { tenantId },
      select: { id: true, ...entitySnapshotSelect },
    });
    // As they were, so the update events say what the import changed
    const previousById = new Map(
      existingEntities.map((e) => [e.id, toEntitySnapshot(e)]),
    );
    const slugToIdMap = new Map(existingEntities.map((e) => [e.slug, e.id]));
    const isOwnImage = this.entities.ownImage(tenantId);
    // Parents as the import leaves them, so a row cannot close a loop
    const parentById = new Map(existingEntities.map((e) => [e.id, e.parentId]));
    // Parents: existing entities and those created earlier in the file
    const entityIndex = new RecordIndex(
      existingEntities.map((e) => ({ id: e.id, name: e.name, handle: e.slug })),
    );

    const [entityTypes, entityVariants] = await Promise.all([
      this.prisma.entityType.findMany({
        where: { tenantId },
        select: { id: true, key: true, label: true },
      }),
      this.prisma.entityVariant.findMany({
        where: { tenantId },
        select: { id: true, name: true, slug: true },
      }),
    ]);
    const entityTypeIndex = new RecordIndex(
      entityTypes.map((t) => ({ id: t.id, name: t.label, handle: t.key })),
    );
    const variantIndex = new RecordIndex(
      entityVariants.map((v) => ({ id: v.id, name: v.name, handle: v.slug })),
    );

    // Fetch all entity attributes with their values for attribute assignment
    const entityAttributes = await this.prisma.entityAttribute.findMany({
      where: { tenantId },
      include: { values: true },
    });

    // Build lookup maps:
    // - attrKeyToId: attributeKey -> attributeId (for creating new values)
    // - attrKeyToValueMap: attributeKey -> { valueLabel -> attributeValueId }
    const attrKeyToId = new Map<string, string>();
    const attrKeyToValueMap = new Map<string, Map<string, string>>();
    for (const attr of entityAttributes) {
      attrKeyToId.set(attr.key.toLowerCase(), attr.id);
      const valueLabelMap = new Map<string, string>();
      for (const val of attr.values) {
        valueLabelMap.set(val.label.toLowerCase(), val.id);
      }
      attrKeyToValueMap.set(attr.key.toLowerCase(), valueLabelMap);
    }

    // Track entity IDs and their attributes for batch assignment
    // The attributes a row names are replaced (an empty list clears one); the others are kept
    const entityAttributeAssignments: Array<{
      entityId: string;
      attributeIds: string[];
      attributeValueIds: string[];
      rowNumber: number;
    }> = [];
    // Track entity IDs and their variants for batch assignment
    const entityVariantAssignments: Array<{
      entityId: string;
      variantIds: string[];
      rowNumber: number;
    }> = [];

    // Images replaced by the rows, released once every row is written
    const releasedImages: (string | null)[] = [];
    const keptImages: (string | null)[] = [];
    for (let i = 0; i < dto.entities.length; i++) {
      const entity = dto.entities[i];
      const rowNumber = i + 1;

      try {
        if (!entity.name || entity.name.trim() === '') {
          errors.push({ row: rowNumber, error: 'Name is required' });
          continue;
        }

        const slug = entity.slug || toSlug(entity.name);

        const parentId = idOfCell(
          entityIndex,
          entity.parentName,
          'Parent',
          'slug',
        );
        const entityTypeId = idOfCell(
          entityTypeIndex,
          entity.entityType,
          'Entity type',
          'key',
        );

        const imageCell = entity.image?.trim() || null;
        if (imageCell && !isImageUrl(imageCell)) {
          throw new Error(IMAGE_URL_MESSAGE);
        }

        let entityId: string;

        // Check if entity with this slug already exists - if so, update it
        const existingId = slugToIdMap.get(slug);
        // The image as the row leaves it; an address not on Cloudinary is copied
        // there in the background and written back (rows cannot wait for it)
        const currentImage = existingId
          ? (previousById.get(existingId)?.image ?? null)
          : null;
        const image = imageChange(entity.image, currentImage, isOwnImage);
        if (existingId) {
          if (
            entity.parentName !== undefined &&
            (await wouldCreateParentCycle(
              existingId,
              parentId,
              (id) => parentById.get(id) ?? null,
            ))
          ) {
            throw new Error(
              `Parent "${entity.parentName}" is this entity or one of its descendants`,
            );
          }
          const updated = await this.prisma.entity.update({
            where: { id: existingId },
            data: {
              name: entity.name.trim(),
              ...(image.kind === 'write' && { image: image.image }),
              ...(entity.imageAltText !== undefined && {
                imageAltText: entity.imageAltText.trim() || null,
              }),
              ...(entity.parentName !== undefined && { parentId }),
              ...(entity.entityType !== undefined && { entityTypeId }),
            },
          });
          updatedEntities.push(updated);
          if (
            image.kind === 'copy' &&
            rowAwaitsCopy(previousById.get(existingId), updated, entity)
          ) {
            awaitingCopy.add(updated.id);
          }
          parentById.set(updated.id, updated.parentId);
          entityId = updated.id;
        } else {
          // Create new entity
          const position = await this.entities.getNextPosition(
            tenantId,
            parentId,
          );

          const created = await this.prisma.entity.create({
            data: {
              name: entity.name.trim(),
              slug,
              image: image.kind === 'write' ? image.image : null,
              imageAltText: entity.imageAltText?.trim() || null,
              parentId,
              entityTypeId,
              position,
              tenantId,
            },
          });

          createdEntities.push(created);
          parentById.set(created.id, created.parentId);
          entityIndex.add({ id: created.id, name: created.name, handle: slug });
          slugToIdMap.set(slug, created.id);
          entityId = created.id;
        }

        // An update that wrote a new image (or cleared it) lets go of the old one
        if (existingId && image.kind === 'write') {
          releasedImages.push(currentImage);
          keptImages.push(image.image);
        }

        if (image.kind === 'copy') {
          this.entities.queueImageUpload(
            tenantId,
            { id: entityId, slug, name: entity.name.trim() },
            image.sourceUrl,
            currentImage,
          );
        }

        // Process attributes if provided (supports comma-separated multiple values)
        if (entity.attributes && Object.keys(entity.attributes).length > 0) {
          const attributeIds: string[] = [];
          const attributeValueIds: string[] = [];
          for (const [attrKey, valueLabelStr] of Object.entries(
            entity.attributes,
          )) {
            const attrKeyLower = attrKey.toLowerCase();
            const attributeId = attrKeyToId.get(attrKeyLower);
            if (!attributeId) {
              errors.push({
                row: rowNumber,
                error: `Attribute '${attrKey}' not found`,
              });
              continue;
            }

            attributeIds.push(attributeId);

            let valueLabelMap = attrKeyToValueMap.get(attrKeyLower);
            if (!valueLabelMap) {
              valueLabelMap = new Map<string, string>();
              attrKeyToValueMap.set(attrKeyLower, valueLabelMap);
            }

            // Split by comma to support multiple values per attribute
            const valueLabels = valueLabelStr
              .split(',')
              .map((v) => v.trim())
              .filter((v) => v);

            for (const valueLabel of valueLabels) {
              const valueLabelLower = valueLabel.toLowerCase();
              let attributeValueId = valueLabelMap.get(valueLabelLower);

              // Auto-create missing attribute value
              if (!attributeValueId) {
                try {
                  // Get next position for the new value
                  const existingValues =
                    await this.prisma.attributeValue.findMany({
                      where: { attributeId },
                      select: { position: true },
                      orderBy: { position: 'desc' },
                      take: 1,
                    });
                  const nextPosition =
                    existingValues.length > 0
                      ? existingValues[0].position + 1
                      : 0;

                  // Create the value with label as both value and label
                  const newValue = await this.prisma.attributeValue.create({
                    data: {
                      value: attributeValueKey(valueLabel),
                      label: valueLabel,
                      position: nextPosition,
                      attributeId,
                      tenantId,
                    },
                  });
                  attributeValueId = newValue.id;
                  valueLabelMap.set(valueLabelLower, attributeValueId);
                } catch (createError) {
                  errors.push({
                    row: rowNumber,
                    error: `Failed to create value '${valueLabel}' for attribute '${attrKey}': ${getErrorMessage(createError)}`,
                  });
                  continue;
                }
              }

              attributeValueIds.push(attributeValueId);
            }
          }
          if (attributeIds.length > 0) {
            entityAttributeAssignments.push({
              entityId,
              attributeIds,
              attributeValueIds,
              rowNumber,
            });
          }
        }

        // Process variants if provided (comma-separated names)
        if (entity.variants && entity.variants.trim()) {
          const variantNames = entity.variants
            .split(',')
            .map((v) => v.trim())
            .filter((v) => v);
          const variantIds: string[] = [];
          for (const variantName of variantNames) {
            const variant = found(
              variantIndex.find(variantName),
              variantName,
              'Variant',
              'slug',
            );
            if (typeof variant === 'string') {
              errors.push({ row: rowNumber, error: variant });
              continue;
            }
            variantIds.push(variant.id);
          }
          if (variantIds.length > 0) {
            entityVariantAssignments.push({ entityId, variantIds, rowNumber });
          }
        }
      } catch (error) {
        errors.push({ row: rowNumber, error: getErrorMessage(error) });
      }
    }

    // Replace the values of the attributes each row names, keeping the others
    for (const assignment of entityAttributeAssignments) {
      try {
        // Together, so a failed create cannot leave the entity without its values
        await this.prisma.$transaction(async (tx) => {
          const replaced = {
            tenantId,
            entityId: assignment.entityId,
            attributeValue: { attributeId: { in: assignment.attributeIds } },
          };
          // A storage size with a trade-in price stays assigned
          await refuseUnassignPricedSizes(tx, tenantId, assignment.entityId, {
            attributeValue: { attributeId: { in: assignment.attributeIds } },
            attributeValueId: { notIn: assignment.attributeValueIds },
          });
          await tx.entityAttributeValue.deleteMany({ where: replaced });
          await tx.entityAttributeValue.createMany({
            data: assignment.attributeValueIds.map((attributeValueId) => ({
              entityId: assignment.entityId,
              attributeValueId,
              tenantId,
            })),
          });
        });
      } catch (error) {
        errors.push({
          row: assignment.rowNumber,
          error: `Failed to assign attributes: ${getErrorMessage(error)}`,
        });
      }
    }

    // Assign variants to entities (replace existing)
    for (const assignment of entityVariantAssignments) {
      try {
        // Replace the entity's variant links, keeping those its services use
        await this.prisma.$transaction(async (tx) => {
          await refuseUnlinkInUse(tx, tenantId, assignment.entityId, {
            not: null,
            notIn: assignment.variantIds,
          });
          await tx.entityEntityVariant.deleteMany({
            where: { tenantId, entityId: assignment.entityId },
          });
          await tx.entityEntityVariant.createMany({
            data: assignment.variantIds.map((entityVariantId) => ({
              entityId: assignment.entityId,
              entityVariantId,
              tenantId,
            })),
          });
        });
      } catch (error) {
        errors.push({
          row: assignment.rowNumber,
          error: `Failed to assign variants: ${getErrorMessage(error)}`,
        });
      }
    }

    await this.entities.releaseImages(tenantId, releasedImages, keptImages);

    // Every written entity syncs now; a copied image follows as its own update
    void this.events
      .publishBulk(
        tenantId,
        createdEntities,
        updatedEntities.filter((written) => !awaitingCopy.has(written.id)),
        previousById,
      )
      .catch((error) =>
        this.logger.error(
          `Failed to emit sync events after bulk import of entities: ${getErrorMessage(error)}`,
          getErrorStack(error),
        ),
      );

    return {
      created: createdEntities.length,
      updated: updatedEntities.length,
      errors,
    };
  }
}

/**
 * Whether an updated row's only change is an image still being copied: then the
 * copy's write-back is the entity's one sync. Syncing the row as well would send
 * nothing new, yet its job, run once the copy is back, re-syncs every page showing
 * the image a second time. A failed copy leaves the entity as it was.
 */
export function rowAwaitsCopy(
  previous: EntitySnapshot | undefined,
  written: Pick<Entity, 'name' | 'imageAltText' | 'parentId' | 'entityTypeId'>,
  row: Pick<
    BulkImportEntitiesDto['entities'][number],
    'attributes' | 'variants'
  >,
): boolean {
  if (!previous) return false;
  if (row.attributes && Object.keys(row.attributes).length > 0) return false;
  if (row.variants?.trim()) return false;
  return (
    written.name === previous.name &&
    (written.imageAltText ?? null) === (previous.imageAltText ?? null) &&
    written.parentId === previous.parentId &&
    written.entityTypeId === previous.entityTypeId
  );
}
