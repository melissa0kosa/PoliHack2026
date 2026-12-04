import { FunctionsHttpError } from '@supabase/supabase-js';

import { today } from '@/lib/expiry';
import { MAX_LONG_SIDE, resizeFor } from '@/lib/photo';
import {
  demoScanService,
  scanErrorFromStatus,
  supabaseScanService,
  type ParsedReceipt,
} from '@/lib/receipt-scan';

const parsed: ParsedReceipt = {
  store: 'Lidl',
  purchaseDate: '2026-12-04',
  products: [{ rawName: 'LAPTE ZUZU 1L', name: 'Lapte Zuzu', category: 'dairy', quantity: 1, unit: 'l', shelfLifeDays: 7 }],
};

function fakeClient({ invokeError }: { invokeError?: unknown } = {}) {
  const upload = jest.fn(async (_path: string, _bytes: ArrayBuffer, _opts: object) => ({ error: null }));
  const insert = jest.fn((_row: object) => ({
    select: () => ({ single: async () => ({ data: { id: 'receipt-1' }, error: null }) }),
  }));
  const invoke = jest.fn(async (_name: string, _opts: object) =>
    invokeError ? { data: null, error: invokeError } : { data: parsed, error: null },
  );
  const client = {
    auth: { getSession: async () => ({ data: { session: { user: { id: 'user-1' } } } }) },
    storage: { from: (bucket: string) => (bucket === 'receipts' ? { upload } : null) },
    from: (table: string) => (table === 'receipts' ? { insert } : null),
    functions: { invoke },
  } as never;
  return { client, upload, insert, invoke };
}

const deps = { readFile: async () => new ArrayBuffer(8), uuid: () => 'abc-123' };
const httpError = (status: number) => new FunctionsHttpError({ status });

describe('supabaseScanService', () => {
  it('uploads to <user id>/<uuid>.jpg and creates the receipts row', async () => {
    const { client, upload, insert } = fakeClient();
    await expect(supabaseScanService(client, deps).upload('file:///photo.jpg')).resolves.toBe('receipt-1');
    expect(upload).toHaveBeenCalledWith('user-1/abc-123.jpg', expect.any(ArrayBuffer), { contentType: 'image/jpeg' });
    expect(insert).toHaveBeenCalledWith({ image_path: 'user-1/abc-123.jpg' });
  });

  it('calls parse-receipt with the receipt id', async () => {
    const { client, invoke } = fakeClient();
    await expect(supabaseScanService(client, deps).parse('receipt-1')).resolves.toEqual(parsed);
    expect(invoke).toHaveBeenCalledWith('parse-receipt', { body: { receiptId: 'receipt-1' } });
  });

  it.each([
    [422, 'unreadable'],
    [503, 'busy'],
    [502, 'failed'],
  ])('turns HTTP %i into a "%s" error', async (status, kind) => {
    const { client } = fakeClient({ invokeError: httpError(status) });
    await expect(supabaseScanService(client, deps).parse('receipt-1')).rejects.toMatchObject({ kind });
  });

  it('says the scan needs internet when the server cannot be reached', async () => {
    const { client } = fakeClient({ invokeError: new Error('Failed to send a request to the Edge Function') });
    await expect(supabaseScanService(client, deps).parse('receipt-1')).rejects.toMatchObject({
      kind: 'offline',
      message: expect.stringMatching(/offline/),
    });
  });

  it('says the scan needs internet when the upload cannot reach the server', async () => {
    const offlineDeps = { ...deps, readFile: async () => Promise.reject(new TypeError('Network request failed')) };
    const { client } = fakeClient();
    await expect(supabaseScanService(client, offlineDeps).upload('file:///photo.jpg')).rejects.toMatchObject({
      kind: 'offline',
    });
  });
});

describe('scanErrorFromStatus', () => {
  it('tells the user what to do', () => {
    expect(scanErrorFromStatus(422).message).toMatch(/clearer photo/);
    expect(scanErrorFromStatus(503).message).toMatch(/in a minute/);
  });
});

describe('demoScanService', () => {
  it('returns the saved sample receipt dated today', async () => {
    const demo = demoScanService(0);
    const id = await demo.upload('file:///x.jpg');
    const receipt = await demo.parse(id);
    expect(receipt.products.length).toBeGreaterThan(5);
    expect(receipt.purchaseDate).toBe(today());
  });
});

describe('resizeFor', () => {
  it('shrinks only photos larger than the limit, keeping the long side', () => {
    expect(resizeFor(4000, 3000)).toEqual({ width: MAX_LONG_SIDE });
    expect(resizeFor(3000, 4000)).toEqual({ height: MAX_LONG_SIDE });
    expect(resizeFor(1500, 2000)).toBeNull();
  });
});
