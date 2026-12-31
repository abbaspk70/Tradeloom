'use client';

import { Slot } from 'radix-ui';
import * as React from 'react';
import { Controller, FormProvider, useFormContext, useFormState, type ControllerProps, type FieldPath, type FieldValues } from 'react-hook-form';
import { useTranslations } from 'use-intl';
import { cn } from '@/lib/cn';
import { Label } from './label';

// One pattern for forms (docs/design/ui-rules.md → 5): a form schema of strings with
// toForm / toRequest beside it, useForm with zodResolver, and every field
//
//   <FormField control={form.control} name="email" render={({ field }) => (
//     <FormItem label={t('email')} description={t('emailHelp')}><Input {...field} /></FormItem>
//   )} />
//
// FormItem shows the label, joins the help text and the error to the field
// (aria-describedby, aria-invalid) and shows the field's error under it.
export const Form = FormProvider;

const FieldContext = React.createContext<{ name: string } | null>(null);

type ControlProps = { id: string; 'aria-describedby'?: string; 'aria-invalid'?: true };
const ControlContext = React.createContext<ControlProps | null>(null);

/** The field's ids for a control that is not FormItem's direct child (SelectTrigger inside Select) */
export function useFormControl(): ControlProps | null {
  return React.useContext(ControlContext);
}

export function FormField<TFieldValues extends FieldValues = FieldValues, TName extends FieldPath<TFieldValues> = FieldPath<TFieldValues>>(
  props: ControllerProps<TFieldValues, TName>,
) {
  return (
    <FieldContext.Provider value={{ name: props.name }}>
      <Controller {...props} />
    </FieldContext.Provider>
  );
}

interface FormItemProps {
  label: React.ReactNode;
  /** Help text under the field */
  description?: React.ReactNode;
  /** Adds "(valfritt)"; required fields are not starred */
  optional?: boolean;
  /** `inline`: a checkbox or switch with its label beside it */
  layout?: 'stacked' | 'inline';
  className?: string;
  /** The one control (Input, Textarea, SelectTrigger's Select, Checkbox, Switch) */
  children: React.ReactElement;
}

export function FormItem({ label, description, optional = false, layout = 'stacked', className, children }: FormItemProps) {
  const field = React.useContext(FieldContext);
  if (!field) throw new Error('FormItem is used inside a FormField');
  const { getFieldState } = useFormContext();
  const formState = useFormState({ name: field.name });
  const { error } = getFieldState(field.name, formState);
  const t = useTranslations('ui');
  const id = React.useId();
  const controlId = `${id}-control`;
  const descriptionId = `${id}-description`;
  const messageId = `${id}-message`;
  const describedBy = [description ? descriptionId : null, error?.message ? messageId : null].filter(Boolean).join(' ');

  const controlProps: ControlProps = { id: controlId, 'aria-describedby': describedBy || undefined, 'aria-invalid': error ? true : undefined };
  // A Select renders no element itself: its trigger takes the props from the context
  const control = (
    <ControlContext.Provider value={controlProps}>
      <Slot.Root {...controlProps}>{children}</Slot.Root>
    </ControlContext.Provider>
  );
  const labelElement = (
    <Label htmlFor={controlId}>
      {label}
      {optional && <span className="ml-1 font-normal text-muted-foreground">({t('optional')})</span>}
    </Label>
  );
  return (
    <div data-slot="form-item" className={cn('grid content-start gap-1.5 font-sans', className)}>
      {layout === 'inline' ? (
        <div className="flex items-center gap-2">
          {control}
          {labelElement}
        </div>
      ) : (
        <>
          {labelElement}
          {control}
        </>
      )}
      {description && (
        <p id={descriptionId} className="text-xs text-muted-foreground">
          {description}
        </p>
      )}
      {error?.message && (
        <p id={messageId} className="text-xs font-medium text-destructive">
          {error.message}
        </p>
      )}
    </div>
  );
}

/** An error about the whole form (an API error not about one field), above the buttons */
export function FormError({ className, children }: { className?: string; children?: React.ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className={cn('rounded-lg bg-destructive-soft px-3 py-2 font-sans text-sm text-destructive', className)}>
      {children}
    </p>
  );
}
