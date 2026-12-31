'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { UI_LANGUAGES } from '@tradeloom/contracts';
import { CalendarCheck, Copy, MoreHorizontal, Pencil, Phone, Trash2 } from 'lucide-react';
import { useForm } from 'react-hook-form';
import { useLocale } from 'use-intl';
import { z } from 'zod';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Badge, type BadgeTone } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { Form, FormError, FormField, FormItem } from '@/components/ui/form';
import { ImageField } from '@/components/ui/image-field';
import { Input } from '@/components/ui/input';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle, SheetTrigger } from '@/components/ui/sheet';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { ThemeSwitch } from '@/components/ui/theme-switch';
import { toast } from '@/components/ui/toast';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { UI_LANGUAGE_NAMES } from '@/i18n/language';
import { switchUiLanguage } from '@/i18n/use-ui-language';

// The component gallery (docs/design/ui-rules.md → 1): every component of components/ui in
// its states, in light and dark, where components are reviewed and tested (e2e/gallery.spec.ts).
// The sample content is written here, in Swedish: this is a developer page, not a screen; the
// components' own words (Stäng, valfritt, …) follow the language.

const TONES: BadgeTone[] = ['neutral', 'accent', 'success', 'attention', 'destructive', 'booking'];

// Each check names its own message (on a screen a key of the messages, never Zod's default text)
const SampleFormSchema = z.object({
  name: z.string().trim().min(1, 'Skriv ditt namn'),
  email: z.email('Skriv en e-postadress, till exempel namn@exempel.se'),
  phone: z.string(),
  location: z.string().min(1, 'Välj en plats'),
  message: z.string().max(500, 'Högst 500 tecken'),
  logo: z.string(),
  consent: z.boolean().refine((value) => value, 'Godkänn villkoren för att fortsätta'),
  notify: z.boolean(),
});
type SampleForm = z.infer<typeof SampleFormSchema>;

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4" aria-labelledby={`section-${title}`}>
      <h2 id={`section-${title}`} className="text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

