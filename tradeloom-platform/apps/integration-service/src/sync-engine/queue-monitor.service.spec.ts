import { QueueMonitorService } from './queue-monitor.service';

const OWN = '11111111-1111-4111-8111-111111111111';
const OTHER = '22222222-2222-4222-8222-222222222222';

type FakeJob = { id: string; name: string; data: { tenantId: string } };
// Jobs per queue name and state; every Queue instance reads the same store
const store = new Map<string, Record<string, FakeJob[]>>();

jest.mock('bullmq', () => ({
  Queue: class {
    constructor(private readonly name: string) {}
    private jobs(type: string): FakeJob[] {
      return store.get(this.name)?.[type] ?? [];
    }
    getJobs(types: string[]) {
      return Promise.resolve(types.flatMap((type) => this.jobs(type)));
    }
    getWaitingCount = () => Promise.resolve(this.jobs('waiting').length);
    getActiveCount = () => Promise.resolve(this.jobs('active').length);
    getCompletedCount = () => Promise.resolve(this.jobs('completed').length);
    getFailedCount = () => Promise.resolve(this.jobs('failed').length);
    getDelayedCount = () => Promise.resolve(this.jobs('delayed').length);
    isPaused = () => Promise.resolve(false);
    close = () => Promise.resolve();
  },
}));

const jobs = (tenantId: string, count: number, prefix: string): FakeJob[] =>
  Array.from({ length: count }, (_, i) => ({
    id: `${prefix}-${i}`,
    name: 'sync',
    data: { tenantId },
  }));

describe('QueueMonitorService', () => {
  let service: QueueMonitorService;

  beforeEach(() => {
    store.clear();
    // Another tenant's failed jobs come first and outnumber the default page
    store.set('sync-entity', {
      failed: [...jobs(OTHER, 60, 'other'), ...jobs(OWN, 2, 'own')],
      waiting: jobs(OTHER, 5, 'other-wait'),
      completed: jobs(OWN, 3, 'own-done'),
    });
    store.set('sync-stage2', {
      failed: [...jobs(OTHER, 1, 'other-op'), ...jobs(OWN, 1, 'own-op')],
    });
    service = new QueueMonitorService();
  });

  it('counts only the caller’s jobs', async () => {
    const stats = await service.getAllQueueStats(OWN, false);
    expect(stats.find((q) => q.name === 'entity')).toEqual({
      name: 'entity',
      waiting: 0,
      active: 0,
      completed: 3,
      failed: 2,
      delayed: 0,
      paused: false,
    });
  });

  it('shows the caller’s own Stage 2 jobs', async () => {
    const stats = await service.getAllQueueStats(OWN, false);
    expect(stats.find((q) => q.name === 'stage2')).toMatchObject({
      failed: 1,
    });
    const page = await service.getJobs(OWN, 'stage2', ['failed']);
    expect(page.map((job) => job.id)).toEqual(['own-op-0']);
  });

  it('counts every tenant’s jobs for a super admin', async () => {
    const stats = await service.getAllQueueStats(OWN, true);
    expect(stats.find((q) => q.name === 'entity')).toMatchObject({
      waiting: 5,
      completed: 3,
      failed: 62,
    });
  });

  it('pages after filtering, so other tenants’ jobs cannot hide the caller’s', async () => {
    const page = await service.getJobs(OWN, 'entity', ['failed'], 0, 50);
    expect(page.map((job) => job.id)).toEqual(['own-0', 'own-1']);
    expect(await service.getJobs(OWN, 'entity', ['failed'], 1, 1)).toHaveLength(
      1,
    );
  });
});
