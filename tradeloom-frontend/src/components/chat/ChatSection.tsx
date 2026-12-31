import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

/** One group of a Chatbot tab's form: a card with its heading and what the group is for */
export function ChatSection({ title, description, children }: { title: string; description?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription>{description}</CardDescription>}
      </CardHeader>
      <div className="flex flex-col gap-5">{children}</div>
    </Card>
  );
}
