import type { PrismaService, ChatConversationMessage } from '@app/shared';

// A conversation has at most CHAT_CONVERSATION_MAX_MESSAGES visitor messages and as many
// answers; this bounds the read if that limit ever grows
const CONVERSATION_MESSAGES = 100;

/** A conversation's messages as the shop's screens show them, oldest first */
export async function conversationMessages(
  prisma: PrismaService,
  tenantId: string,
  conversationId: string,
): Promise<ChatConversationMessage[]> {
  const messages = await prisma.chatMessage.findMany({
    where: { tenantId, conversationId },
    orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    take: CONVERSATION_MESSAGES,
    select: {
      id: true,
      role: true,
      text: true,
      notAnswered: true,
      feedback: true,
      createdAt: true,
    },
  });
  return messages.map((message) => ({
    ...message,
    createdAt: message.createdAt.toISOString(),
  }));
}
