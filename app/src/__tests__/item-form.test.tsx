import { fireEvent, render, screen } from '@testing-library/react-native';

import { ItemForm, parseQuantity } from '@/components/item-form';
import { addDays, today } from '@/lib/expiry';
import type { ItemPatch } from '@/lib/items';
import { sampleItems } from '@/lib/sample-items';

jest.setTimeout(30_000);

async function renderForm(props: Partial<React.ComponentProps<typeof ItemForm>> = {}) {
  const handlers = {
    onCreate: jest.fn(async () => {}),
    onUpdate: jest.fn(async (_patch: ItemPatch) => {}),
    onSetStatus: jest.fn(async () => {}),
    onDone: jest.fn(),
  };
  const result = await render(<ItemForm {...handlers} {...props} />);
  return { ...result, ...handlers };
}

describe('parseQuantity', () => {
  it('accepts a decimal comma and rejects zero or text', () => {
    expect(parseQuantity('0,5')).toBe(0.5);
    expect(parseQuantity(' 2 ')).toBe(2);
    expect(parseQuantity('0')).toBeNull();
    expect(parseQuantity('abc')).toBeNull();
  });
});

describe('ItemForm', () => {
  it('adds a product with the category shelf life as suggested expiry', async () => {
    const { onCreate, onDone } = await renderForm();
    await fireEvent.changeText(screen.getByLabelText('Name'), '  Kefir ');
    await fireEvent.press(screen.getByText('🥛 Dairy'));
    await fireEvent.changeText(screen.getByLabelText('Quantity'), '0,5');
    await fireEvent.changeText(screen.getByLabelText('Unit'), 'l');
    expect(screen.getByTestId('expiry-summary').props.children).toContain('  (suggested)');
    await fireEvent.press(screen.getByText('Add to fridge'));
    expect(onCreate).toHaveBeenCalledWith({
      name: 'Kefir',
      category: 'dairy',
      quantity: 0.5,
      unit: 'l',
      expiry_date: addDays(today(), 7),
      expiry_source: 'suggested',
      is_leftover: false,
    });
    expect(onDone).toHaveBeenCalled();
  });

  it('saves a date the user picked as manual, even after changing category', async () => {
    const { onCreate } = await renderForm();
    await fireEvent.changeText(screen.getByLabelText('Name'), 'Fish fingers');
    await fireEvent.press(screen.getByText('Tomorrow'));
    await fireEvent.press(screen.getByText('🧊 Frozen'));
    await fireEvent.press(screen.getByText('Add to fridge'));
    expect(onCreate).toHaveBeenCalledWith(
      expect.objectContaining({ expiry_date: addDays(today(), 1), expiry_source: 'manual' }),
    );
  });

  it('adds a leftover that keeps 3 days', async () => {
    const { onCreate } = await renderForm({ leftover: true });
    await fireEvent.changeText(screen.getByLabelText('Name'), 'Ciorbă');
    await fireEvent.press(screen.getByText('Add to fridge'));
    expect(onCreate).toHaveBeenCalledWith(
      expect.objectContaining({
        category: 'ready-meals',
        expiry_date: addDays(today(), 3),
        is_leftover: true,
      }),
    );
  });

  it('does not save without a name or with a bad quantity', async () => {
    const { onCreate } = await renderForm();
    await fireEvent.press(screen.getByText('Add to fridge'));
    await fireEvent.changeText(screen.getByLabelText('Name'), 'Eggs');
    await fireEvent.changeText(screen.getByLabelText('Quantity'), '0');
    await fireEvent.press(screen.getByText('Add to fridge'));
    expect(onCreate).not.toHaveBeenCalled();
  });

  it('edits an item; a changed date becomes manual', async () => {
    const item = sampleItems(today())[0];
    const { onUpdate } = await renderForm({ item });
    expect(screen.getByDisplayValue('Lapte Zuzu 1.5%')).toBeTruthy();
    await fireEvent.press(screen.getByText('1 week'));
    await fireEvent.press(screen.getByText('Save'));
    expect(onUpdate).toHaveBeenCalledWith({
      name: 'Lapte Zuzu 1.5%',
      category: 'dairy',
      quantity: 1,
      unit: 'l',
      expiry_date: addDays(today(), 7),
      expiry_source: 'manual',
    });
  });

  it('keeps the expiry source when only the name changes', async () => {
    const item = sampleItems(today())[0];
    const { onUpdate } = await renderForm({ item });
    await fireEvent.changeText(screen.getByLabelText('Name'), 'Lapte');
    await fireEvent.press(screen.getByText('Save'));
    expect(onUpdate.mock.calls[0][0]).not.toHaveProperty('expiry_source');
  });

  it('marks an item as eaten from the edit screen', async () => {
    const { onSetStatus, onDone } = await renderForm({ item: sampleItems(today())[0] });
    await fireEvent.press(screen.getByText('✓ Eaten'));
    expect(onSetStatus).toHaveBeenCalledWith('consumed');
    expect(onDone).toHaveBeenCalled();
  });

  it('shows the error and stays open when saving fails', async () => {
    const onCreate = jest.fn(async () => {
      throw new Error('new row violates row-level security policy');
    });
    const { onDone } = await renderForm({ onCreate });
    await fireEvent.changeText(screen.getByLabelText('Name'), 'Milk');
    await fireEvent.press(screen.getByText('Add to fridge'));
    expect(await screen.findByText('new row violates row-level security policy')).toBeTruthy();
    expect(onDone).not.toHaveBeenCalled();
  });
});
