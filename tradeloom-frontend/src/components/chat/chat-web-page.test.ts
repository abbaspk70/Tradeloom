import { describe, expect, it } from 'vitest';
import type { ChatWebPage } from '@/types';
import { pageAddresses, pageStatus } from './chat-web-page';

const page = (over: Partial<ChatWebPage>): ChatWebPage => ({
  id: 'p1',
  url: 'https://a.se/frakt',
  included: true,
  status: 'read',
  title: 'Frakt',
  error: null,
  readAt: '2026-12-25T10:00:00.000Z',
  parts: 2,
  createdAt: '2026-12-25T10:00:00.000Z',
  updatedAt: '2026-12-25T10:00:00.000Z',
  ...over,
});

describe('pageAddresses', () => {
  it('keeps https addresses once and lists the rest', () => {
    expect(pageAddresses(' https://a.se/frakt\nhttp://a.se/x  a.se/y\nhttps://a.se/frakt\n\nhttps://a.se/retur ')).toEqual({
      urls: ['https://a.se/frakt', 'https://a.se/retur'],
      invalid: ['http://a.se/x', 'a.se/y'],
    });
    expect(pageAddresses('   ')).toEqual({ urls: [], invalid: [] });
  });
});

describe('pageStatus', () => {
  it('says when the page was read and into how many parts', () => {
    expect(pageStatus(page({}))).toEqual({ key: 'read', parts: 2, readAt: page({}).readAt });
    expect(pageStatus(page({ readAt: null, parts: 1 }))).toEqual({ key: 'parts', parts: 1 });
  });

  it('says why a read failed, and whether the earlier text is kept', () => {
    expect(pageStatus(page({ status: 'failed', error: 'The website answered 404', parts: 0 }))).toEqual({
      key: 'failed',
      error: 'The website answered 404',
    });
    expect(pageStatus(page({ status: 'failed', error: 'The website did not answer in time' }))).toEqual({
      key: 'failedKept',
      error: 'The website did not answer in time',
    });
    expect(pageStatus(page({ status: 'waiting' }))).toEqual({ key: 'waiting' });
  });
});
