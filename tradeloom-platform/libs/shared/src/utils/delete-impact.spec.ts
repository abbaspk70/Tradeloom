import { ConflictException } from '@nestjs/common';
import {
  confirmDelete,
  NO_DELETE_IMPACT,
  refuseDeleteInUse,
} from './delete-impact';

describe('confirmDelete', () => {
  it('lets a delete that takes nothing else through', () => {
    expect(() => confirmDelete(NO_DELETE_IMPACT, false)).not.toThrow();
  });

  it('refuses a cascading delete until it is confirmed, saying what it removes', () => {
    const impact = { ...NO_DELETE_IMPACT, entities: 2, services: 11 };
    expect(() => confirmDelete(impact, false)).toThrow(
      new ConflictException(
        'Also deletes 2 child entities and 11 services. Delete with cascade=true to confirm.',
      ),
    );
    expect(() => confirmDelete(impact, true)).not.toThrow();
  });
});

describe('refuseDeleteInUse', () => {
  it('refuses a lookup in use, naming how many use it', () => {
    expect(() => refuseDeleteInUse(1, 'node group', ['node', 'nodes'])).toThrow(
      'This node group is used by 1 node. Move them to another node group first.',
    );
    expect(() =>
      refuseDeleteInUse(0, 'node group', ['node', 'nodes']),
    ).not.toThrow();
  });
});
