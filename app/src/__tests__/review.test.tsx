import { fireEvent, render, screen } from '@testing-library/react-native';

import { ReviewList } from '@/components/review-list';
import { addDays, today } from '@/lib/expiry';
import { memoryItemsRepo } from '@/lib/items';
import type { ParsedReceipt } from '@/lib/receipt-scan';
import { draftsFromReceipt, suggestionBaseDate, toNewItems } from '@/lib/review';

jest.setTimeout(30_000);

const T = '2026-12-04';
const RECEIPT_ID = '3f2a6c1e-8b7d-4e21-9c4a-2d5e6f7a8b9c';

function receipt(purchaseDate: string | null, n = 3): ParsedReceipt {
  const base = [
    { rawName: 'LAPTE ZUZU 1.5% 1L', name: 'Lapte Zuzu 1.5%', category: 'dairy' as const, quantity: 1, unit: 'l', shelfLifeDays: 7 },
    { rawName: 'PIEPT PUI', name: 'Piept de pui', category: 'meat' as const, quantity: 0.5, unit: 'kg', shelfLifeDays: 3 },
    { rawName: 'BANANE', name: 'Banane', category: 'produce' as const, quantity: 1, unit: 'kg', shelfLifeDays: 5 },
  ];
  const products = Array.from({ length: n }, (_, i) => ({ ...base[i % 3], name: i < 3 ? base[i].name : `${base[i % 3].name} ${i}` }));
  return { store: 'Kaufland', purchaseDate, products };
}

describe('suggestionBaseDate', () => {
  it('uses a plausible purchase date, otherwise today', () => {
    expect(suggestionBaseDate('2026-12-02', T)).toBe('2026-12-02');
    expect(suggestionBaseDate('2026-12-05', T)).toBe(T); // future
    expect(suggestionBaseDate('2026-06-20', T)).toBe(T); // months old
    expect(suggestionBaseDate(null, T)).toBe(T);
    expect(suggestionBaseDate('20.11.2026', T)).toBe(T);
  });
});

describe('draftsFromReceipt', () => {
  it('pre-fills expiry as purchase date + shelf life', () => {
    const drafts = draftsFromReceipt(receipt('2026-12-02'), T);
    expect(drafts.map((d) => d.expiry)).toEqual(['2026-12-09', '2026-12-05', '2026-12-07']);
    expect(drafts.every((d) => d.expirySource === 'suggested')).toBe(true);
  });

  it('repairs bad values from the AI', () => {
    const [d] = draftsFromReceipt(
      {
        store: null,
        purchaseDate: T,
        products: [{ rawName: 'XYZ', name: '', category: 'spaceship' as never, quantity: 0, unit: ' ', shelfLifeDays: NaN }],
      },
      T,
    );
    expect(d).toMatchObject({ name: 'XYZ', category: 'other', quantity: 1, unit: null, expiry: addDays(T, 7) });
  });
});

describe('toNewItems', () => {
  it('links real receipts only', () => {
    const drafts = draftsFromReceipt(receipt(T, 1), T);
    expect(toNewItems(drafts, RECEIPT_ID)[0].receipt_id).toBe(RECEIPT_ID);
    expect(toNewItems(drafts, 'demo-1')[0].receipt_id).toBeNull();
  });
});

async function renderReview(r: ParsedReceipt, pickedDate?: string) {
  const onSubmit = jest.fn(async (_items: unknown) => {});
  const onDone = jest.fn();
  const pickDate = jest.fn((_value: string, onPick: (iso: string) => void) => pickedDate && onPick(pickedDate));
  await render(<ReviewList receipt={r} receiptId={RECEIPT_ID} onSubmit={onSubmit} onDone={onDone} pickDate={pickDate} />);
  return { onSubmit, onDone, pickDate };
}

