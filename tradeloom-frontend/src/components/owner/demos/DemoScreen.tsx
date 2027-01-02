'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, CalendarPlus, ExternalLink, FileText, Presentation, RefreshCw, Send } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { ChatTryTab } from '@/components/chat/ChatTryTab';
import { pageStatus, type PageStatus } from '@/components/chat/chat-web-page';
import { Page } from '@/components/frame/Page';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { ConfirmRemove } from '@/components/ui/confirm-remove';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Form, FormError, FormField, FormItem } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { LoadFailed } from '@/components/ui/load-failed';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Skeleton } from '@/components/ui/skeleton';
import { toast } from '@/components/ui/toast';
import { plansApi } from '@/lib/api';
import type { ChatWebPage, Demo } from '@/types';
import { handOverForm, handOverFormSchema, storeNote, toHandOverRequest, type HandOverForm } from './demo-form';
import { DemoLinkCard } from './DemoLinkCard';
import { DemoServicesCard } from './DemoServicesCard';
import { DemoStateBadge } from './DemoStateBadge';
import { useDeleteDemo, useDemoPages, useDemoTry, useDemos, useExtendDemo, useHandOverDemo, useReadDemoSite } from './use-demos';

const STATUS_TONES: Record<PageStatus['key'], BadgeTone> = { waiting: 'accent', failed: 'destructive', failedKept: 'attention', read: 'success', parts: 'success' };

/**
 * One demo (docs/design/go-to-market.md → M3): the pages its bot read from the prospect's
 * website, Try it on that bot, Hand over (invite the owner with a plan), Read the site again
 * and Delete.
 */
export function DemoScreen({ demoId }: { demoId: string }) {
  const demos = useDemos();
  const demo = demos.data?.find((item) => item.tenantId === demoId);

  if (demos.isError && !demos.data) {
    return <LoadFailed message="The demo could not be loaded" onRetry={() => void demos.refetch()} />;
  }
  if (!demos.data) return <Skeleton className="h-96" aria-hidden="true" />;
  if (!demo) {
    return (
      <EmptyState
        icon={Presentation}
        title="This demo is gone"
        action={
          <Button asChild variant="outline">
            <Link href="/owner/demos">Back to Demos</Link>
          </Button>
        }
      >
        It was deleted, or handed over and accepted: an accepted demo is a shop on the Shops screen.
      </EmptyState>
    );
  }
  return <DemoDetails demo={demo} />;
}

