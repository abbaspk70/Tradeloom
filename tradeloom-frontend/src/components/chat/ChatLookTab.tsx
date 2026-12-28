'use client';

import { useEffect, useRef, useState } from 'react';
import {
  CHAT_LAUNCHER_ICONS,
  ChatLookSchema,
  MAX_CHAT_HIDDEN_PATHS,
  MAX_CHAT_SUGGESTIONS,
  type ChatWidgetPosition,
} from '@tradeloom/contracts';
import { chatApi } from '@/lib/api';
import { useNonce } from '@/contexts/NonceContext';
import type { ChatSettings } from '@/types';
import { Button, Card, CardHeader, ImageInput } from '@/components/ui';
import { ChatField as Field, chatInputClass as inputClass, fieldErrors } from './ChatField';
import { LAUNCHER_ICONS } from './chat-launcher-icons';
import { lookFromForm, lookPreviewConfig, type LookForm } from './chat-look';

const toForm = (settings: ChatSettings): LookForm => ({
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

// The real widget script in a sandboxed frame: its preview mode asks nothing of the API
// and takes the look from this window (public/chat-widget.js, data-preview). The srcdoc frame
// inherits this page's Content-Security-Policy, so the script carries the page's nonce
function previewDocument(nonce: string | undefined): string {
  const nonceAttribute = nonce ? ` nonce="${nonce}"` : '';
  return (
    '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>' +
    '<body style="margin:0;background:repeating-linear-gradient(45deg,#f8fafc,#f8fafc 12px,#f1f5f9 12px,#f1f5f9 24px);min-height:100vh">' +
    `<script src="/chat-widget.js" data-preview${nonceAttribute}></script></body></html>`
  );
}

const DEVICES = {
  computer: { label: 'Computer', width: 440, height: 680 },
  phone: { label: 'Phone', width: 360, height: 680 },
} as const;
type Device = keyof typeof DEVICES;

/**
 * How the chat looks and greets on the shop's website (docs/design/chatbot.md § 5):
 * name, the line under it, logo, colour, corner and distances, the button's text, the
 * greeting and suggested questions, the greeting bubble and the pages without the chat, with the real widget as a live preview. Its own save
 * (PUT /chat/settings/look), so the Settings tab's fields are never overwritten.
 */
export function ChatLookTab({ getToken, onError }: { getToken: () => string | null; onError: (message: string) => void }) {
  const [settings, setSettings] = useState<ChatSettings | null>(null);
  const [form, setForm] = useState<LookForm | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [isSaving, setIsSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [device, setDevice] = useState<Device>('computer');
  const [previewReady, setPreviewReady] = useState(0);
  const nonce = useNonce();
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    chatApi
      .getSettings(token)
      .then((loaded) => {
        if (cancelled) return;
        setSettings(loaded);
        setForm(toForm(loaded));
      })
      .catch((err: unknown) => {
        if (!cancelled) onError(err instanceof Error ? err.message : 'The chat settings could not be loaded');
      });
    return () => {
      cancelled = true;
    };
  }, [getToken, onError]);

  // The widget in the frame says when it is ready; it gets the look then and on every change
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source === frame.current?.contentWindow && event.data?.type === 'tradeloom-chat-preview-ready') {
        setPreviewReady((count) => count + 1);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    if (!form || !settings || !previewReady) return;
    frame.current?.contentWindow?.postMessage(
      { type: 'tradeloom-chat-preview', config: lookPreviewConfig(form, settings) },
      '*',
    );
  }, [form, settings, previewReady]);

  if (!form || !settings) return <p className="text-sm text-gray-500">Loading…</p>;

  const set = <K extends keyof LookForm>(name: K, value: LookForm[K]) => {
    setForm({ ...form, [name]: value });
    setSavedAt(null);
  };
  const setSuggestion = (index: number, value: string) =>
    set(
      'suggestions',
      form.suggestions.map((item, at) => (at === index ? value : item)),
    );

  const save = () => {
    const token = getToken();
    if (!token) return;
    const parsed = ChatLookSchema.safeParse(lookFromForm(form));
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error.issues));
      return;
    }
    setErrors({});
    setIsSaving(true);
    chatApi
      .saveLook(token, parsed.data)
      .then((saved) => {
        setSettings(saved);
        setForm(toForm(saved));
        setSavedAt(Date.now());
      })
      .catch((err: unknown) => onError(err instanceof Error ? err.message : 'The look could not be saved'))
      .finally(() => setIsSaving(false));
  };

  const shown = DEVICES[device];

  return (
    <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_auto]">
      <Card>
        <CardHeader
          title="How the chat looks"
          description="What visitors see on your website. The preview shows the real widget; try the suggested questions in it. Real answers are on the Try it tab."
        />
        <div className="mt-6 grid gap-5 md:grid-cols-2">
          <Field label="Bot name" error={errors.botName}>
            <input className={inputClass} value={form.botName} maxLength={40} onChange={(e) => set('botName', e.target.value)} />
          </Field>
          <Field label="Line under the name" hint="Optional, e.g. “Svarar direkt, dygnet runt”." error={errors.subtitle}>
            <input className={inputClass} value={form.subtitle} maxLength={60} onChange={(e) => set('subtitle', e.target.value)} />
          </Field>
          <div className="md:col-span-2">
            <ImageInput
              label="Logo"
              value={form.logoUrl}
              onChange={(value) => set('logoUrl', value)}
              folder="chat"
              copiesPasted={false}
              emptyHint="Optional: shown round in the chat's header. A square image works best."
            />
            {errors.logoUrl && <span className="mt-1 block text-xs text-red-600">{errors.logoUrl}</span>}
          </div>
          <Field label="Colour" hint="Text on it turns white or dark by itself, so it stays readable." error={errors.color}>
            <div className="mt-1 flex items-center gap-2">
              <input
                type="color"
                aria-label="Pick a colour"
                value={/^#[0-9a-fA-F]{6}$/.test(form.color) ? form.color : '#2563eb'}
                onChange={(e) => set('color', e.target.value)}
                className="h-9 w-12 rounded border border-gray-300"
              />
              <input className={`${inputClass} mt-0`} value={form.color} maxLength={7} onChange={(e) => set('color', e.target.value)} />
            </div>
          </Field>
          <Field label="Text on the button" hint="Optional, e.g. “Chatta med oss”. Empty: a round button with an icon." error={errors.launcherLabel}>
            <input className={inputClass} value={form.launcherLabel} maxLength={30} onChange={(e) => set('launcherLabel', e.target.value)} />
          </Field>
          <fieldset className="md:col-span-2">
            <legend className="text-sm font-medium text-gray-700">Button icon</legend>
            <div className="mt-1 flex flex-wrap gap-2">
              {CHAT_LAUNCHER_ICONS.map((icon) => (
                <label
                  key={icon}
                  className="flex cursor-pointer items-center gap-2 rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 has-checked:border-indigo-500 has-checked:bg-indigo-50 has-checked:font-medium has-focus-visible:ring-2 has-focus-visible:ring-indigo-500"
                >
                  <input
                    type="radio"
                    name="launcherIcon"
                    value={icon}
                    checked={form.launcherIcon === icon}
                    onChange={() => set('launcherIcon', icon)}
                    className="sr-only"
                  />
                  <span
                    aria-hidden="true"
                    className="flex h-8 w-8 items-center justify-center rounded-full text-white"
                    style={{ background: /^#[0-9a-fA-F]{6}$/.test(form.color) ? form.color : settings?.color }}
                  >
                    <svg viewBox="0 0 24 24" className="h-[18px] w-[18px] fill-current">
                      <path fillRule="evenodd" d={LAUNCHER_ICONS[icon].path} />
                    </svg>
                  </span>
                  {LAUNCHER_ICONS[icon].label}
                </label>
              ))}
            </div>
            <span className="mt-1 block text-xs text-gray-500">Shown on the button, also next to its text.</span>
          </fieldset>
          <Field label="Corner" error={errors.position}>
            <select
              className={inputClass}
              value={form.position}
              onChange={(e) => set('position', e.target.value as ChatWidgetPosition)}
            >
              <option value="right">Bottom right</option>
              <option value="left">Bottom left</option>
            </select>
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="From the side (px)" error={errors.sideMargin}>
              <input type="number" min={0} max={200} className={inputClass} value={form.sideMargin} onChange={(e) => set('sideMargin', e.target.value)} />
            </Field>
            <Field label="From the bottom (px)" error={errors.bottomMargin}>
              <input type="number" min={0} max={200} className={inputClass} value={form.bottomMargin} onChange={(e) => set('bottomMargin', e.target.value)} />
            </Field>
            <p className="col-span-2 -mt-1 text-xs text-gray-500">
              Move the button when it covers something of your own, such as a cookie banner or a “back to top” button.
            </p>
          </div>
          <div className="md:col-span-2">
            <Field label="Greeting" hint="The first message visitors see." error={errors.greeting}>
              <input className={inputClass} value={form.greeting} maxLength={300} onChange={(e) => set('greeting', e.target.value)} />
            </Field>
          </div>
          <div className="md:col-span-2">
            <span className="text-sm font-medium text-gray-700">Suggested questions</span>
            <span className="mt-1 block text-xs text-gray-500">
              Optional, up to {MAX_CHAT_SUGGESTIONS}: buttons under the greeting that ask the question for the visitor, e.g. “Vad kostar
              ett skärmbyte?”. They go away once the visitor writes.
            </span>
            <div className="mt-2 grid gap-2 md:grid-cols-2">
              {form.suggestions.map((item, index) => (
                <input
                  key={index}
                  aria-label={`Suggested question ${index + 1}`}
                  className={`${inputClass} mt-0`}
                  value={item}
                  maxLength={80}
                  placeholder={`Question ${index + 1}`}
                  onChange={(e) => setSuggestion(index, e.target.value)}
                />
              ))}
            </div>
            {errors.suggestions && <span className="mt-1 block text-xs text-red-600">{errors.suggestions}</span>}
          </div>
          <Field
            label="Greeting bubble after (seconds)"
            hint="0: off. Otherwise 3–60: the greeting appears beside the closed button once per visit, until the visitor writes. In the preview, close the window to see it."
            error={errors.teaserDelay}
          >
            <input type="number" min={0} max={60} className={inputClass} value={form.teaserDelay} onChange={(e) => set('teaserDelay', e.target.value)} />
          </Field>
          <Field
            label="Pages without the chat"
            hint={`Optional, one per line, up to ${MAX_CHAT_HIDDEN_PATHS}: a path such as /checkout, or /account* for every page starting so.`}
            error={errors.hiddenPaths}
          >
            <textarea
              rows={3}
              className={`${inputClass} font-mono`}
              value={form.hiddenPaths}
              placeholder={'/checkout\n/account*'}
              onChange={(e) => set('hiddenPaths', e.target.value)}
            />
          </Field>
        </div>
        <div className="mt-6 flex items-center gap-3">
          <Button onClick={save} disabled={isSaving}>
            {isSaving ? 'Saving…' : 'Save'}
          </Button>
          {savedAt && <span className="text-sm text-green-700">Saved: visitors see it on their next page</span>}
          {Object.keys(errors).length > 0 && <span className="text-sm text-red-600">Check the marked fields</span>}
        </div>
      </Card>

      <div>
        <div className="mb-2 flex items-center justify-between gap-3">
          <span className="text-sm font-medium text-gray-700">Preview</span>
          <div className="inline-flex rounded-md border border-gray-300 text-sm" role="group" aria-label="Preview on">
            {(Object.keys(DEVICES) as Device[]).map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={device === id}
                onClick={() => setDevice(id)}
                className={`px-3 py-1 first:rounded-l-md last:rounded-r-md ${device === id ? 'bg-indigo-600 text-white' : 'bg-white text-gray-700 hover:bg-gray-50'}`}
              >
                {DEVICES[id].label}
              </button>
            ))}
          </div>
        </div>
        <iframe
          key={device}
          ref={frame}
          title="Chat preview"
          // allow-forms: the widget's message and contact forms send through their submit
          // event, which a sandbox without it never fires; still no allow-same-origin
          sandbox="allow-scripts allow-forms"
          srcDoc={previewDocument(nonce)}
          width={shown.width}
          height={shown.height}
          className="rounded-lg border border-gray-300 bg-white"
        />
        <p className="mt-2 max-w-[440px] text-xs text-gray-500">Not saved until you press Save. The window opens at once here; on your website it opens when a visitor presses the button.</p>
      </div>
    </div>
  );
}
