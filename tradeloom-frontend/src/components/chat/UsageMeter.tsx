import { cn } from '@/lib/cn';
import { usageLevel, usageShare, type UsageLevel } from './chat-usage';

// The bar's colour by how full the month is; the text beside it says the numbers, never colour alone
const FILL: Record<UsageLevel, string> = { normal: 'bg-primary', warning: 'bg-attention', full: 'bg-destructive' };

/** This month's answered messages against the allowance, as a bar (Chat → Settings and Usage) */
export function UsageMeter({ answered, allowance, label }: { answered: number; allowance: number; label: string }) {
  const { percent } = usageShare(answered, allowance);
  return (
    <div className="h-2 overflow-hidden rounded-full bg-muted" role="progressbar" aria-label={label} aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn('h-full rounded-full', FILL[usageLevel(percent)])} style={{ width: `${percent}%` }} />
    </div>
  );
}
