import { makeProductKey, memoryItemsRepo, type NewItem } from '@/lib/items';
import { sampleItems } from '@/lib/sample-items';

const milk: NewItem = {
  name: 'Lapte Zuzu',
  category: 'dairy',
  quantity: 1,
  unit: 'l',
  expiry_date: '2026-12-10',
  expiry_source: 'suggested',
  is_leftover: false,
};

describe('makeProductKey', () => {
  it('matches the SQL rule: lower case, no accents, single spaces', () => {
    expect(makeProductKey('  Pâine   ÎNTREAGĂ ')).toBe('paine intreaga');
    expect(makeProductKey('Lapte Zuzu')).toBe(makeProductKey('lapte  zuzu'));
  });
});

describe('memoryItemsRepo', () => {
  it('adds an active item with a product key', async () => {
    const repo = memoryItemsRepo();
    const row = await repo.add(milk);
    expect(row).toMatchObject({ name: 'Lapte Zuzu', product_key: 'lapte zuzu', status: 'active' });
    await expect(repo.listActive()).resolves.toHaveLength(1);
  });

  it('drops consumed items from the active list and stamps the status change', async () => {
    const repo = memoryItemsRepo();
    const row = await repo.add(milk);
    const consumed = await repo.update(row.id, { status: 'consumed' });
    expect(consumed.status_changed_at).not.toBeNull();
    await expect(repo.listActive()).resolves.toHaveLength(0);
    await repo.update(row.id, { status: 'active' });
    await expect(repo.listActive()).resolves.toHaveLength(1);
  });

  it('removes items and rejects unknown ids', async () => {
    const repo = memoryItemsRepo();
    const row = await repo.add(milk);
    await repo.remove(row.id);
    await expect(repo.listActive()).resolves.toHaveLength(0);
    await expect(repo.update(row.id, { name: 'x' })).rejects.toThrow('Item not found');
  });

  it('does not share rows with its seed', async () => {
    const seed = sampleItems('2026-12-04');
    const repo = memoryItemsRepo(seed);
    await repo.update(seed[0].id, { status: 'wasted' });
    expect(seed[0].status).toBe('active');
  });
});
