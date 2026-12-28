import type {
  ChatSettingsResponse,
  ChatWidgetConfigResponse,
  ChatWidgetLocation,
} from '@app/shared';

/**
 * What the widget gets before the first message (GET /chat/widget/config): the shop's
 * look and words, and its active locations' names for the contact form, nothing else.
 * Never the keys, allowed websites, emails or links.
 */
export function widgetConfig(
  settings: ChatSettingsResponse,
  contactOnly: boolean,
  locations: ChatWidgetLocation[],
): ChatWidgetConfigResponse {
  return {
    botName: settings.botName,
    subtitle: settings.subtitle,
    logoUrl: settings.logoUrl,
    greeting: settings.greeting,
    color: settings.color,
    position: settings.position,
    sideMargin: settings.sideMargin,
    bottomMargin: settings.bottomMargin,
    launcherLabel: settings.launcherLabel,
    launcherIcon: settings.launcherIcon,
    // Questions the chat cannot answer while it takes contact requests only
    suggestions: contactOnly ? [] : settings.suggestions,
    teaserDelay: settings.teaserDelay,
    hiddenPaths: settings.hiddenPaths,
    language: settings.language,
    privacyUrl: settings.privacyUrl,
    locations,
  };
}
