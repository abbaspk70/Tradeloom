import type { EmailJob } from '@app/shared';
import type { Shop } from '../shop.service';
import type { RenderedEmail } from './blocks';
import { requestAlert, requestReceived } from './trade-in-request';

/** The email of a job, for its shop; `appUrl` is Tradeloom's own address (links for the shop) */
export function renderEmail(
  job: EmailJob,
  shop: Shop,
  appUrl: string,
): RenderedEmail {
  switch (job.kind) {
    case 'trade_in_request_received':
      return requestReceived(shop, job.data);
    case 'trade_in_request_alert':
      return requestAlert(shop, job.data, appUrl);
  }
}
