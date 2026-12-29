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
      'Also deletes 2 child entities and 11 services. Delete with cascade=true to confirm.',
    );
    try {
      confirmDelete(impact, false);
    } catch (error) {
      expect((error as ConflictException).getResponse()).toMatchObject({
        code: 'deleteNeedsCascade',
        values: { entities: 2, services: 11 },
      });
    }
    expect(() => confirmDelete(impact, true)).not.toThrow();
  });
});

describe('refuseDeleteInUse', () => {
  it('refuses a lookup in use, naming how many use it', () => {
    expect(() => refuseDeleteInUse(1, 'nodeGroup', 'node')).toThrow(
      'This node group is used by 1 node. Move them to another node group first.',
    );
    expect(() => refuseDeleteInUse(0, 'nodeGroup', 'node')).not.toThrow();
  });

  it('gives the screens a code with the lookup, the count and what uses it', () => {
    try {
      refuseDeleteInUse(3, 'entityType', 'entity');
    } catch (error) {
      expect((error as ConflictException).getResponse()).toEqual({
        message:
          'This entity type is used by 3 entities. Move them to another entity type first.',
        code: 'deleteInUse',
        values: { lookup: 'entityType', count: 3, by: 'entity' },
      });
    }
    expect.assertions(1);
  });
});
