'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { CHAT_MESSAGE_MAX_LENGTH, DEFAULT_CURRENCY } from '@tradeloom/contracts';
import { CheckCircle2, RotateCcw, SendHorizontal } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslations } from 'use-intl';
import { AuthNotice } from '@/components/auth/AuthCard';
import { BotReply } from '@/components/chat/BotReply';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Form, FormError, FormField, FormItem } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Textarea } from '@/components/ui/textarea';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';
import { formatAmount } from '@/lib/plan-prices';
import type { DemoLinkPage } from '@/types';
import { EMPTY_INTEREST, FREE_MONTHS, interestFormSchema, lowestMonthly, toInterestRequest, type InterestForm } from './demo-link';
import { useDemoInterest, useDemoLinkAsk, useDemoLinkPage, useDemoSecret, useOfferedPlans } from './use-demo-link';

/**
 * A demo's page (docs/design/go-to-market.md → M3b), from a link the operator emails: the
 * prospect asks their own bot, in their shop's look, sees what it read and what it costs, and
 * asks for it (I want this, which reaches the operator; never a hand-over by itself).
 */
export function DemoLinkScreen() {
  const t = useTranslations('demoLink');
  const secret = useDemoSecret();
  const page = useDemoLinkPage(secret);

  if (secret === null) {
    return (
      <AuthNotice tone="info" title={t('noLink')}>
        <p>{t('noLinkText')}</p>
      </AuthNotice>
    );
  }
  if (page.isError) {
    const gone = page.error instanceof ApiError && page.error.code === 'demoLinkNotFound';
    return (
      <AuthNotice tone="error" title={gone ? t('gone') : t('failed')}>
        <p>{gone ? t('goneText') : page.error.message}</p>
      </AuthNotice>
    );
  }
  if (!secret || !page.data) {
    return (
      <div className="grid w-full max-w-5xl gap-4" role="status" aria-label={t('loading')}>
        <Skeleton className="h-16" />
        <Skeleton className="h-96" />
      </div>
    );
  }
  return <DemoPage secret={secret} page={page.data} />;
}

function DemoPage({ secret, page }: { secret: string; page: DemoLinkPage }) {
  const t = useTranslations('demoLink');
  return (
    <div className="flex w-full min-w-0 max-w-5xl flex-col gap-6">
      <div className="flex min-w-0 flex-col gap-2">
        <h1 className="text-3xl font-semibold tracking-tight [overflow-wrap:anywhere]">{t('title', { shop: page.shopName })}</h1>
        <p className="max-w-prose text-muted-foreground">{t('intro', { shop: page.shopName })}</p>
        <p className="text-sm text-muted-foreground">{t('fromBrand')}</p>
      </div>
      <div className="grid min-w-0 grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <DemoChat secret={secret} page={page} />
        <div className="flex min-w-0 flex-col gap-6">
          <OfferCard secret={secret} sent={page.interestSent} />
          <HowCard />
          <ReadCard page={page} />
        </div>
      </div>
    </div>
  );
}

interface Line {
  kind: 'visitor' | 'bot' | 'note' | 'error';
  text: string;
}

/** The chat as the widget would show it on the shop's website: its name, logo, colour and greeting */
function DemoChat({ secret, page }: { secret: string; page: DemoLinkPage }) {
  const t = useTranslations('demoLink.chat');
  // Empty while the demo keeps the widget's defaults
  const botName = page.botName || t('botName');
  const greeting = page.greeting || t('greeting');
  const ask = useDemoLinkAsk(secret);
  const [lines, setLines] = useState<Line[]>([]);
  const [conversationId, setConversationId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const logRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    logRef.current?.scrollTo({ top: logRef.current.scrollHeight });
  }, [lines, ask.isPending]);

  const send = (typed: string) => {
    const text = typed.trim();
    if (!text || ask.isPending) return;
    setMessage('');
    setLines((current) => [...current, { kind: 'visitor', text }]);
    ask.mutate(
      { message: text, conversationId },
      {
        onSuccess: (reply) => {
          setConversationId(reply.conversationId);
          const added: Line[] = [];
          if (reply.reply) added.push({ kind: 'bot', text: reply.reply });
          if (reply.limit === 'conversation') added.push({ kind: 'note', text: t('conversationLimit') });
          if (reply.limit === 'allowance') added.push({ kind: 'note', text: t('allowanceUsed') });
          if (reply.handOff) added.push({ kind: 'note', text: t('formShown') });
          setLines((current) => [...current, ...added]);
        },
        onError: (error) => setLines((current) => [...current, { kind: 'error', text: error instanceof Error ? error.message : t('failed') }]),
      },
    );
  };

  const restart = () => {
    setLines([]);
    setConversationId(null);
  };

  return (
    <Card className="min-w-0 gap-0 overflow-hidden border-t-4 p-0" style={{ borderTopColor: page.color }}>
      <div className="flex items-center gap-3 border-b border-border px-4 py-3">
        {page.logoUrl && <img src={page.logoUrl} alt="" className="size-9 rounded-full object-cover" />}
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{botName}</p>
          {page.subtitle && <p className="truncate text-sm text-muted-foreground">{page.subtitle}</p>}
        </div>
        <Button variant="ghost" size="sm" onClick={restart} disabled={ask.isPending || lines.length === 0}>
          <RotateCcw aria-hidden="true" />
          {t('newConversation')}
        </Button>
      </div>
      <div ref={logRef} role="log" aria-live="polite" aria-label={t('label', { bot: botName })} className="h-[26rem] overflow-y-auto bg-muted p-4">
        <ol className="flex flex-col gap-2">
          <li className="max-w-[85%] rounded-lg border border-border bg-card px-3 py-2 text-sm text-card-foreground">
            <BotReply text={greeting} />
          </li>
          {lines.map((line, index) => (
            <li
              key={index}
              className={cn(
                line.kind === 'visitor' && 'ml-auto max-w-[85%] rounded-lg bg-primary px-3 py-2 text-sm whitespace-pre-wrap text-primary-foreground',
                line.kind === 'bot' && 'max-w-[85%] rounded-lg border border-border bg-card px-3 py-2 text-sm text-card-foreground',
                line.kind === 'note' && 'text-center text-xs text-muted-foreground',
                line.kind === 'error' && 'text-center text-xs font-medium text-destructive',
              )}
            >
              {line.kind === 'bot' ? <BotReply text={line.text} /> : line.text}
            </li>
          ))}
          {ask.isPending && <li className="text-sm text-muted-foreground italic">{t('writing')}</li>}
        </ol>
      </div>
      {lines.length === 0 && page.suggestions.length > 0 && (
        <div className="flex flex-wrap gap-2 border-t border-border px-4 py-3">
          {page.suggestions.map((suggestion) => (
            <Button key={suggestion} variant="outline" size="sm" onClick={() => send(suggestion)}>
              {suggestion}
            </Button>
          ))}
        </div>
      )}
      <form
        className="flex gap-2 border-t border-border p-3"
        onSubmit={(event) => {
          event.preventDefault();
          send(message);
        }}
      >
        <Input value={message} maxLength={CHAT_MESSAGE_MAX_LENGTH} placeholder={t('placeholder')} aria-label={t('message')} onChange={(event) => setMessage(event.target.value)} />
        <Button type="submit" disabled={ask.isPending || !message.trim()}>
          <SendHorizontal aria-hidden="true" />
          {t('send')}
        </Button>
      </form>
    </Card>
  );
}