describe('Review screen', () => {
  it('accepts a 10-line receipt with a single tap', async () => {
    const { onSubmit, onDone } = await renderReview(receipt(today(), 10));
    await fireEvent.press(screen.getByText('Add 10 products to fridge'));
    const items = onSubmit.mock.calls[0][0] as { expiry_source: string; receipt_id: string }[];
    expect(items).toHaveLength(10);
    expect(items.every((i) => i.expiry_source === 'suggested' && i.receipt_id === RECEIPT_ID)).toBe(true);
    expect(onDone).toHaveBeenCalledWith(10);
  });

  it('saves a changed date as manual', async () => {
    const picked = addDays(today(), 2);
    const { onSubmit, pickDate } = await renderReview(receipt(today()), picked);
    await fireEvent.press(screen.getByLabelText(/^Expiry for Lapte Zuzu 1\.5%/));
    expect(pickDate).toHaveBeenCalledWith(addDays(today(), 7), expect.any(Function));
    expect(screen.getByText('set by you')).toBeTruthy();
    await fireEvent.press(screen.getByText('Add 3 products to fridge'));
    const [milk, chicken] = onSubmit.mock.calls[0][0] as { expiry_date: string; expiry_source: string }[];
    expect(milk).toMatchObject({ expiry_date: picked, expiry_source: 'manual' });
    expect(chicken.expiry_source).toBe('suggested');
  });

  it('renames a product but keeps the receipt text', async () => {
    const { onSubmit } = await renderReview(receipt(today(), 1));
    await fireEvent.changeText(screen.getByLabelText('Name for LAPTE ZUZU 1.5% 1L'), 'Milk');
    await fireEvent.press(screen.getByText('Add 1 product to fridge'));
    expect(onSubmit.mock.calls[0][0]).toEqual([
      expect.objectContaining({ name: 'Milk', raw_name: 'LAPTE ZUZU 1.5% 1L' }),
    ]);
  });

  it('removes a wrong line, and Undo brings it back', async () => {
    const { onSubmit } = await renderReview(receipt(today()));
    await fireEvent(screen.getByTestId('review-line-1'), 'accessibilityAction', { nativeEvent: { actionName: 'remove' } });
    expect(screen.getByText('Removed Piept de pui')).toBeTruthy();
    expect(screen.getByText('Add 2 products to fridge')).toBeTruthy();
    await fireEvent.press(screen.getByText('Undo'));
    expect(screen.getByText('Add 3 products to fridge')).toBeTruthy();
    await fireEvent(screen.getByTestId('review-line-1'), 'accessibilityAction', { nativeEvent: { actionName: 'remove' } });
    await fireEvent.press(screen.getByText('Add 2 products to fridge'));
    expect((onSubmit.mock.calls[0][0] as { name: string }[]).map((i) => i.name)).toEqual(['Lapte Zuzu 1.5%', 'Banane']);
  });

  it('blocks adding while a name is empty', async () => {
    const { onSubmit } = await renderReview(receipt(today(), 1));
    await fireEvent.changeText(screen.getByLabelText('Name for LAPTE ZUZU 1.5% 1L'), '  ');
    expect(screen.getByText('Every product needs a name.')).toBeTruthy();
    await fireEvent.press(screen.getByText('Add 1 product to fridge'));
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('shows the error and stays when saving fails', async () => {
    const onSubmit = jest.fn(async () => {
      throw new Error('network down');
    });
    const onDone = jest.fn();
    await render(<ReviewList receipt={receipt(today(), 1)} receiptId={RECEIPT_ID} onSubmit={onSubmit} onDone={onDone} />);
    await fireEvent.press(screen.getByText('Add 1 product to fridge'));
    expect(await screen.findByText('network down')).toBeTruthy();
    expect(onDone).not.toHaveBeenCalled();
  });
});

describe('uncertain lines', () => {
  it('are flagged until the user edits them', async () => {
    const r = receipt(today(), 2);
    r.products[1] = { ...r.products[1], uncertain: true };
    await renderReview(r);
    expect(screen.getByText('1 line was hard to read. Check it, marked below.')).toBeTruthy();
    expect(screen.getByText('⚠ Check this line')).toBeTruthy();
    await fireEvent.changeText(screen.getByLabelText('Name for PIEPT PUI'), 'Piept de pui dezosat');
    expect(screen.queryByText('⚠ Check this line')).toBeNull();
  });
});

describe('memoryItemsRepo.addMany', () => {
  it('adds every reviewed product as active', async () => {
    const repo = memoryItemsRepo();
    const rows = await repo.addMany(toNewItems(draftsFromReceipt(receipt(T), T), 'demo-1'));
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({ raw_name: 'LAPTE ZUZU 1.5% 1L', receipt_id: null, status: 'active' });
    await expect(repo.listActive()).resolves.toHaveLength(3);
  });
});
