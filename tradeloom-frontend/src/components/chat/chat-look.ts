import {
  CHAT_LAUNCHER_ICONS,
  CHAT_WIDGET_POSITIONS,
  ChatLookSchema,
  MAX_CHAT_SUGGESTIONS,
  type ChatLauncherIcon,
  type ChatWidgetConfigResponse,
  type ChatWidgetPosition,
} from '@tradeloom/contracts';
import { z } from 'zod';
import { withContract } from '@/lib/form-contract';
import type { ChatLookData, ChatSettings } from '@/types';

/** The Look tab's form: numbers as typed, every suggestion box (empty ones too), hidden pages one per line */
export interface LookForm {
  botName: string;
  subtitle: string;
  logoUrl: string;
  color: string;
  position: ChatWidgetPosition;
  sideMargin: string;
  bottomMargin: string;
  launcherLabel: string;
  launcherIcon: ChatLauncherIcon;
  greeting: string;
  suggestions: string[];
  teaserDelay: string;
  hiddenPaths: string;
}

/** The hidden pages box, one path per line, empty lines left out */
export const pathLines = (text: string) =>
  text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

const typedNumber = (value: string) => (value.trim() === '' ? Number.NaN : Number(value));

/** What PUT /chat/settings/look gets: empty boxes left out, an empty logo cleared */
export function lookFromForm(form: LookForm): ChatLookData {
  return {
    botName: form.botName,
    subtitle: form.subtitle,
    logoUrl: form.logoUrl.trim() || null,
    color: form.color,
    position: form.position,
    sideMargin: typedNumber(form.sideMargin),
    bottomMargin: typedNumber(form.bottomMargin),
    launcherLabel: form.launcherLabel,
    launcherIcon: form.launcherIcon,
    greeting: form.greeting,
    suggestions: form.suggestions.map((item) => item.trim()).filter(Boolean),
    teaserDelay: typedNumber(form.teaserDelay),
    hiddenPaths: pathLines(form.hiddenPaths),
  };
}

const inRange = (value: string, fallback: number) => {
  const number = Math.round(typedNumber(value));
  return Number.isFinite(number) ? Math.min(200, Math.max(0, number)) : fallback;
};

// The preview only needs to know whether the bubble is on; it shows it at once
const previewDelay = (value: string) => {
  const number = Math.round(typedNumber(value));
  return Number.isFinite(number) && number > 0 ? Math.min(60, Math.max(3, number)) : 0;
};

/**
 * The look as the widget's preview draws it while the form is edited: a half-typed
 * colour or distance shows the saved one, so the preview never breaks.
 */
export function lookPreviewConfig(form: LookForm, saved: ChatSettings): ChatWidgetConfigResponse {
  const look = lookFromForm(form);
  return {
    botName: form.botName.trim() || saved.botName,
    subtitle: form.subtitle.trim(),
    logoUrl: /^https:\/\//.test(form.logoUrl.trim()) ? form.logoUrl.trim() : null,
    greeting: form.greeting.trim() || saved.greeting,
    color: /^#[0-9a-fA-F]{6}$/.test(form.color) ? form.color : saved.color,
    position: form.position,
    sideMargin: inRange(form.sideMargin, saved.sideMargin),
    bottomMargin: inRange(form.bottomMargin, saved.bottomMargin),
    launcherLabel: form.launcherLabel.trim(),
    launcherIcon: form.launcherIcon,
    suggestions: look.suggestions ?? [],
    teaserDelay: previewDelay(form.teaserDelay),
    // The preview is no page of the shop's site: it always shows
    hiddenPaths: [],
    language: saved.language,
    privacyUrl: saved.privacyUrl,
    // The preview never sends the contact form
    locations: [],
  };
}

/** The saved look as the form's text: every suggestion box, filled or empty */
export const lookForm = (settings: ChatSettings): LookForm => ({
  botName: settings.botName,
  subtitle: settings.subtitle,
  logoUrl: settings.logoUrl ?? '',
  color: settings.color,
  position: settings.position,
  sideMargin: String(settings.sideMargin),
  bottomMargin: String(settings.bottomMargin),
  launcherLabel: settings.launcherLabel,
  launcherIcon: settings.launcherIcon,
  greeting: settings.greeting,
  suggestions: Array.from({ length: MAX_CHAT_SUGGESTIONS }, (_, index) => settings.suggestions[index] ?? ''),
  teaserDelay: String(settings.teaserDelay),
  hiddenPaths: settings.hiddenPaths.join('\n'),
});

/** The Look tab's form schema (ui-rules.md → 5), checked by ChatLookSchema itself */
export const lookFormSchema = withContract(
  z.object({
    botName: z.string(),
    subtitle: z.string(),
    logoUrl: z.string(),
    color: z.string(),
    position: z.enum(CHAT_WIDGET_POSITIONS),
    sideMargin: z.string(),
    bottomMargin: z.string(),
    launcherLabel: z.string(),
    launcherIcon: z.enum(CHAT_LAUNCHER_ICONS),
    greeting: z.string(),
    suggestions: z.array(z.string()),
    teaserDelay: z.string(),
    hiddenPaths: z.string(),
  }) satisfies z.ZodType<LookForm>,
  ChatLookSchema,
  lookFromForm,
);
