'use client';

import { PASSWORD_MIN_LENGTH } from '@tradeloom/contracts';
import type { Control, FieldValues, Path } from 'react-hook-form';
import { useTranslations } from 'use-intl';
import { FormField, FormItem } from '@/components/ui/form';
import { Input } from '@/components/ui/input';

/** A new password and the same again, the length rule shown at the field (from the contract) */
export function NewPasswordFields<T extends FieldValues & { password: string; confirmPassword: string }>({
  control,
  passwordLabel,
  confirmLabel,
}: {
  control: Control<T>;
  passwordLabel: string;
  confirmLabel: string;
}) {
  const tc = useTranslations('common');
  return (
    <>
      <FormField
        control={control}
        name={'password' as Path<T>}
        render={({ field }) => (
          <FormItem label={passwordLabel} description={tc('passwordMinLength', { count: PASSWORD_MIN_LENGTH })}>
            <Input type="password" autoComplete="new-password" {...field} />
          </FormItem>
        )}
      />
      <FormField
        control={control}
        name={'confirmPassword' as Path<T>}
        render={({ field }) => (
          <FormItem label={confirmLabel}>
            <Input type="password" autoComplete="new-password" {...field} />
          </FormItem>
        )}
      />
    </>
  );
}
