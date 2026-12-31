import { raiseAlert } from '@app/shared';
import { ClientErrorsController } from './client-errors.controller';

jest.mock('@app/shared', () => ({
  ...jest.requireActual<object>('@app/shared'),
  raiseAlert: jest.fn(),
}));

describe('ClientErrorsController', () => {
  beforeEach(() => jest.mocked(raiseAlert).mockClear());

  it('raises a browser_error alert with the message and path scrubbed again', () => {
    new ClientErrorsController().report({
      kind: 'render',
      message: 'Cannot read name of anna@example.se',
      path: '/content-drafts/chat/3f2b8c1e-1d2a-4b3c-9d8e-7f6a5b4c3d2e',
    });
    expect(raiseAlert).toHaveBeenCalledWith(
      'browser_error',
      'dashboard',
      expect.objectContaining({ message: 'Cannot read name of <address>' }),
      { path: '/content-drafts/chat/:id', browserKind: 'render' },
    );
  });

  it('stops raising alerts past the hourly budget', () => {
    const controller = new ClientErrorsController();
    for (let i = 0; i < 25; i++) {
      controller.report({ kind: 'error', message: `boom ${i}`, path: '/x' });
    }
    expect(raiseAlert).toHaveBeenCalledTimes(20);
  });
});
