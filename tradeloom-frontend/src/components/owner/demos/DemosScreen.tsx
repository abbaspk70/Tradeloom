'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { DEMO_DAYS, MAX_ACTIVE_DEMOS } from '@tradeloom/contracts';
import { Plus, Presentation } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Page } from '@/components/frame/Page';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Form, FormError, FormField, FormItem } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { LoadFailed } from '@/components/ui/load-failed';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { toast } from '@/components/ui/toast';
import type { Demo } from '@/types';
import { NEW_DEMO_FORM, demoFormSchema, storeNote, toDemoRequest, type DemoForm } from './demo-form';
import { DemoStateBadge } from './DemoStateBadge';
import { useCreateDemo, useDemos } from './use-demos';

/**
 * The owner area's Demos (docs/design/go-to-market.md → M3): shops made from a prospect's website
 * to show them their own bot. The operator's only; English, as the rest of the owner area.
 */
export function DemosScreen() {
  const demos = useDemos();
  const [creating, setCreating] = useState(false);
  const list = demos.data;
  const full = (list?.length ?? 0) >= MAX_ACTIVE_DEMOS;

  return (
    <Page
      title="Demos"
      description={`A demo shop answers from a prospect's own website, so you can show them their bot. It is deleted after ${DEMO_DAYS} days unless you hand it over.`}
      actions={
        <Button onClick={() => setCreating(true)} disabled={!list || full}>
          <Plus aria-hidden="true" />
          New demo
        </Button>
      }
    >
      {full && <p className="text-sm text-muted-foreground">{`At most ${MAX_ACTIVE_DEMOS} demos at once: delete one to make another.`}</p>}
      <Card>
        {demos.isError && !list ? (
          <LoadFailed message="The demos could not be loaded" onRetry={() => void demos.refetch()} />
        ) : !list ? (
          <Skeleton className="h-48" aria-hidden="true" />
        ) : list.length === 0 ? (
          <EmptyState icon={Presentation} title="No demos yet">
            Enter a prospect’s website: its pages become the bot’s knowledge, and you can try it at once.
          </EmptyState>
        ) : (
          <DemoTable demos={list} />
        )}
      </Card>
      <Dialog open={creating} onOpenChange={setCreating}>
        <DialogContent>{creating && <NewDemoForm onCancel={() => setCreating(false)} />}</DialogContent>
      </Dialog>
    </Page>
  );
}

function DemoTable({ demos }: { demos: Demo[] }) {
  return (
    <Table>
      <TableHeader>
        <TableRow>
          <TableHead>Demo</TableHead>
          <TableHead>Website</TableHead>
          <TableHead>State</TableHead>
          <TableHead>Made</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {demos.map((demo) => (
          <TableRow key={demo.tenantId}>
            <TableCell className="font-medium">
              <Link href={`/owner/demos/${demo.tenantId}`} className="text-accent-foreground underline-offset-4 hover:underline">
                {demo.name}
              </Link>
            </TableCell>
            <TableCell className="text-muted-foreground">{demo.website.replace(/^https:\/\//, '')}</TableCell>
            <TableCell>
              <DemoStateBadge demo={demo} />
            </TableCell>
            <TableCell className="text-muted-foreground">{new Date(demo.createdAt).toLocaleDateString('en-GB')}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}

function NewDemoForm({ onCancel }: { onCancel: () => void }) {
  const router = useRouter();
  const form = useForm<DemoForm>({ resolver: zodResolver(demoFormSchema), defaultValues: NEW_DEMO_FORM });
  const create = useCreateDemo();
  const [error, setError] = useState('');

  const submit = form.handleSubmit(async (values) => {
    setError('');
    try {
      const { demo, site } = await create.mutateAsync(toDemoRequest(values));
      if (!site) toast.error('The demo was made, but its website could not be read. Try Read the site again.');
      else toast.success(`${site.fromSitemap ? `Demo made: reading ${site.added} pages from the sitemap` : 'Demo made: reading the home page (no sitemap found)'}${storeNote(site.store)}`);
      router.push(`/owner/demos/${demo.tenantId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The demo could not be made');
    }
  });

  return (
    <>
      <DialogHeader>
        <DialogTitle>New demo</DialogTitle>
        <DialogDescription>The website’s pages are read from its sitemap (or its home page alone) into the bot’s knowledge.</DialogDescription>
      </DialogHeader>
      <Form {...form}>
        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          <FormField
            control={form.control}
            name="website"
            render={({ field }) => (
              <FormItem label="Website" description="Its home page, starting with https://">
                <Input type="url" inputMode="url" autoComplete="off" maxLength={500} {...field} />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="name"
            render={({ field }) => (
              <FormItem label="Shop’s name" optional description="Empty: the website’s address">
                <Input autoComplete="off" maxLength={200} {...field} />
              </FormItem>
            )}
          />
          <FormError>{error}</FormError>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onCancel}>
              Cancel
            </Button>
            <Button type="submit" loading={create.isPending}>
              Make demo
            </Button>
          </DialogFooter>
        </form>
      </Form>
    </>
  );
}
