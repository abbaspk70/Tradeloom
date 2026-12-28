import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '@app/shared';
import type { DeleteAccountDto, MyDataResponse } from '@app/shared';

// What the export says it leaves out, so a person reading it knows where the rest is
const MY_DATA_NOTES = [
  'Your password is kept only as a one-way hash and is not included.',
  "The shop's own records (its catalogue, pages, chat conversations, leads and trade-in requests) belong to the shop, not to you; your name is not stored with them, only your user id where you changed or approved something.",
  'Tradeloom keeps no copy of the emails sent to you, only that one was sent.',
];

/**
 * A person's own data (docs/design/personal-data.md → A person's own data): the export of what
 * Tradeloom keeps about them, and deleting their own account. Tradeloom decides about this data
 * (controller); the shop's customers' data is the shop's to answer for.
 */
@Injectable()
export class MyAccountService {
  private readonly logger = new Logger(MyAccountService.name);

  constructor(private readonly prisma: PrismaService) {}

  async exportData(tenantId: string, userId: string): Promise<MyDataResponse> {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, tenantId },
      select: {
        email: true,
        firstName: true,
        lastName: true,
        role: true,
        isOwner: true,
        isActive: true,
        createdAt: true,
        lastLoginAt: true,
        emailVerifiedAt: true,
        tenant: { select: { name: true, slug: true } },
        refreshTokens: {
          select: { createdAt: true, expiresAt: true },
          orderBy: { createdAt: 'desc' },
        },
        apiTokens: {
          select: {
            name: true,
            prefix: true,
            scopes: true,
            createdAt: true,
            lastUsedAt: true,
            expiresAt: true,
            revokedAt: true,
            oauthClient: { select: { clientName: true } },
          },
          orderBy: { createdAt: 'desc' },
        },
      },
    });
    if (!user) throw new NotFoundException('User not found');

    const iso = (date: Date | null) => date?.toISOString() ?? null;
    this.logger.log({ event: 'my_data_exported', tenantId, userId });
    return {
      exportedAt: new Date().toISOString(),
      account: {
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role.toLowerCase(),
        isOwner: user.isOwner,
        isActive: user.isActive,
        createdAt: user.createdAt.toISOString(),
        lastLoginAt: iso(user.lastLoginAt),
        emailVerifiedAt: iso(user.emailVerifiedAt),
      },
      shop: user.tenant,
      sessions: user.refreshTokens.map((session) => ({
        createdAt: session.createdAt.toISOString(),
        expiresAt: session.expiresAt.toISOString(),
      })),
      apiTokens: user.apiTokens.map((token) => ({
        name: token.name,
        prefix: token.prefix,
        scopes: token.scopes,
        connectedApp: token.oauthClient?.clientName ?? null,
        createdAt: token.createdAt.toISOString(),
        lastUsedAt: iso(token.lastUsedAt),
        expiresAt: token.expiresAt.toISOString(),
        revokedAt: iso(token.revokedAt),
      })),
      notes: MY_DATA_NOTES,
    };
  }

  /**
   * Deletes the person's own account, as an admin removing them would (TeamService.remove):
   * sessions, tokens and links go with it (Cascade); records keep only the id. The owner's
   * account goes with the shop; the operator's is never deleted here.
   */
  async deleteAccount(tenantId: string, userId: string, dto: DeleteAccountDto) {
    const user = await this.prisma.user.findFirst({
      where: { id: userId, tenantId },
      select: { id: true, password: true, isOwner: true, role: true },
    });
    if (!user) throw new NotFoundException('User not found');
    if (user.role === 'SUPER_ADMIN') {
      throw new BadRequestException(
        "The platform owner's account cannot be deleted here",
      );
    }
    if (user.isOwner) {
      throw new BadRequestException(
        "The owner's account goes with the shop: end the plan in Settings → Billing, or write to Tradeloom",
      );
    }
    // A wrong password is a 400, not a 401: the person stays signed in
    if (!(await bcrypt.compare(dto.password, user.password))) {
      throw new BadRequestException('The password is not right');
    }
    await this.prisma.user.deleteMany({ where: { id: user.id, tenantId } });
    this.logger.log({ event: 'account_deleted_by_self', tenantId, userId });
    return { success: true };
  }
}
