import { fetchBestOffers, formatLei, offerLabel, type Offer } from '@/lib/offers';

const row = (over: Record<string, unknown> = {}) => ({
  product_key: 'lapte zuzu 1.5%',
  store: 'Lidl',
  title: 'Lapte Pilos 1.5% 1L',
  price: 5.49,
  old_price: 6.99,
  discount_pct: 21,
  valid_to: '2026-12-18',
  ...over,
});

function fakeClient(result: { data?: unknown; error?: unknown; throws?: boolean }) {
  const rpc = jest.fn(async () => {
    if (result.throws) throw new Error('network down');
    return { data: result.data ?? null, error: result.error ?? null };
  });
  return { client: { rpc } as never, rpc };
}

describe('fetchBestOffers', () => {
  it('keeps the first (best) offer per product and maps fields', async () => {
    const { client, rpc } = fakeClient({
      data: [row(), row({ store: 'Kaufland', price: 6.29, discount_pct: 16 }), row({ product_key: 'cafea', store: 'Kaufland', price: '29.99', old_price: null, discount_pct: null })],
    });
    const offers = await fetchBestOffers(client, ['lapte zuzu 1.5%', 'cafea', 'cafea', '']);
    expect(rpc).toHaveBeenCalledWith('find_offers', { p_product_keys: ['lapte zuzu 1.5%', 'cafea'] });
    expect(offers.get('lapte zuzu 1.5%')?.store).toBe('Lidl');
    expect(offers.get('cafea')).toEqual({
      productKey: 'cafea', store: 'Kaufland', title: 'Lapte Pilos 1.5% 1L',
      price: 29.99, oldPrice: null, discountPct: null, validTo: '2026-12-18',
    });
  });

  it('does not call the server without a client or keys', async () => {
    const { client, rpc } = fakeClient({ data: [] });
    expect((await fetchBestOffers(null, ['x'])).size).toBe(0);
    expect((await fetchBestOffers(client, [])).size).toBe(0);
    expect(rpc).not.toHaveBeenCalled();
  });

  it('returns no offers on errors instead of failing', async () => {
    expect((await fetchBestOffers(fakeClient({ error: { message: 'boom' } }).client, ['x'])).size).toBe(0);
    expect((await fetchBestOffers(fakeClient({ throws: true }).client, ['x'])).size).toBe(0);
  });
});

describe('labels', () => {
  const offer: Offer = {
    productKey: 'x', store: 'Lidl', title: 't', price: 5.49, oldPrice: 6.99, discountPct: 21, validTo: '2026-12-18',
  };
  it('formats lei with a decimal comma', () => expect(formatLei(29.9)).toBe('29,90 lei'));
  it('builds the row label', () => {
    expect(offerLabel(offer)).toBe('Reducere la Lidl: 5,49 lei (−21%)');
    expect(offerLabel({ ...offer, discountPct: null })).toBe('Reducere la Lidl: 5,49 lei');
  });
});
