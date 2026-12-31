import type { ChatMonthStatistics, ChatSettingsResponse as ChatSettings } from '@tradeloom/contracts';

// The chat's fixtures shared by the screen tests (home, Chat), shaped by their contracts

/** A shop's chat settings as GET /chat/settings sends them: switched on, one website */
export const CHAT_SETTINGS: ChatSettings = {
  enabled: true,
  botName: 'Mobilfixarna',
  greeting: 'Hej! Vad kan jag hjälpa till med?',
  tone: 'friendly',
  language: 'sv',
  allowedOrigins: ['https://mobilfixarna.example'],
  handOffEmail: null,
  visitorCopy: true,
  weeklySummary: true,
  privacyUrl: null,
  serviceLink: null,
  tradeInLink: null,
  productPlatform: null,
  productStore: null,
  color: '#2f6f5e',
  subtitle: '',
  logoUrl: null,
  position: 'right',
  sideMargin: 20,
  bottomMargin: 20,
  launcherLabel: '',
  launcherIcon: 'robot',
  suggestions: [],
  teaserDelay: 0,
  hiddenPaths: [],
  conversationDays: 90,
};

/** One month of the chat's statistics, zeros unless given */
export const chatMonth = (value: string, numbers: Partial<Omit<ChatMonthStatistics, 'month'>> = {}): ChatMonthStatistics => ({
  month: value,
  answered: 0,
  conversations: 0,
  notAnswered: 0,
  handedOff: 0,
  overAllowance: 0,
  leads: 0,
  leadsContacted: 0,
  ...numbers,
});
