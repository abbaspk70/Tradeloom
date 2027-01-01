'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'use-intl';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

// Where the line goes on each website builder (docs/design/chatbot.md → L4): the steps in the
// builder's own menus, so a shop can add the chat without a developer
const STEPS = {
  shopify: ['shopify.step1', 'shopify.step2', 'shopify.step3', 'shopify.step4', 'shopify.step5'],
  wordpress: ['wordpress.step1', 'wordpress.step2', 'wordpress.step3', 'wordpress.step4'],
  wix: ['wix.step1', 'wix.step2', 'wix.step3', 'wix.step4'],
  squarespace: ['squarespace.step1', 'squarespace.step2', 'squarespace.step3'],
  other: ['other.step1'],
} as const;
type Platform = keyof typeof STEPS;
const PLATFORMS = Object.keys(STEPS) as Platform[];

/** Step-by-step help for pasting the line, per website builder */
export function ChatInstallGuide() {
  const t = useTranslations('chat.install');
  const [platform, setPlatform] = useState<Platform | undefined>(undefined);
  const labelId = useId();
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('title')}</CardTitle>
        <CardDescription>{t('description')}</CardDescription>
      </CardHeader>
      <div className="flex flex-col gap-2">
        <Label id={labelId}>{t('platform')}</Label>
        <Select value={platform ?? ''} onValueChange={(value) => setPlatform(value as Platform)}>
          <SelectTrigger aria-labelledby={labelId} className="sm:w-60">
            <SelectValue placeholder={t('choose')} />
          </SelectTrigger>
          <SelectContent>
            {PLATFORMS.map((name) => (
              <SelectItem key={name} value={name}>
                {t(`${name}.name`)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      {platform && (
        <div className="flex flex-col gap-3">
          <ol aria-label={t('stepsFor', { platform: t(`${platform}.name`) })} className="flex list-decimal flex-col gap-2 pl-5 text-sm text-foreground">
            {STEPS[platform].map((step) => (
              <li key={step}>{t(step, { tag: '</body>' })}</li>
            ))}
          </ol>
          {platform !== 'other' && <p className="text-sm text-muted-foreground">{t(`${platform}.note`)}</p>}
          <p className="text-sm text-muted-foreground">{t('check')}</p>
        </div>
      )}
    </Card>
  );
}
