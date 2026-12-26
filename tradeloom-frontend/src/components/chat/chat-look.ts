import type { ChatWidgetConfigResponse, ChatWidgetPosition } from '@tradeloom/contracts';
import type { ChatLookData, ChatSettings } from '@/types';

/** The Look tab's form: numbers as typed, every suggestion box (empty ones too) */
export interface LookForm {
  botName: string;
  subtitle: string;
  logoUrl: string;
  color: string;
  position: ChatWidgetPosition;
  sideMargin: string;
  bottomMargin: string;
  launcherLabel: string;
  greeting: string;
  suggestions: string[];
}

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
    greeting: form.greeting,
    suggestions: form.suggestions.map((item) => item.trim()).filter(Boolean),
  };
}

const inRange = (value: string, fallback: number) => {
  const number = Math.round(typedNumber(value));
  return Number.isFinite(number) ? Math.min(200, Math.max(0, number)) : fallback;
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
    suggestions: look.suggestions ?? [],
    language: saved.language,
    privacyUrl: saved.privacyUrl,
  };
}
