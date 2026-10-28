/**
 * Fix Field Mapping Config
 *
 * This script updates FieldMapping records that use shopify_reference_gid transformer
 * but have null config, adding the required resourceType and targetType configuration.
 */

const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('Finding FieldMappings with shopify_reference_gid transformer and null config...\n');

  // Find all field mappings with shopify_reference_gid and null/empty config
  const fieldMappings = await prisma.fieldMapping.findMany({
    where: {
      transformer: 'shopify_reference_gid',
      OR: [
        { config: null },
        { config: {} },
      ],
    },
    include: {
      mappingSet: {
        select: {
          id: true,
          name: true,
          provider: true,
          resourceType: true,
          targetType: true,
        },
      },
    },
  });

  console.log(`Found ${fieldMappings.length} field mappings to fix:\n`);

  if (fieldMappings.length === 0) {
    console.log('No field mappings need fixing. All shopify_reference_gid transformers have proper config!');
    return;
  }

  for (const fm of fieldMappings) {
    console.log(`Field Mapping: ${fm.internalField} -> ${fm.externalField}`);
    console.log(`  MappingSet: ${fm.mappingSet.name}`);
    console.log(`  Provider: ${fm.mappingSet.provider}`);
    console.log(`  Resource Type: ${fm.mappingSet.resourceType}`);
    console.log(`  Current Config:`, fm.config);

    // Determine the resourceType based on internalField and mappingSet.resourceType
    let resourceType = fm.mappingSet.resourceType; // entity, node, service
    let targetType = fm.mappingSet.targetType; // metaobject, collection, product

    // If the field references a different resource type, adjust
    // For example, if mapping nodes[].id from entity resource, resourceType should be 'node'
    if (fm.internalField.includes('nodes[].id') || fm.internalField.includes('nodes.')) {
      resourceType = 'node';
    }

    const newConfig = {
      resourceType: resourceType,
      targetType: targetType,
    };

    console.log(`  New Config:`, newConfig);

    // Update the field mapping
    await prisma.fieldMapping.update({
      where: { id: fm.id },
      data: { config: newConfig },
    });

    console.log(`  ✅ Updated\n`);
  }

  console.log(`\n✅ Successfully updated ${fieldMappings.length} field mappings!`);
}

main()
  .catch((e) => {
    console.error('Error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