/** Three months free, then the cheapest offered plan's price (from the API) */
function OfferCard({ secret, sent }: { secret: string; sent: boolean }) {
  const t = useTranslations('demoLink.offer');
  const localeTag = useLocaleTag();
  const plans = useOfferedPlans();
  const [open, setOpen] = useState(false);
  const lowest = plans.data ? lowestMonthly(plans.data, DEFAULT_CURRENCY) : null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        <CardDescription>
          {lowest
            ? t('text', { months: FREE_MONTHS, price: formatAmount(lowest.amount, DEFAULT_CURRENCY, localeTag), plan: lowest.plan })
            : t('textNoPrice', { months: FREE_MONTHS })}
        </CardDescription>
      </CardHeader>
      {sent ? (
        <p className="flex items-center gap-2 text-sm font-medium text-success">
          <CheckCircle2 className="size-4" aria-hidden="true" />
          {t('sent')}
        </p>
      ) : (
        <div>
          <Button onClick={() => setOpen(true)}>{t('want')}</Button>
        </div>
      )}
      <InterestDialog secret={secret} open={open} onOpenChange={setOpen} />
    </Card>
  );
}

function InterestDialog({ secret, open, onOpenChange }: { secret: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useTranslations('demoLink.interest');
  const send = useDemoInterest(secret);
  const form = useForm<InterestForm>({ resolver: zodResolver(interestFormSchema(secret)), defaultValues: EMPTY_INTEREST });
  const [error, setError] = useState('');
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t('description')}</DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form
            noValidate
            className="flex flex-col gap-4"
            onSubmit={form.handleSubmit(async (values) => {
              setError('');
              try {
                await send.mutateAsync(toInterestRequest(secret, values));
                onOpenChange(false);
              } catch (err) {
                setError(err instanceof Error ? err.message : t('failed'));
              }
            })}
          >
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem label={t('name')}>
                  <Input autoComplete="name" maxLength={100} {...field} />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="email"
              render={({ field }) => (
                <FormItem label={t('email')}>
                  <Input type="email" autoComplete="email" {...field} />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="phone"
              render={({ field }) => (
                <FormItem label={t('phone')} optional>
                  <Input type="tel" autoComplete="tel" {...field} />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="message"
              render={({ field }) => (
                <FormItem label={t('message')} optional>
                  <Textarea rows={3} maxLength={1000} {...field} />
                </FormItem>
              )}
            />
            <FormError>{error}</FormError>
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
                {t('cancel')}
              </Button>
              <Button type="submit" loading={send.isPending}>
                {t('send')}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}

function HowCard() {
  const t = useTranslations('demoLink.how');
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
      </CardHeader>
      <ul className="flex list-disc flex-col gap-1.5 pl-5 text-sm">
        <li>{t('always')}</li>
        <li>{t('unknown')}</li>
        <li>{t('overview')}</li>
      </ul>
    </Card>
  );
}

/** A page's address as a reader writes it: the path, decoded ("bärbara", not "b%C3%A4rbara") */
function pagePath(url: string): string {
  const path = new URL(url).pathname;
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

function ReadCard({ page }: { page: DemoLinkPage }) {
  const t = useTranslations('demoLink.read');
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        <CardDescription>{t('text', { count: page.pages.length })}</CardDescription>
      </CardHeader>
      {page.pages.length > 0 && (
        <ul className="flex max-h-56 min-w-0 flex-col gap-1 overflow-y-auto text-sm">
          {page.pages.map((read) => (
            <li key={read.url} className="min-w-0 truncate">
              <a href={read.url} target="_blank" rel="noopener noreferrer" className="text-accent-foreground underline-offset-4 hover:underline">
                {read.title || pagePath(read.url)}
              </a>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