function SampleFormCard() {
  const form = useForm<SampleForm>({
    resolver: zodResolver(SampleFormSchema),
    defaultValues: { name: '', email: '', phone: '', location: '', message: '', logo: '', consent: false, notify: true },
  });
  const onSubmit = form.handleSubmit(
    () =>
      new Promise<void>((resolve) =>
        setTimeout(() => {
          toast.success('Ändringarna sparades');
          resolve();
        }, 600),
      ),
  );
  return (
    <Card className="max-w-2xl">
      <CardHeader>
        <CardTitle>Formulär</CardTitle>
        <CardDescription>Skicka tomt för att se felen under fälten.</CardDescription>
      </CardHeader>
      <Form {...form}>
        <form onSubmit={onSubmit} noValidate className="grid gap-4">
          <FormField control={form.control} name="name" render={({ field }) => <FormItem label="Namn"><Input autoComplete="name" {...field} /></FormItem>} />
          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem label="E-postadress" description="Hit skickas bekräftelsen.">
                <Input type="email" autoComplete="email" {...field} />
              </FormItem>
            )}
          />
          <FormField control={form.control} name="phone" render={({ field }) => <FormItem label="Telefon" optional><Input type="tel" placeholder="070-123 45 67" {...field} /></FormItem>} />
          <FormField
            control={form.control}
            name="location"
            render={({ field }) => (
              <FormItem label="Plats">
                <Select value={field.value} onValueChange={field.onChange}>
                  <SelectTrigger onBlur={field.onBlur}>
                    <SelectValue placeholder="Välj en plats" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="city">Butiken i city</SelectItem>
                    <SelectItem value="south">Butiken söder</SelectItem>
                  </SelectContent>
                </Select>
              </FormItem>
            )}
          />
          <FormField control={form.control} name="message" render={({ field }) => <FormItem label="Meddelande" optional><Textarea rows={3} {...field} /></FormItem>} />
          <FormField
            control={form.control}
            name="logo"
            render={({ field }) => (
              <FormItem label="Logotyp" description="Visas rund i chattens sidhuvud." optional>
                {/* The gallery's upload answers a sample address instead of sending the file */}
                <ImageField value={field.value} onChange={field.onChange} onBlur={field.onBlur} upload={() => new Promise((resolve) => setTimeout(() => resolve(`${window.location.origin}/globe.svg`), 600))} />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="consent"
            render={({ field }) => (
              <FormItem label="Jag godkänner villkoren" layout="inline">
                <Checkbox checked={field.value} onCheckedChange={(checked) => field.onChange(checked === true)} />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="notify"
            render={({ field }) => (
              <FormItem label="Mejla mig om nya förfrågningar" layout="inline">
                <Switch checked={field.value} onCheckedChange={field.onChange} />
              </FormItem>
            )}
          />
          <FormError>{form.formState.submitCount > 1 && !form.formState.isValid ? 'Kontrollera de markerade fälten' : null}</FormError>
          <CardFooter className="justify-end">
            <Button type="button" variant="outline" onClick={() => form.reset()}>
              Avbryt
            </Button>
            <Button type="submit" loading={form.formState.isSubmitting}>
              Spara ändringar
            </Button>
          </CardFooter>
        </form>
      </Form>
    </Card>
  );
}

export default function ComponentGalleryPage() {
  const locale = useLocale();
  return (
    <div className="min-h-dvh bg-background font-sans text-foreground">
      <main className="mx-auto flex max-w-5xl flex-col gap-10 p-4 md:p-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold">Komponenter</h1>
            <p className="text-sm text-muted-foreground">components/ui i alla lägen. Reglerna: docs/design/ui-rules.md.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <ThemeSwitch />
            {UI_LANGUAGES.map((language) => (
              <Button key={language} size="sm" variant={language === locale ? 'secondary' : 'ghost'} aria-pressed={language === locale} lang={language} onClick={() => switchUiLanguage(language)}>
                {UI_LANGUAGE_NAMES[language]}
              </Button>
            ))}
          </div>
        </header>

        <Section title="Typografi">
          <div className="flex flex-col gap-2">
            <p className="text-2xl font-semibold">Sidans rubrik</p>
            <p className="text-lg font-semibold">Avsnittets rubrik</p>
            <p className="text-sm">Brödtext i fält och tabeller.</p>
            <p className="text-sm font-medium">Etikett</p>
            <p className="text-xs text-muted-foreground">Hjälptext och datum, 31 dec 2026</p>
            <p className="text-3xl font-semibold tabular-nums">1 284</p>
            <a href="#section-Knappar" className="text-sm text-accent-foreground underline-offset-4 hover:underline">
              En länk
            </a>
          </div>
        </Section>

        <Section title="Knappar">
          <div className="flex flex-wrap items-center gap-2">
            <Button>Spara ändringar</Button>
            <Button variant="outline">Avbryt</Button>
            <Button variant="secondary">Förhandsvisa</Button>
            <Button variant="ghost">Visa fler</Button>
            <Button variant="link">Läs mer</Button>
            <Button variant="destructive">
              <Trash2 aria-hidden="true" /> Ta bort
            </Button>
            <Button loading>Sparar…</Button>
            <Button disabled>Inte tillgänglig</Button>
            <Button size="sm">Liten</Button>
            <Button size="lg">Stor</Button>
            <Button size="icon" variant="outline" aria-label="Kopiera">
              <Copy aria-hidden="true" />
            </Button>
          </div>
        </Section>

        <Section title="Fält">
          <SampleFormCard />
        </Section>

        <Section title="Statusar">
          <div className="flex flex-wrap gap-2">
            {TONES.map((tone) => (
              <Badge key={tone} tone={tone}>
                {tone === 'booking' && <CalendarCheck aria-hidden="true" />}
                {{ neutral: 'Stängd', accent: 'Kontaktad', success: 'Besvarad', attention: '3 nya', destructive: 'Misslyckades', booking: 'Vill boka' }[tone]}
              </Badge>
            ))}
          </div>
        </Section>

        <Section title="Kort och flikar">
          <Card>
            <Tabs defaultValue="services">
              <TabsList>
                <TabsTrigger value="services">Tjänster</TabsTrigger>
                <TabsTrigger value="types">Tjänstetyper</TabsTrigger>
                <TabsTrigger value="fields">Egna fält</TabsTrigger>
              </TabsList>
              <TabsContent value="services">
                <CardContent>Tjänsterna och deras priser.</CardContent>
              </TabsContent>
              <TabsContent value="types">
                <CardContent>Vilka sorters tjänster butiken erbjuder.</CardContent>
              </TabsContent>
              <TabsContent value="fields">
                <CardContent>Fält butiken själv har lagt till.</CardContent>
              </TabsContent>
            </Tabs>
          </Card>
        </Section>

        <Section title="Tabell">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Namn</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Pris</TableHead>
                <TableHead>
                  <span className="sr-only">Åtgärder</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {[
                ['Anna Svensson', 'attention', 'Ny', '1 495 kr'],
                ['Erik Lind', 'accent', 'Kontaktad', '895 kr'],
                ['Sara Holm', 'success', 'Klar', '2 190 kr'],
              ].map(([name, tone, status, price]) => (
                <TableRow key={name}>
                  <TableCell className="font-medium">{name}</TableCell>
                  <TableCell>
                    <Badge tone={tone as BadgeTone}>{status}</Badge>
                  </TableCell>
                  <TableCell className="text-right whitespace-nowrap tabular-nums">{price}</TableCell>
                  <TableCell className="w-10">
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button size="icon" variant="ghost" aria-label={`Åtgärder för ${name}`}>
                          <MoreHorizontal aria-hidden="true" />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent>
                        <DropdownMenuLabel>{name}</DropdownMenuLabel>
                        <DropdownMenuItem>
                          <Phone aria-hidden="true" /> Ring
                        </DropdownMenuItem>
                        <DropdownMenuItem>
                          <Pencil aria-hidden="true" /> Ändra
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem destructive>
                          <Trash2 aria-hidden="true" /> Ta bort
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Section>

        <Section title="Laddar">
          <Card aria-busy="true">
            <Skeleton className="h-5 w-40" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-2/3" />
          </Card>
        </Section>

        <Section title="Överlägg">
          <div className="flex flex-wrap gap-2">
            <Dialog>
              <DialogTrigger asChild>
                <Button variant="outline">Öppna dialog</Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>Bjud in en kollega</DialogTitle>
                  <DialogDescription>Hen får ett mejl med en länk.</DialogDescription>
                </DialogHeader>
                <Input aria-label="E-postadress" type="email" placeholder="namn@exempel.se" />
                <DialogFooter>
                  <Button>Skicka inbjudan</Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>

            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="outline">Ta bort …</Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Ta bort tjänsten?</AlertDialogTitle>
                  <AlertDialogDescription>Den försvinner från chatten och kan inte återställas.</AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Avbryt</AlertDialogCancel>
                  <AlertDialogAction destructive>Ta bort tjänsten</AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>

            <Sheet>
              <SheetTrigger asChild>
                <Button variant="outline">Öppna panel</Button>
              </SheetTrigger>
              <SheetContent>
                <SheetHeader>
                  <SheetTitle>Anna Svensson</SheetTitle>
                  <SheetDescription>Förfrågan från chatten, i dag 10:42</SheetDescription>
                </SheetHeader>
                <Separator />
                <p className="text-sm">Skärmbyte iPhone 13, vill boka på torsdag.</p>
                <SheetFooter>
                  <Button>Bekräfta bokning</Button>
                </SheetFooter>
              </SheetContent>
            </Sheet>

            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline">Öppna popover</Button>
              </PopoverTrigger>
              <PopoverContent>
                <p className="text-sm">Kort information intill det den gäller.</p>
              </PopoverContent>
            </Popover>

            <Tooltip>
              <TooltipTrigger asChild>
                <Button variant="outline">Håll över mig</Button>
              </TooltipTrigger>
              <TooltipContent>Aldrig den enda kopian av informationen</TooltipContent>
            </Tooltip>

            <Button variant="outline" onClick={() => toast.success('Inbjudan skickades')}>
              Visa avisering
            </Button>
            <Button variant="outline" onClick={() => toast.error('Inbjudan kunde inte skickas. Försök igen.')}>
              Visa fel
            </Button>
          </div>
        </Section>
      </main>
    </div>
  );
}
