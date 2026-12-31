'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { CHAT_LAUNCHER_ICONS, MAX_CHAT_HIDDEN_PATHS, MAX_CHAT_SUGGESTIONS } from '@tradeloom/contracts';
import { useEffect, useRef, useState } from 'react';
import { useForm, useWatch, type Control } from 'react-hook-form';
import { useTranslations } from 'use-intl';
import { useNonce } from '@/contexts/NonceContext';
import { Button } from '@/components/ui/button';
import { FilterGroup, FilterGroupItem } from '@/components/ui/filter-group';
import { Form, FormError, FormField, FormItem } from '@/components/ui/form';
import { ImageField } from '@/components/ui/image-field';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { toast } from '@/components/ui/toast';
import { imageApi } from '@/lib/api';
import { useTenantApi } from '@/lib/query/use-tenant-api';
import { useLeaveGuard } from '@/lib/use-leave-guard';
import type { ChatSettings } from '@/types';
import { LAUNCHER_ICONS } from './chat-launcher-icons';
import { lookForm, lookFormSchema, lookFromForm, lookPreviewConfig, type LookForm } from './chat-look';
import { ChatSection } from './ChatSection';
import { useChatSettings, useSaveChatLook } from './use-chat';

// The real widget script in a sandboxed frame: its preview mode asks nothing of the API and takes
// the look from this window (public/chat-widget.js, data-preview). The srcdoc frame inherits this
// page's Content-Security-Policy, so the script carries the page's nonce. The striped background
// stands for the shop's own page, whatever the dashboard's theme.
function previewDocument(nonce: string | undefined): string {
  const nonceAttribute = nonce ? ` nonce="${nonce}"` : '';
  return (
    '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"></head>' +
    '<body style="margin:0;background:repeating-linear-gradient(45deg,#f8fafc,#f8fafc 12px,#f1f5f9 12px,#f1f5f9 24px);min-height:100vh">' +
    `<script src="/chat-widget.js" data-preview${nonceAttribute}></script></body></html>`
  );
}

// Labels: the messages chat.look.devices.<device>
const DEVICES = {
  computer: { width: 440, height: 680 },
  phone: { width: 360, height: 680 },
} as const;
type Device = keyof typeof DEVICES;

// The contract's limits, shown as the fields' maxLength
const MAX = { botName: 40, subtitle: 60, launcherLabel: 30, greeting: 300, suggestion: 80 };
const HEX_COLOUR = /^#[0-9a-fA-F]{6}$/;

/**
 * How the chat looks and greets on the shop's website (docs/design/chatbot.md § 5): name, the
 * line under it, logo, colour, the button, the greeting and suggested questions, the greeting
 * bubble and the pages without the chat, with the real widget as a live preview. Its own save
 * (PUT /chat/settings/look), so the Settings tab's fields are never overwritten.
 */
export function ChatLookTab() {
  const t = useTranslations('chat');
  const settings = useChatSettings();
  if (settings.isError && !settings.data) {
    return (
      <div role="alert" className="flex flex-wrap items-center gap-3 rounded-lg bg-destructive-soft px-4 py-3 text-sm text-destructive">
        {t('look.loadFailed')}
        <Button size="sm" variant="outline" onClick={() => void settings.refetch()}>
          {t('tryAgain')}
        </Button>
      </div>
    );
  }
  if (!settings.data) {
    return (
      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_440px]" aria-hidden="true">
        <Skeleton className="h-[40rem]" />
        <Skeleton className="h-[40rem]" />
      </div>
    );
  }
  return <LookEditor settings={settings.data} />;
}

