'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { UI_LANGUAGES, UpdateProfileSchema } from '@tradeloom/contracts';
import { Download } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslations } from 'use-intl';
import { z } from 'zod';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Form, FormError, FormField, FormItem } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Separator } from '@/components/ui/separator';
import { ThemeSwitch } from '@/components/ui/theme-switch';
import { toast } from '@/components/ui/toast';
import { useAuth } from '@/contexts/AuthContext';
import { UI_LANGUAGE_NAMES, isUiLanguage } from '@/i18n/language';
import { switchUiLanguage } from '@/i18n/use-ui-language';
import { authApi } from '@/lib/api';
import { withContract } from '@/lib/form-contract';
import { useLeaveGuard } from '@/lib/use-leave-guard';
import type { User } from '@/types';
import { myDataFileName } from './my-data';

const BROWSER = 'browser';

/** The person's own name and email, checked by the contract the gateway uses */
const profileFormSchema = withContract(
  z.object({ firstName: z.string(), lastName: z.string(), email: z.string() }),
  UpdateProfileSchema,
  (form) => form,
);
type ProfileForm = z.infer<typeof profileFormSchema>;

/**
 * Settings → Profile: the person's name and email, the dashboard's language and look for them,
 * and their own data (docs/design/personal-data.md → A person's own data)
 */
export function ProfileTab() {
  const { user } = useAuth();
  if (!user) return null;
  return (
    <div className="flex max-w-2xl flex-col gap-6">
      <ProfileCard user={user} />
      <AppearanceCard current={user.language} />
      <MyDataCard user={user} />
    </div>
  );
}

