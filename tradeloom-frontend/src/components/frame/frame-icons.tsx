import {
  Building2,
  CircleHelp,
  CreditCard,
  FileText,
  Home,
  Inbox,
  Layers,
  type LucideIcon,
  MessageSquare,
  MessagesSquare,
  NotebookPen,
  Package,
  Plug,
  Presentation,
  Repeat,
  Settings,
  Store,
  UserPlus,
  Wrench,
} from 'lucide-react';
import type { MenuIcon } from '@/lib/menu';

export const MENU_ICONS: Record<MenuIcon, LucideIcon> = {
  home: Home,
  leads: Inbox,
  conversations: MessagesSquare,
  unanswered: CircleHelp,
  drafts: NotebookPen,
  chatbot: MessageSquare,
  services: Wrench,
  entities: Package,
  pages: FileText,
  tradeIn: Repeat,
  integrations: Plug,
  settings: Settings,
  signups: UserPlus,
  shops: Store,
  demos: Presentation,
  plans: Layers,
  billing: CreditCard,
};

export const OwnerIcon = Building2;
