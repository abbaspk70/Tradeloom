import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { MAX_CHAT_QUESTIONS, PrismaService, apiError } from '@app/shared';
import type { ChatQuestionResponse, SaveChatQuestionDto } from '@app/shared';
import type { ChatQuestion } from '@prisma/client';
import { questionFact } from './facts';

/**
 * The shop's own questions and answers (docs/design/chatbot.md § 10): what the bot
 * should know beyond the shop's records, such as drop-in or services without a price.
 * chat-service owns them, so each edit replaces its fact in the same transaction; a
 * rebuild writes them again with the rest.
 */
@Injectable()
export class ChatQuestionService {
  constructor(private readonly prisma: PrismaService) {}

  async list(tenantId: string): Promise<ChatQuestionResponse[]> {
    const rows = await this.prisma.chatQuestion.findMany({
      where: { tenantId },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    return rows.map(toResponse);
  }

  async create(
    tenantId: string,
    dto: SaveChatQuestionDto,
  ): Promise<ChatQuestionResponse> {
    const count = await this.prisma.chatQuestion.count({ where: { tenantId } });
    if (count >= MAX_CHAT_QUESTIONS) {
      throw new ConflictException(
        apiError('chatQuestionLimit', { max: MAX_CHAT_QUESTIONS }),
      );
    }
    const row = await this.prisma.$transaction(async (tx) => {
      const created = await tx.chatQuestion.create({
        data: { tenantId, question: dto.question, answer: dto.answer },
      });
      await tx.chatKnowledge.create({
        data: { ...questionFact(created), tenantId },
      });
      return created;
    });
    return toResponse(row);
  }

  async update(
    tenantId: string,
    id: string,
    dto: SaveChatQuestionDto,
  ): Promise<ChatQuestionResponse> {
    const row = await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.chatQuestion.updateMany({
        where: { id, tenantId },
        data: { question: dto.question, answer: dto.answer },
      });
      if (count === 0)
        throw new NotFoundException(apiError('chatQuestionNotFound'));
      const updated = await tx.chatQuestion.findFirstOrThrow({
        where: { id, tenantId },
      });
      await tx.chatKnowledge.deleteMany({
        where: { tenantId, sourceType: 'faq', sourceId: id },
      });
      await tx.chatKnowledge.create({
        data: { ...questionFact(updated), tenantId },
      });
      return updated;
    });
    return toResponse(row);
  }

  async delete(tenantId: string, id: string): Promise<{ success: true }> {
    await this.prisma.$transaction(async (tx) => {
      const { count } = await tx.chatQuestion.deleteMany({
        where: { id, tenantId },
      });
      if (count === 0)
        throw new NotFoundException(apiError('chatQuestionNotFound'));
      await tx.chatKnowledge.deleteMany({
        where: { tenantId, sourceType: 'faq', sourceId: id },
      });
    });
    return { success: true };
  }
}

function toResponse(row: ChatQuestion): ChatQuestionResponse {
  return {
    id: row.id,
    question: row.question,
    answer: row.answer,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