function DemoDetails({ demo }: { demo: Demo }) {
  const router = useRouter();
  const ask = useDemoTry(demo.tenantId);
  const remove = useDeleteDemo();
  const extend = useExtendDemo(demo.tenantId);
  const [handingOver, setHandingOver] = useState(false);
  const keep = () =>
    extend.mutate(undefined, {
      onSuccess: (kept) => toast.success(`Kept until ${new Date(kept.demoUntil).toLocaleDateString('en-GB', { dateStyle: 'medium' })}`),
      onError: (error) => toast.error(error instanceof Error ? error.message : 'The demo could not be kept longer'),
    });

  return (
    <Page
      title={demo.name}
      description={
        <span className="flex flex-wrap items-center gap-2">
          <a href={demo.website} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-accent-foreground underline-offset-4 hover:underline">
            {demo.website.replace(/^https:\/\//, '')}
            <ExternalLink className="size-3.5" aria-hidden="true" />
            <span className="sr-only">(opens in a new tab)</span>
          </a>
          <DemoStateBadge demo={demo} />
        </span>
      }
      actions={
        <div className="flex flex-wrap gap-2">
          {/* A demo whose link waits to be sent: 30 days from today, never more */}
          <Button variant="outline" loading={extend.isPending} onClick={keep}>
            <CalendarPlus aria-hidden="true" />
            Keep 30 days from today
          </Button>
          <Button onClick={() => setHandingOver(true)}>
            <Send aria-hidden="true" />
            {demo.handOver ? 'Hand over again' : 'Hand over'}
          </Button>
        </div>
      }
    >
      <div>
        <Button asChild variant="ghost" size="sm">
          <Link href="/owner/demos">
            <ArrowLeft aria-hidden="true" />
            Demos
          </Link>
        </Button>
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ChatTryTab ask={ask} />
        <DemoPagesCard demoId={demo.tenantId} />
      </div>
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <DemoServicesCard demoId={demo.tenantId} />
        <DemoLinkCard demoId={demo.tenantId} />
      </div>
      <Card className="max-w-3xl">
        <CardHeader>
          <CardTitle>Delete the demo</CardTitle>
          <CardDescription>The shop goes with everything its bot read and every Try it conversation. An open hand-over stops working.</CardDescription>
        </CardHeader>
        <div>
          <ConfirmRemove
            label="Delete demo"
            title={`Delete ${demo.name}?`}
            description="The demo shop, its pages and its conversations are deleted. This cannot be undone."
            onConfirm={async () => {
              await remove.mutateAsync(demo.tenantId);
              router.push('/owner/demos');
            }}
            done="Demo deleted"
            failed="The demo could not be deleted"
          />
        </div>
      </Card>
      <Dialog open={handingOver} onOpenChange={setHandingOver}>
        <DialogContent>{handingOver && <HandOverForm demo={demo} onDone={() => setHandingOver(false)} />}</DialogContent>
      </Dialog>
    </Page>
  );
}

function DemoPagesCard({ demoId }: { demoId: string }) {
  const pages = useDemoPages(demoId);
  const readSite = useReadDemoSite(demoId);
  const list = pages.data;
  return (
    <Card>
      <CardHeader>
        <CardTitle>What the bot read</CardTitle>
        <Button
          size="sm"
          variant="outline"
          loading={readSite.isPending}
          onClick={() =>
            readSite.mutate(undefined, {
              onSuccess: (read) => toast.success(`${!read.added ? 'No new pages' : read.fromSitemap ? `Reading ${read.added} new pages from the sitemap` : 'Reading the home page'}${storeNote(read.store)}`),
              onError: (error) => toast.error(error instanceof Error ? error.message : 'The site could not be read'),
            })
          }
        >
          <RefreshCw aria-hidden="true" />
          Read the site again
        </Button>
        <CardDescription>The shop’s own pages from the website’s sitemap, or its home page; product, cart and account pages are left out. For a Shopify or WooCommerce store the bot searches its products live.</CardDescription>
      </CardHeader>
      {pages.isError && !list ? (
        <LoadFailed message="The pages could not be loaded" onRetry={() => void pages.refetch()} />
      ) : !list ? (
        <Skeleton className="h-48" aria-hidden="true" />
      ) : list.length === 0 ? (
        <EmptyState icon={FileText} title="No pages yet">Read the site again: its sitemap or home page could not be read.</EmptyState>
      ) : (
        <ul className="max-h-[28rem] divide-y divide-border overflow-y-auto rounded-lg border border-border">
          {list.map((page) => (
            <li key={page.id} className="flex flex-col gap-1 px-3 py-2 text-sm sm:flex-row sm:items-center sm:justify-between">
              <span className="min-w-0 truncate" title={page.url}>
                {page.title || page.url}
              </span>
              <PageStatusBadge page={page} />
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function PageStatusBadge({ page }: { page: ChatWebPage }) {
  const status = pageStatus(page);
  const parts = (count: number) => (count === 1 ? '1 part' : `${count} parts`);
  const text = (() => {
    switch (status.key) {
      case 'waiting':
        return 'Waiting to be read…';
      case 'failed':
        return `Not read: ${status.error ?? 'unknown reason'}`;
      case 'failedKept':
        return `Not read again: ${status.error ?? 'unknown reason'}`;
      case 'read':
      case 'parts':
        return `Read: ${parts(status.parts)}`;
    }
  })();
  return (
    <Badge tone={STATUS_TONES[status.key]} className="shrink-0 whitespace-normal">
      {text}
    </Badge>
  );
}

function HandOverForm({ demo, onDone }: { demo: Demo; onDone: () => void }) {
  const plans = useQuery({ queryKey: ['plans', 'offered'], queryFn: plansApi.getOffered });
  const firstPlan = plans.data?.[0]?.key ?? '';
  const handOver = useHandOverDemo(demo.tenantId);
  const [error, setError] = useState('');

  if (plans.isError) return <LoadFailed message="The plans could not be loaded" onRetry={() => void plans.refetch()} />;
  if (!plans.data) return <Skeleton className="h-72" aria-hidden="true" />;
  return <HandOverFields demo={demo} plans={plans.data} defaultPlan={firstPlan} pending={handOver.isPending} error={error} onCancel={onDone} onSubmit={async (values) => {
    setError('');
    try {
      await handOver.mutateAsync(toHandOverRequest(values));
      toast.success(`Invitation sent to ${values.email.trim()}`);
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The demo could not be handed over');
    }
  }} />;
}

interface HandOverFieldsProps {
  demo: Demo;
  plans: { key: string; name: string }[];
  defaultPlan: string;
  pending: boolean;
  error: string;
  onCancel: () => void;
  onSubmit: (values: HandOverForm) => Promise<void>;
}

function HandOverFields({ demo, plans, defaultPlan, pending, error, onCancel, onSubmit }: HandOverFieldsProps) {
  const form = useForm<HandOverForm>({ resolver: zodResolver(handOverFormSchema), defaultValues: handOverForm(defaultPlan) });
  return (
    <>
      <DialogHeader>
        <DialogTitle>{`Hand over ${demo.name}`}</DialogTitle>
        <DialogDescription>
          The owner gets an invitation to the shop as its admin. When they accept, it stops being a demo and the plan starts, with its trial while payments are on.
          {demo.handOver && ` The invitation to ${demo.handOver.email} is replaced.`}
        </DialogDescription>
      </DialogHeader>
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} noValidate className="flex flex-col gap-5">
          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem label="Owner’s email">
                <Input type="email" autoComplete="off" maxLength={200} {...field} />
              </FormItem>
            )}
          />
          <div className="grid gap-5 sm:grid-cols-2">
            <FormField
              control={form.control}
              name="firstName"
              render={({ field }) => (
                <FormItem label="First name">
                  <Input autoComplete="off" maxLength={100} {...field} />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="lastName"
              render={({ field }) => (
                <FormItem label="Last name">
                  <Input autoComplete="off" maxLength={100} {...field} />
                </FormItem>
              )}
            />
          </div>
          <FormField
            control={form.control}
            name="plan"
            render={({ field }) => (
              <FormItem label="Plan" description="One the signup page offers">
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger>
                    <SelectValue placeholder="Choose a plan" />
                  </SelectTrigger>
                  <SelectContent>
                    {plans.map((plan) => (
                      <SelectItem key={plan.key} value={plan.key}>
                        {plan.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </FormItem>
            )}
          />
          <FormError>{error}</FormError>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel}>
              Cancel
            </Button>
            <Button type="submit" loading={pending}>
              Send invitation
            </Button>
          </DialogFooter>
        </form>
      </Form>
    </>
  );
}
