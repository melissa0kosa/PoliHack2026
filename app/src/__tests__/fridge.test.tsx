import { fireEvent, render, screen, within } from '@testing-library/react-native';

import { FridgeList } from '@/components/fridge-list';
import { today } from '@/lib/expiry';
import { memoryItemsRepo, type ItemsRepo } from '@/lib/items';
import { ItemsProvider } from '@/lib/items-store';
import { sampleItems } from '@/lib/sample-items';

jest.setTimeout(30_000);

async function renderFridge(repo: ItemsRepo) {
  const onOpenItem = jest.fn();
  const onScanReceipt = jest.fn();
  const result = await render(
    <ItemsProvider repo={repo}>
      <FridgeList onOpenItem={onOpenItem} onScanReceipt={onScanReceipt} />
    </ItemsProvider>,
  );
  return { ...result, onOpenItem, onScanReceipt };
}

const rowNames = () =>
  screen.getAllByTestId(/^item-/).map((row) => within(row).getAllByText(/.+/)[1].props.children as string);

const swipe = (id: string, actionName: 'consume' | 'waste') =>
  fireEvent(screen.getByTestId(`item-${id}`), 'accessibilityAction', { nativeEvent: { actionName } });

describe('Fridge screen', () => {
  it('lists items soonest-expiring first with a summary', async () => {
    await renderFridge(memoryItemsRepo(sampleItems(today())));
    expect(await screen.findByText('7 items  ·  1 expired  ·  3 expiring soon')).toBeTruthy();
    expect(rowNames()).toEqual([
      'Iaurt grecesc', // -1
      'Lapte Zuzu 1.5%', // 1
      'Paste bolognese', // 2
      'Piept de pui', // 2
      'Pâine integrală', // 3
      'Spanac', // 4
      'Orez', // 200
    ]);
    expect(screen.getByText('Expired yesterday')).toBeTruthy();
    expect(screen.getByText('Expires tomorrow')).toBeTruthy();
  });

  it('shows the empty state and opens the scanner', async () => {
    const { onScanReceipt } = await renderFridge(memoryItemsRepo([]));
    expect(await screen.findByText('Scan your first receipt to fill it.')).toBeTruthy();
    await fireEvent.press(screen.getByText('Scan your first receipt'));
    expect(onScanReceipt).toHaveBeenCalled();
  });

  it('marks an item as eaten, and Undo puts it back', async () => {
    const repo = memoryItemsRepo(sampleItems(today()));
    await renderFridge(repo);
    await screen.findByText('Lapte Zuzu 1.5%');

    await swipe('sample-1', 'consume');
    expect(await screen.findByText('Lapte Zuzu 1.5% marked as eaten')).toBeTruthy();
    expect(screen.queryByTestId('item-sample-1')).toBeNull();
    expect((await repo.listActive()).find((i) => i.id === 'sample-1')).toBeUndefined();

    await fireEvent.press(screen.getByText('Undo'));
    expect(await screen.findByTestId('item-sample-1')).toBeTruthy();
    expect(screen.queryByTestId('undo-bar')).toBeNull();
  });

  it('marks an item as wasted', async () => {
    const repo = memoryItemsRepo(sampleItems(today()));
    const update = jest.spyOn(repo, 'update');
    await renderFridge(repo);
    await screen.findByText('Iaurt grecesc');
    await swipe('sample-2', 'waste');
    expect(update).toHaveBeenCalledWith('sample-2', { status: 'wasted' });
    expect(await screen.findByText('Iaurt grecesc marked as wasted')).toBeTruthy();
  });

  it('shows an error with a retry button when loading fails', async () => {
    const repo = memoryItemsRepo([]);
    const list = jest.spyOn(repo, 'listActive').mockRejectedValueOnce(new Error('network down'));
    await renderFridge(repo);
    expect(await screen.findByText('Could not load your fridge')).toBeTruthy();
    expect(screen.getByText('network down')).toBeTruthy();
    await fireEvent.press(screen.getByText('Try again'));
    expect(await screen.findByText('Your fridge is empty')).toBeTruthy();
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('opens items and the add menu', async () => {
    const { onOpenItem, onScanReceipt } = await renderFridge(memoryItemsRepo(sampleItems(today())));
    await fireEvent.press(await screen.findByTestId('item-sample-3'));
    expect(onOpenItem).toHaveBeenLastCalledWith({ id: 'sample-3' });

    await fireEvent.press(screen.getByLabelText('Add to fridge'));
    await fireEvent.press(screen.getByText('Add leftover'));
    expect(onOpenItem).toHaveBeenLastCalledWith({ leftover: true });

    await fireEvent.press(screen.getByLabelText('Add to fridge'));
    await fireEvent.press(screen.getByText('Add manually'));
    expect(onOpenItem).toHaveBeenLastCalledWith({ leftover: false });

    await fireEvent.press(screen.getByLabelText('Add to fridge'));
    await fireEvent.press(screen.getByText('Scan receipt'));
    expect(onScanReceipt).toHaveBeenCalled();
  });
});
