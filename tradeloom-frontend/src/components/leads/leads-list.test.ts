import { describe, expect, it } from 'vitest';
import { readListState } from '@/lib/list-state';
import { LEAD_FILTERS, LEAD_STATUSES, LEADS_LIST, LEADS_PAGE_SIZE, leadsFiltered, toLeadsQuery } from './leads-list';

const state = (query: string) => readListState(LEADS_LIST, new URLSearchParams(query));
const LOCATION = '0b6f3f0e-8a4c-4d5e-9f3a-2c1b0a9d8e7f';

describe('the Leads screen’s address', () => {
  it('opens on the new ones', () => {
    expect(toLeadsQuery(state(''))).toEqual({ page: 1, limit: LEADS_PAGE_SIZE, status: 'new' });
    expect(leadsFiltered(state(''))).toBe(false);
  });

  it('asks for every status with all, and for one location', () => {
    expect(toLeadsQuery(state(`status=all&locationId=${LOCATION}&page=2`))).toEqual({ page: 2, limit: LEADS_PAGE_SIZE, locationId: LOCATION });
    expect(leadsFiltered(state('status=all'))).toBe(true);
  });

  it('leaves out a location that is not one (an edited link), instead of a 400', () => {
    expect(toLeadsQuery(state('locationId=oops'))).toEqual({ page: 1, limit: LEADS_PAGE_SIZE, status: 'new' });
  });

  it('has a filter for every status the API knows', () => {
    expect([...LEAD_FILTERS].filter((filter) => filter !== 'all').sort()).toEqual([...LEAD_STATUSES].sort());
  });
});
