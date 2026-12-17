import type { ThemeTemplate, ThemeTemplates } from '@tradeloom/contracts';

/**
 * The published theme's templates a sync target config of this resource type and
 * target type can name: the collection templates, or the templates of the metaobject
 * types the resource type syncs to (its mapping sets).
 */
export function templatesForConfig(
  theme: ThemeTemplates,
  resourceType: string,
  targetType: string
): ThemeTemplate[] {
  if (targetType === 'collection') {
    return theme.templates.filter((template) => template.targetType === 'collection');
  }
  if (targetType !== 'metaobject') return [];
  const types = new Set(
    theme.metaobjectTypes.filter((entry) => entry.resourceType === resourceType).map((entry) => entry.metaobjectType)
  );
  return theme.templates.filter(
    (template) => template.targetType === 'metaobject' && template.metaobjectType !== null && types.has(template.metaobjectType)
  );
}

/**
 * Whether the published theme has the template a config names: null when that cannot
 * be told (the theme was not read, or the resource type syncs to no known type).
 */
export function suffixInTheme(
  theme: ThemeTemplates | null,
  config: { resourceType: string; targetType: string; templateSuffix?: string | null }
): boolean | null {
  if (!config.templateSuffix) return true;
  if (!theme || theme.unavailableReason) return null;
  const templates = templatesForConfig(theme, config.resourceType, config.targetType);
  if (templates.length === 0) return null;
  return templates.some((template) => template.suffix === config.templateSuffix);
}
