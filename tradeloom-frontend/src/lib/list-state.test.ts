import { describe, expect, it } from 'vitest';
import { changeListState, listQueryString, readListState } from './list-state';

const SPEC = {
  status: { default: 'new', values: ['new', 'contacted', 'all'] },
  locationId: { default: '' },
  lead: { default: '', opens: true },
};

describe('list state in the address', () => {
  it('reads the defaults from an empty address', () => {
    expect(readListState(SPEC, new URLSearchParams(''))).toEqual({ status: 'new', locationId: '', lead: '', page: 1 });
  });

  it('reads the values and the page, and falls back on unknown ones', () => {
    expect(readListState(SPEC, new URLSearchParams('status=all&locationId=loc-2&page=3'))).toEqual({ status: 'all', locationId: 'loc-2', lead: '', page: 3 });
    expect(readListState(SPEC, new URLSearchParams('status=spam&page=-2'))).toMatchObject({ status: 'new', page: 1 });
    expect(readListState(SPEC, new URLSearchParams('page=2.5'))).toMatchObject({ page: 1 });
  });

  it('starts at page 1 when a filter changes, keeps the page otherwise', () => {
    const state = readListState(SPEC, new URLSearchParams('status=all&page=4'));
    expect(changeListState(SPEC, state, { status: 'contacted' })).toMatchObject({ status: 'contacted', page: 1 });
    expect(changeListState(SPEC, state, { page: 5 })).toMatchObject({ status: 'all', page: 5 });
    // Opening or closing the record beside the list keeps the page
    expect(changeListState(SPEC, state, { lead: 'lead-1' })).toMatchObject({ lead: 'lead-1', page: 4 });
    // The same value again is no change
    expect(changeListState(SPEC, state, { status: 'all' })).toMatchObject({ page: 4 });
  });

  it('writes only what differs from the defaults, in the spec’s order', () => {
    expect(listQueryString(SPEC, { status: 'new', locationId: '', lead: '', page: 1 })).toBe('');
    expect(listQueryString(SPEC, { status: 'all', locationId: '', lead: 'lead-1', page: 2 })).toBe('?status=all&lead=lead-1&page=2');
  });

  it('reads back what it wrote', () => {
    const state = { status: 'contacted', locationId: 'loc-1', lead: '', page: 3 };
    expect(readListState(SPEC, new URLSearchParams(listQueryString(SPEC, state)))).toEqual(state);
  });
});
