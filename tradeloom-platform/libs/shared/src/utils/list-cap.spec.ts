import { Logger } from '@nestjs/common';
import { capped, MAX_LIST_RESULTS } from './list-cap';

describe('capped', () => {
  let warn: jest.SpyInstance;
  beforeEach(() => {
    warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
  });
  afterEach(() => warn.mockRestore());

  it('returns rows unchanged and stays quiet under the cap', () => {
    const rows = [1, 2, 3];
    expect(capped(rows, 'x.findAll')).toBe(rows);
    expect(warn).not.toHaveBeenCalled();
  });

  it('warns when a list reaches the cap', () => {
    capped(new Array<number>(MAX_LIST_RESULTS).fill(0), 'entity.findAll');
    expect(warn).toHaveBeenCalledWith(
      expect.stringContaining('entity.findAll'),
    );
  });
});
