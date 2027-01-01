'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Copy, Link2, Mail } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmRemove } from '@/components/ui/confirm-remove';
import { Form, FormError, FormField, FormItem } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { LoadFailed } from '@/components/ui/load-failed';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import type { DemoLinkState } from '@/types';
import { demoLinkUrl, suggestionsForm, suggestionsFormSchema, toSuggestionsRequest, type SuggestionsForm } from './demo-form';
import { useDemoLink, useDemoLinkOff, useMakeDemoLink, useSaveDemoSuggestions } from './use-demos';

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }) : 'not yet');

/**
 * The demo's link (docs/design/go-to-market.md → M3b): the prospect tries their own bot from a
 * link the operator emails. The secret is shown once when made; only its hash is kept, so a
 * lost link is replaced by a new one. Below: the questions offered on the page, the requests
 * from I want this and what was asked through the link.
 */
export function DemoLinkCard({ demoId }: { demoId: string }) {
  const state = useDemoLink(demoId);
  const make = useMakeDemoLink(demoId);
  const off = useDemoLinkOff(demoId);
  const [made, setMade] = useState<string | null>(null);

  const makeLink = () =>
    make.mutate(undefined, {
      onSuccess: ({ secret }) => setMade(demoLinkUrl(window.location.origin, secret)),
      onError: (error) => toast.error(error instanceof Error ? error.message : 'The link could not be made'),
    });
  const copy = (url: string) =>
    navigator.clipboard.writeText(url).then(
      () => toast.success('Link copied'),
      () => toast.error('The link could not be copied'),
    );

  if (state.isError && !state.data) return <LoadFailed message="The demo’s link could not be loaded" onRetry={() => void state.refetch()} />;
  if (!state.data) return <Skeleton className="h-64" aria-hidden="true" />;
  const { link } = state.data;
  return (
    <Card>
      <CardHeader>
        <CardTitle>Demo link</CardTitle>
        <CardDescription>
          A page where the prospect tries their own bot, for an email from your company address. It shows the chat in the shop’s look, what the bot read, three months free and I want this,
          which asks you (never hands over by itself). Answers count in the Demo plan’s messages.
        </CardDescription>
      </CardHeader>
      {made ? (
        <div className="grid gap-1.5">
          <Label htmlFor="demo-link-url">The link (shown only now)</Label>
          <div className="flex gap-2">
            <Input id="demo-link-url" readOnly value={made} className="font-mono text-xs" onFocus={(event) => event.currentTarget.select()} />
            <Button variant="outline" onClick={() => void copy(made)}>
              <Copy aria-hidden="true" />
              Copy
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">Only its fingerprint is kept: if you lose it, make a new one (this one then stops working).</p>
        </div>
      ) : link ? (
        <p className="text-sm">
          Made {when(link.createdAt)}. First opened {when(link.firstOpenedAt)}, last opened {when(link.lastOpenedAt)}.
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">No link yet.</p>
      )}
      <div className="flex flex-wrap gap-2">
        <Button variant={link ? 'outline' : 'default'} loading={make.isPending} onClick={makeLink}>
          <Link2 aria-hidden="true" />
          {link ? 'Make a new link' : 'Make link'}
        </Button>
        {link && (
          <ConfirmRemove
            label="Switch off"
            title="Switch the link off?"
            description="The page stops working for anyone who has the link. A new link can be made later."
            onConfirm={async () => {
              await off.mutateAsync();
              setMade(null);
            }}
            done="Link switched off"
            failed="The link could not be switched off"
          />
        )}
      </div>
      <SuggestionsFields key={state.data.suggestions.join('\n')} demoId={demoId} saved={state.data.suggestions} />
      <Requests interests={state.data.interests} />
      <Asked asked={state.data.asked} />
    </Card>
  );
}

function SuggestionsFields({ demoId, saved }: { demoId: string; saved: string[] }) {
  const save = useSaveDemoSuggestions(demoId);
  const form = useForm<SuggestionsForm>({ resolver: zodResolver(suggestionsFormSchema), defaultValues: suggestionsForm(saved) });
  const [error, setError] = useState('');
  return (
    <Form {...form}>
      <form
        noValidate
        className="flex flex-col gap-3"
        onSubmit={form.handleSubmit(async (values) => {
          setError('');
          try {
            await save.mutateAsync(toSuggestionsRequest(values));
            toast.success('Questions saved');
          } catch (err) {
            setError(err instanceof Error ? err.message : 'The questions could not be saved');
          }
        })}
      >
        <h3 className="text-sm font-semibold">Questions offered on the page</h3>
        <p className="text-sm text-muted-foreground">Up to four, under the greeting: pick ones Try it answers well.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {[0, 1, 2, 3].map((index) => (
            <FormField
              key={index}
              control={form.control}
              name={`questions.${index}`}
              render={({ field }) => (
                <FormItem label={`Question ${index + 1}`}>
                  <Input maxLength={80} {...field} />
                </FormItem>
              )}
            />
          ))}
        </div>
        {(error || form.formState.errors.questions?.message) && <FormError>{error || form.formState.errors.questions?.message}</FormError>}
        <div>
          <Button type="submit" variant="outline" loading={save.isPending}>
            Save questions
          </Button>
        </div>
      </form>
    </Form>
  );
}

function Requests({ interests }: { interests: DemoLinkState['interests'] }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">I want this</h3>
      {interests.length === 0 ? (
        <p className="text-sm text-muted-foreground">No requests yet. Each one is also emailed to you.</p>
      ) : (
        <ul className="divide-y divide-border rounded-lg border border-border">
          {interests.map((interest) => (
            <li key={interest.id} className="flex flex-col gap-1 px-3 py-2 text-sm">
              <span className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{interest.name}</span>
                <Badge tone="accent">{when(interest.createdAt)}</Badge>
              </span>
              <span className="flex flex-wrap gap-x-3">
                <a className="inline-flex items-center gap-1 text-accent-foreground underline-offset-4 hover:underline" href={`mailto:${interest.email}`}>
                  <Mail className="size-3.5" aria-hidden="true" />
                  {interest.email}
                </a>
                {interest.phone && <a className="text-accent-foreground underline-offset-4 hover:underline" href={`tel:${interest.phone}`}>{interest.phone}</a>}
              </span>
              {interest.message && <span className="whitespace-pre-wrap text-muted-foreground">{interest.message}</span>}
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-muted-foreground">Check the person is the shop’s owner before Hand over.</p>
    </section>
  );
}

function Asked({ asked }: { asked: DemoLinkState['asked'] }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-sm font-semibold">Asked through the link</h3>
      {asked.length === 0 ? (
        <p className="text-sm text-muted-foreground">Nothing yet.</p>
      ) : (
        <ul className="max-h-64 divide-y divide-border overflow-y-auto rounded-lg border border-border">
          {asked.map((message, index) => (
            <li key={`${message.conversationId}-${index}`} className="flex flex-col gap-0.5 px-3 py-2 text-sm sm:flex-row sm:justify-between sm:gap-3">
              <span className="min-w-0 break-words">{message.text}</span>
              <span className="shrink-0 text-xs text-muted-foreground">{when(message.createdAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