function ProfileCard({ user }: { user: User }) {
  const t = useTranslations('profile');
  const { getToken, refreshUser } = useAuth();
  const form = useForm<ProfileForm>({
    resolver: zodResolver(profileFormSchema),
    defaultValues: { firstName: user.firstName, lastName: user.lastName, email: user.email },
  });
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  useLeaveGuard(form.formState.isDirty);

  const submit = form.handleSubmit(async (values) => {
    const token = getToken();
    if (!token) return;
    setError('');
    setSaving(true);
    try {
      const saved = await authApi.updateProfile(token, values);
      form.reset({ firstName: saved.firstName, lastName: saved.lastName, email: saved.email });
      // The menu's foot shows the name
      await refreshUser();
      toast.success(t('saved'));
    } catch (err) {
      setError(err instanceof Error ? err.message : t('saveFailed'));
    } finally {
      setSaving(false);
    }
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        <CardDescription>{t('text')}</CardDescription>
      </CardHeader>
      <Form {...form}>
        <form onSubmit={submit} noValidate className="flex flex-col gap-5">
          <div className="grid gap-5 sm:grid-cols-2">
            <FormField
              control={form.control}
              name="firstName"
              render={({ field }) => (
                <FormItem label={t('firstName')}>
                  <Input autoComplete="given-name" maxLength={100} {...field} />
                </FormItem>
              )}
            />
            <FormField
              control={form.control}
              name="lastName"
              render={({ field }) => (
                <FormItem label={t('lastName')}>
                  <Input autoComplete="family-name" maxLength={100} {...field} />
                </FormItem>
              )}
            />
          </div>
          <FormField
            control={form.control}
            name="email"
            render={({ field }) => (
              <FormItem label={t('email')} description={t('emailHint')}>
                <Input type="email" autoComplete="email" {...field} />
              </FormItem>
            )}
          />
          <FormError>{error}</FormError>
          <div className="flex flex-col-reverse gap-3 sm:flex-row sm:items-center sm:justify-end">
            {form.formState.isDirty && <p className="text-sm text-muted-foreground">{t('unsaved')}</p>}
            <Button type="submit" loading={saving}>
              {t('save')}
            </Button>
          </div>
        </form>
      </Form>
    </Card>
  );
}

/**
 * The dashboard's language for this person (docs/design/languages.md), on every device they
 * sign in on, saved at once; and its look, saved in this browser (dashboard-redesign.md →
 * Decisions 4)
 */
function AppearanceCard({ current }: { current: User['language'] }) {
  const t = useTranslations('profile');
  const tc = useTranslations('common');
  const { getToken } = useAuth();
  const [saving, setSaving] = useState(false);

  const choose = (value: string) => {
    const token = getToken();
    if (!token) return;
    const language = isUiLanguage(value) ? value : null;
    setSaving(true);
    authApi
      .updateProfile(token, { language })
      // The page loads again in the language chosen
      .then(() => switchUiLanguage(language))
      .catch((err: unknown) => {
        toast.error(err instanceof Error ? err.message : tc('unexpectedError'));
        setSaving(false);
      });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('appearanceTitle')}</CardTitle>
        <CardDescription>{t('appearanceText')}</CardDescription>
      </CardHeader>
      <div className="grid gap-1.5">
        <Label htmlFor="profile-language">{t('language')}</Label>
        <Select value={current ?? BROWSER} onValueChange={choose} disabled={saving}>
          <SelectTrigger id="profile-language" aria-describedby="profile-language-hint" className="sm:w-60">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={BROWSER}>{t('asBrowser')}</SelectItem>
            {UI_LANGUAGES.map((language) => (
              <SelectItem key={language} value={language} lang={language}>
                {UI_LANGUAGE_NAMES[language]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p id="profile-language-hint" className="text-xs text-muted-foreground">
          {t('languageText')}
        </p>
      </div>
      <div className="grid gap-1.5">
        <p className="text-sm font-medium">{t('theme')}</p>
        <ThemeSwitch className="w-fit max-w-full flex-wrap" />
        <p className="text-xs text-muted-foreground">{t('themeText')}</p>
      </div>
    </Card>
  );
}

/** Download what the dashboard keeps about you; delete your own account (not the owner's: it goes with the shop) */
function MyDataCard({ user }: { user: User }) {
  const t = useTranslations('settings.myData');
  const { getToken } = useAuth();
  const [downloading, setDownloading] = useState(false);
  const canDelete = !user.isOwner && user.role !== 'SUPER_ADMIN';

  const download = () => {
    const token = getToken();
    if (!token) return;
    setDownloading(true);
    authApi
      .myData(token)
      .then((data) => {
        const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
        const link = document.createElement('a');
        link.href = url;
        link.download = myDataFileName(data.exportedAt);
        link.click();
        // Released after the browser has started the download (at once can cancel it)
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      })
      .catch((err: unknown) => toast.error(err instanceof Error ? err.message : t('downloadFailed')))
      .finally(() => setDownloading(false));
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      <div className="flex flex-col gap-3 text-sm">
        <p className="text-muted-foreground">{t('downloadText')}</p>
        <Button variant="outline" className="w-fit" loading={downloading} onClick={download}>
          {!downloading && <Download aria-hidden="true" />}
          {t('download')}
        </Button>
      </div>
      <Separator />
      <div className="flex flex-col gap-3 text-sm">
        <h3 className="font-medium">{t('deleteTitle')}</h3>
        {user.isOwner ? (
          <p className="text-muted-foreground">{t('ownerText')}</p>
        ) : !canDelete ? (
          <p className="text-muted-foreground">{t('platformOwner')}</p>
        ) : (
          <>
            <p className="text-muted-foreground">{t('deleteText')}</p>
            <DeleteAccount />
          </>
        )}
      </div>
    </Card>
  );
}

/** Delete my account: asked in a question that needs the password; signed out when it is done */
function DeleteAccount() {
  const t = useTranslations('settings.myData');
  const tc = useTranslations('common');
  const { getToken, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState('');

  const remove = (event: React.FormEvent) => {
    event.preventDefault();
    const token = getToken();
    if (!token || !password) return;
    setDeleting(true);
    setError('');
    authApi
      .deleteMyAccount(token, password)
      .then(() => logout())
      .catch((err: unknown) => {
        setError(err instanceof Error ? err.message : t('deleteFailed'));
        setDeleting(false);
      });
  };

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (!next) {
          setPassword('');
          setError('');
        }
      }}
    >
      <AlertDialogTrigger asChild>
        <Button variant="outline" className="w-fit text-destructive">
          {t('deleteTitle')}
        </Button>
      </AlertDialogTrigger>
      <AlertDialogContent>
        <form onSubmit={remove} className="flex flex-col gap-4">
          <AlertDialogHeader>
            <AlertDialogTitle>{t('deleteQuestion')}</AlertDialogTitle>
            <AlertDialogDescription>{t('enterPassword')}</AlertDialogDescription>
          </AlertDialogHeader>
          <div className="grid gap-1.5">
            <Label htmlFor="delete-account-password">{tc('password')}</Label>
            <Input
              id="delete-account-password"
              type="password"
              autoComplete="current-password"
              value={password}
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? 'delete-account-error' : undefined}
              onChange={(event) => setPassword(event.target.value)}
            />
            {error && (
              <p id="delete-account-error" className="text-xs font-medium text-destructive">
                {error}
              </p>
            )}
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={deleting}>{tc('cancel')}</AlertDialogCancel>
            <Button type="submit" variant="destructive" loading={deleting} disabled={!password}>
              {t('deleteForGood')}
            </Button>
          </AlertDialogFooter>
        </form>
      </AlertDialogContent>
    </AlertDialog>
  );
}
