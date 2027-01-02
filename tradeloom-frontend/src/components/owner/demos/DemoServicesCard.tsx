'use client';

import { Download, Tags, Upload } from 'lucide-react';
import { useState } from 'react';
import { useTranslations } from 'use-intl';
import { ChatSimpleServicesImportDialog } from '@/components/chat/ChatSimpleServicesImportDialog';
import { simplePrice } from '@/components/chat/chat-simple-service';
import { simpleServiceCsv } from '@/components/chat/simple-service-csv';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { LoadFailed } from '@/components/ui/load-failed';
import { Skeleton } from '@/components/ui/skeleton';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useLocaleTag } from '@/i18n/use-locale-tag';
import { downloadCSV, generateCSV } from '@/lib/csv';
import { useDemoServices, useImportDemoServices } from './use-demos';

/**
 * Prices the demo's website does not show in its pages (docs/design/go-to-market.md → M3,
 * option C: a booking app, a product's options): imported by CSV as the demo's own services,
 * the chat-only shops' import. They stay with the shop after the hand-over.
 */
export function DemoServicesCard({ demoId }: { demoId: string }) {
  const services = useDemoServices(demoId);
  const importer = useImportDemoServices(demoId);
  const [importing, setImporting] = useState(false);
  const list = services.data;
  // A demo's shop is Swedish: ';' and a decimal comma, as the import reads it back
  const exportCsv = () => {
    if (!list) return;
    const { headers, rows } = simpleServiceCsv(list, true);
    downloadCSV(generateCSV(headers, rows, ';'), 'demo-services.csv');
  };
  return (
    <Card>
      <CardHeader>
        <CardTitle>Prices</CardTitle>
        {list && (
          <div className="flex flex-wrap gap-2">
            {list.length > 0 && (
              <Button size="sm" variant="outline" onClick={exportCsv}>
                <Download aria-hidden="true" />
                Export CSV
              </Button>
            )}
            <Button size="sm" variant="outline" onClick={() => setImporting(true)}>
              <Upload aria-hidden="true" />
              Import CSV
            </Button>
          </div>
        )}
        <CardDescription>
          For prices the site shows only in a booking app or a product’s options, which the bot cannot read: import them as the demo’s own services (Service, Category, Price, Price to, From price, Time, Description, Link). The bot answers from them before the pages, and they stay with the shop after the hand-over.
        </CardDescription>
      </CardHeader>
      {services.isError && !list ? (
        <LoadFailed message="The prices could not be loaded" onRetry={() => void services.refetch()} />
      ) : !list ? (
        <Skeleton className="h-24" aria-hidden="true" />
      ) : list.length === 0 ? (
        <EmptyState icon={Tags} title="No prices imported">
          Only needed when the bot cannot find the site’s prices.
        </EmptyState>
      ) : (
        <ServiceTable services={list} />
      )}
      <ChatSimpleServicesImportDialog open={importing} onOpenChange={setImporting} importer={importer} />
    </Card>
  );
}

function ServiceTable({ services }: { services: NonNullable<ReturnType<typeof useDemoServices>['data']> }) {
  const t = useTranslations('chat.simpleServices');
  const locale = useLocaleTag();
  return (
    <div className="max-h-[28rem] overflow-y-auto">
      <Table aria-label={`Prices, ${services.length} services`}>
        <TableHeader>
          <TableRow>
            <TableHead>Service</TableHead>
            <TableHead className="text-right">Price</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {services.map((service) => {
            const price = simplePrice(service, locale);
            return (
              <TableRow key={service.id}>
                <TableCell>
                  {service.name}
                  {service.category && <span className="block text-xs text-muted-foreground">{service.category}</span>}
                </TableCell>
                <TableCell className="text-right whitespace-nowrap tabular-nums">{t(`priceText.${price.key}`, price.values)}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
