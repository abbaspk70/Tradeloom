import { CheckCircle2, CircleAlert, Info } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { cn } from '@/lib/cn';

/** One page before sign-in: its heading and short text, then the form */
export function AuthCard({
  title,
  description,
  wide = false,
  children,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Signup's plan cards need more room */
  wide?: boolean;
  children: React.ReactNode;
}) {
  return (
    <Card className={cn('h-fit w-full gap-6 p-6 sm:p-8', wide ? 'max-w-2xl' : 'max-w-md')}>
      <div className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {description && <div className="text-sm text-muted-foreground">{description}</div>}
      </div>
      {children}
    </Card>
  );
}

const NOTICE_ICONS = {
  success: { Icon: CheckCircle2, className: 'bg-success-soft text-success' },
  error: { Icon: CircleAlert, className: 'bg-destructive-soft text-destructive' },
  info: { Icon: Info, className: 'bg-accent text-accent-foreground' },
} as const;

/** A result in place of a form (the link is sent, the link is used up): what happened and what to do next */
export function AuthNotice({ tone, title, children, actions }: { tone: keyof typeof NOTICE_ICONS; title: React.ReactNode; children?: React.ReactNode; actions?: React.ReactNode }) {
  const { Icon, className } = NOTICE_ICONS[tone];
  return (
    <Card className="h-fit w-full max-w-md items-start gap-4 p-6 sm:p-8">
      <span className={cn('flex size-10 items-center justify-center rounded-full', className)} aria-hidden="true">
        <Icon className="size-5" />
      </span>
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {children && <div className="flex flex-col gap-2 text-sm text-muted-foreground">{children}</div>}
      {actions && <div className="flex w-full flex-col gap-3">{actions}</div>}
    </Card>
  );
}

/** The quiet link under a form (back to sign in, sign up instead) */
export function AuthFootnote({ children }: { children: React.ReactNode }) {
  return <p className="text-center text-sm text-muted-foreground">{children}</p>;
}
