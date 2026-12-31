import { Controller, Get, Inject } from '@nestjs/common';
import { ClientProxy } from '@nestjs/microservices';
import { MESSAGE_PATTERNS, SERVICES, sendMessage } from '@app/shared';
import { Public } from '../decorators/public.decorator';

/**
 * GET /company (public): Tradeloom's own company details, for the signup page, the
 * website and the dashboard's links to the terms (docs/design/dashboard-redesign.md →
 * Product values). Public by design: a company's name, numbers and addresses. tenant-service.
 */
@Controller('company')
export class CompanyController {
  constructor(
    @Inject(SERVICES.TENANT) private readonly tenantClient: ClientProxy,
  ) {}

  @Get()
  @Public()
  async details() {
    return sendMessage(
      this.tenantClient,
      MESSAGE_PATTERNS.OPERATOR_PROFILE_GET,
      {},
    );
  }
}
