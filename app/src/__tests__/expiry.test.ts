import { CATEGORIES, categoryInfo, CATEGORY_INFO } from '@/lib/categories';
import { addDays, daysUntil, expiryLabel, expiryState, sortByExpiry } from '@/lib/expiry';

describe('daysUntil', () => {
  it('counts whole calendar days, negative once expired', () => {
    expect(daysUntil('2026-12-04', '2026-12-04')).toBe(0);
    expect(daysUntil('2026-12-06', '2026-12-04')).toBe(2);
    expect(daysUntil('2026-12-01', '2026-12-04')).toBe(-3);
    expect(daysUntil('2027-01-02', '2026-12-31')).toBe(2);
  });

  it('is exact across a daylight-saving change', () => {
    expect(daysUntil('2027-03-29', '2027-03-27')).toBe(2);
    expect(daysUntil('2026-10-26', '2026-10-24')).toBe(2);
  });

  it('is null without a date', () => {
    expect(daysUntil(null, '2026-12-04')).toBeNull();
  });
});

describe('addDays', () => {
  it('crosses month and year ends', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
});

describe('expiryState', () => {
  it('flags expired, within 2 days, and OK', () => {
    expect(expiryState(-1)).toBe('expired');
    expect(expiryState(0)).toBe('soon');
    expect(expiryState(2)).toBe('soon');
    expect(expiryState(3)).toBe('ok');
    expect(expiryState(null)).toBe('unknown');
  });
});

describe('expiryLabel', () => {
  it('reads naturally', () => {
    expect(expiryLabel(-3)).toBe('Expired 3 days ago');
    expect(expiryLabel(-1)).toBe('Expired yesterday');
    expect(expiryLabel(0)).toBe('Expires today');
    expect(expiryLabel(1)).toBe('Expires tomorrow');
    expect(expiryLabel(5)).toBe('5 days left');
    expect(expiryLabel(null)).toBe('No date');
  });
});

describe('sortByExpiry', () => {
  it('puts the soonest first, undated last, ties by name', () => {
    const items = [
      { name: 'Rice', expiry_date: null },
      { name: 'Yogurt', expiry_date: '2026-12-05' },
      { name: 'Apples', expiry_date: '2026-12-05' },
      { name: 'Milk', expiry_date: '2026-12-03' },
    ];
    expect(sortByExpiry(items).map((i) => i.name)).toEqual(['Milk', 'Apples', 'Yogurt', 'Rice']);
    expect(items[0].name).toBe('Rice'); // input not mutated
  });
});

describe('categories', () => {
  it('has a shelf life for every category', () => {
    for (const c of CATEGORIES) expect(CATEGORY_INFO[c].shelfLifeDays).toBeGreaterThan(0);
  });

  it('falls back to "other" for unknown values', () => {
    expect(categoryInfo('spaceship')).toBe(CATEGORY_INFO.other);
  });
});