function LookEditor({ settings }: { settings: ChatSettings }) {
  const t = useTranslations('chat.look');
  const { withToken } = useTenantApi();
  const form = useForm<LookForm>({ resolver: zodResolver(lookFormSchema), defaultValues: lookForm(settings) });
  const save = useSaveChatLook();
  const [error, setError] = useState('');
  const unsaved = form.formState.isDirty;
  useLeaveGuard(unsaved);
  const colour = useWatch({ control: form.control, name: 'color' });
  const swatch = HEX_COLOUR.test(colour) ? colour : settings.color;
  const uploadLogo = (file: File) => withToken((token) => imageApi.upload(token, 'chat', file))();
  // The contract's check of the whole list (each question once) is the array's own error
  const suggestionsError = form.formState.errors.suggestions?.message ?? form.formState.errors.suggestions?.root?.message;

  const submit = form.handleSubmit(async (values) => {
    setError('');
    try {
      const saved = await save.mutateAsync(lookFromForm(values));
      form.reset(lookForm(saved));
      toast.success(t('saved'));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('saveFailed'));
    }
  });

  return (
    <div className="grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_auto]">
      <Form {...form}>
        <form onSubmit={submit} noValidate className="flex max-w-2xl flex-col gap-6">
          <ChatSection title={t('sections.identity')} description={t('description')}>
            <FormField
              control={form.control}
              name="botName"
              render={({ field }) => (
                <FormItem label={t('botName')}>
                  <Input maxLength={MAX.botName} {...field} />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="subtitle"
              render={({ field }) => (
                <FormItem label={t('subtitle')} description={t('subtitleHint')} optional>
                  <Input maxLength={MAX.subtitle} {...field} />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="logoUrl"
              render={({ field }) => (
                <FormItem label={t('logo')} description={t('logoHint')} optional>
                  <ImageField value={field.value} onChange={field.onChange} onBlur={field.onBlur} upload={uploadLogo} copiesPasted={false} />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="color"
              render={({ field }) => (
                <FormItem label={t('colour')} description={t('colourHint')}>
                  <ColourInput {...field} swatch={swatch} pickLabel={t('pickColour')} />
                </FormItem>
              )}
            />
          </ChatSection>

          <ChatSection title={t('sections.button')} description={t('sections.buttonDescription')}>
            <FormField
              control={form.control}
              name="launcherLabel"
              render={({ field }) => (
                <FormItem label={t('launcherLabel')} description={t('launcherLabelHint')} optional>
                  <Input maxLength={MAX.launcherLabel} {...field} />
                </FormItem>
              )}
            />
            <LauncherIcons control={form.control} swatch={swatch} />
            <FormField
              control={form.control}
              name="position"
              render={({ field }) => (
                <FormItem label={t('corner')}>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger onBlur={field.onBlur} className="sm:w-60">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="right">{t('bottomRight')}</SelectItem>
                      <SelectItem value="left">{t('bottomLeft')}</SelectItem>
                    </SelectContent>
                  </Select>
                </FormItem>
              )}
            />
            <div className="flex flex-col gap-2">
              <div className="grid gap-4 sm:grid-cols-2">
                {(['sideMargin', 'bottomMargin'] as const).map((name) => (
                  <FormField
                    key={name}
                    control={form.control}
                    name={name}
                    render={({ field }) => (
                      <FormItem label={t(name)}>
                        <Input type="number" inputMode="numeric" min={0} max={200} {...field} />
                      </FormItem>
                    )}
                  />
                ))}
              </div>
              <p className="text-xs text-muted-foreground">{t('marginsHint')}</p>
            </div>
          </ChatSection>

          <ChatSection title={t('sections.greeting')} description={t('sections.greetingDescription')}>
            <FormField
              control={form.control}
              name="greeting"
              render={({ field }) => (
                <FormItem label={t('greeting')} description={t('greetingHint')}>
                  <Input maxLength={MAX.greeting} {...field} />
                </FormItem>
              )}
            />
            <fieldset className="flex flex-col gap-2" aria-describedby="look-suggestions-hint">
              <legend className="mb-1.5 text-sm font-medium">{t('suggestions')}</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {Array.from({ length: MAX_CHAT_SUGGESTIONS }, (_, index) => (
                  <FormField
                    key={index}
                    control={form.control}
                    name={`suggestions.${index}`}
                    render={({ field }) => (
                      <Input
                        aria-label={t('suggestionLabel', { number: index + 1 })}
                        aria-invalid={suggestionsError ? true : undefined}
                        maxLength={MAX.suggestion}
                        placeholder={t('suggestionPlaceholder', { number: index + 1 })}
                        {...field}
                      />
                    )}
                  />
                ))}
              </div>
              <p id="look-suggestions-hint" className="text-xs text-muted-foreground">
                {t('suggestionsHint', { max: MAX_CHAT_SUGGESTIONS })}
              </p>
              {suggestionsError && <p className="text-xs font-medium text-destructive">{suggestionsError}</p>}
            </fieldset>
            <FormField
              control={form.control}
              name="teaserDelay"
              render={({ field }) => (
                <FormItem label={t('teaserDelay')} description={t('teaserDelayHint')}>
                  <Input type="number" inputMode="numeric" min={0} max={60} className="sm:w-32" {...field} />
                </FormItem>
              )}
            />
          </ChatSection>

          <ChatSection title={t('sections.pages')}>
            <FormField
              control={form.control}
              name="hiddenPaths"
              render={({ field }) => (
                <FormItem label={t('hiddenPaths')} description={t('hiddenPathsHint', { max: MAX_CHAT_HIDDEN_PATHS })} optional>
                  <Textarea rows={3} spellCheck={false} className="font-mono" placeholder={'/checkout\n/account*'} {...field} />
                </FormItem>
              )}
            />
          </ChatSection>

          <FormError>{error}</FormError>
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
            {unsaved && <p className="text-sm text-muted-foreground">{t('unsaved')}</p>}
            <Button type="submit" loading={save.isPending}>
              {t('save')}
            </Button>
          </div>
        </form>
      </Form>
      <Preview control={form.control} settings={settings} />
    </div>
  );
}

/** The colour as typed (#rrggbb) with the browser's picker inside the field; FormItem's ids go to the typed field */
function ColourInput({ swatch, pickLabel, onChange, ...props }: Omit<React.ComponentProps<'input'>, 'onChange'> & { swatch: string; pickLabel: string; onChange: (value: string) => void }) {
  return (
    <div className="relative sm:w-48">
      <Input type="color" aria-label={pickLabel} value={swatch} onChange={(event) => onChange(event.target.value)} className="absolute top-1 left-1 h-7 w-9 cursor-pointer border-0 p-0" />
      <Input maxLength={7} spellCheck={false} className="pl-12 font-mono" onChange={(event) => onChange(event.target.value)} {...props} />
    </div>
  );
}

/** The chat button's icon: a few choices, each drawn in the chosen colour */
function LauncherIcons({ control, swatch }: { control: Control<LookForm>; swatch: string }) {
  const t = useTranslations('chat.look');
  return (
    <FormField
      control={control}
      name="launcherIcon"
      render={({ field }) => (
        <fieldset className="flex flex-col gap-2" aria-describedby="look-icon-hint">
          <legend className="mb-1.5 text-sm font-medium">{t('launcherIcon')}</legend>
          <RadioGroup value={field.value} onValueChange={field.onChange} className="flex flex-wrap gap-2">
            {CHAT_LAUNCHER_ICONS.map((icon) => (
              <Label
                key={icon}
                htmlFor={`look-icon-${icon}`}
                className="flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 font-normal has-data-[state=checked]:border-primary has-data-[state=checked]:bg-accent has-data-[state=checked]:font-medium has-focus-visible:ring-2 has-focus-visible:ring-ring"
              >
                <RadioGroupItem value={icon} id={`look-icon-${icon}`} className="sr-only" />
                <span aria-hidden="true" className="flex size-8 items-center justify-center rounded-full text-primary-foreground" style={{ background: swatch }}>
                  <svg viewBox="0 0 24 24" className="size-[18px] fill-current">
                    <path fillRule="evenodd" d={LAUNCHER_ICONS[icon].path} />
                  </svg>
                </span>
                {t(`icons.${icon}`)}
              </Label>
            ))}
          </RadioGroup>
          <p id="look-icon-hint" className="text-xs text-muted-foreground">
            {t('launcherIconHint')}
          </p>
        </fieldset>
      )}
    />
  );
}

/** The real widget, drawn with the form's look as it is edited, on a computer's or a phone's width */
function Preview({ control, settings }: { control: Control<LookForm>; settings: ChatSettings }) {
  const t = useTranslations('chat.look');
  const nonce = useNonce();
  const frame = useRef<HTMLIFrameElement>(null);
  const [device, setDevice] = useState<Device>('computer');
  const [ready, setReady] = useState(0);
  const look = useWatch({ control }) as LookForm;

  // The widget in the frame says when it is ready; it gets the look then and on every change
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.source === frame.current?.contentWindow && event.data?.type === 'chat-widget-preview-ready') setReady((count) => count + 1);
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  useEffect(() => {
    if (!ready) return;
    frame.current?.contentWindow?.postMessage({ type: 'chat-widget-preview', config: lookPreviewConfig(look, settings) }, '*');
  }, [look, settings, ready]);

  const shown = DEVICES[device];
  return (
    <section aria-labelledby="look-preview" className="flex flex-col gap-2 xl:sticky xl:top-4">
      <div className="flex items-center justify-between gap-3">
        <h2 id="look-preview" className="text-sm font-medium">
          {t('preview')}
        </h2>
        <FilterGroup label={t('previewOn')} value={device} onValueChange={(value) => setDevice(value as Device)}>
          {(Object.keys(DEVICES) as Device[]).map((id) => (
            <FilterGroupItem key={id} value={id}>
              {t(`devices.${id}`)}
            </FilterGroupItem>
          ))}
        </FilterGroup>
      </div>
      <iframe
        key={device}
        ref={frame}
        title={t('previewTitle')}
        // allow-forms: the widget's message and contact forms send through their submit event,
        // which a sandbox without it never fires; still no allow-same-origin
        sandbox="allow-scripts allow-forms"
        srcDoc={previewDocument(nonce)}
        width={shown.width}
        height={shown.height}
        className="max-w-full rounded-lg border border-border"
      />
      <p className="max-w-[440px] text-xs text-muted-foreground">{t('previewNote')}</p>
    </section>
  );
}
