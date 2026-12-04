import { fireEvent, render, screen } from '@testing-library/react-native';

import { ReceiptScanner } from '@/components/receipt-scanner';
import type { Photo, PickResult } from '@/lib/photo';
import { ScanError, type ParsedReceipt, type ScanService } from '@/lib/receipt-scan';

jest.setTimeout(30_000);

const photo: Photo = { uri: 'file:///receipt.jpg', width: 3000, height: 4000 };
const receipt: ParsedReceipt = {
  store: 'Kaufland',
  purchaseDate: '2026-12-04',
  products: [{ rawName: 'OUA', name: 'Ouă', category: 'dairy', quantity: 10, unit: 'buc', shelfLifeDays: 21 }],
};

function fakeService(parseResults: (ParsedReceipt | Error)[]): ScanService & { upload: jest.Mock; parse: jest.Mock } {
  const results = [...parseResults];
  return {
    upload: jest.fn(async () => 'receipt-1'),
    parse: jest.fn(async () => {
      const next = results.shift()!;
      if (next instanceof Error) throw next;
      return next;
    }),
  };
}

async function renderScanner(service: ScanService, pick: PickResult = { photo }) {
  const onParsed = jest.fn();
  const pickPhoto = jest.fn(async () => pick);
  const preparePhoto = jest.fn(async (p: Photo) => ({ ...p, uri: 'file:///prepared.jpg' }));
  await render(<ReceiptScanner service={service} pickPhoto={pickPhoto} preparePhoto={preparePhoto} onParsed={onParsed} />);
  return { onParsed, pickPhoto, preparePhoto };
}

describe('ReceiptScanner', () => {
  it('shows photo tips and both sources', async () => {
    await renderScanner(fakeService([]));
    expect(screen.getByText('✓ Fit the whole receipt in the frame')).toBeTruthy();
    expect(screen.getByText('📷  Take photo')).toBeTruthy();
    expect(screen.getByText('🖼  Choose from gallery')).toBeTruthy();
  });

  it('uploads the prepared photo, reads it and hands over to Review', async () => {
    const service = fakeService([receipt]);
    const { onParsed, pickPhoto } = await renderScanner(service);
    await fireEvent.press(screen.getByText('🖼  Choose from gallery'));
    expect(pickPhoto).toHaveBeenCalledWith('gallery');
    await screen.findByLabelText('Receipt photo');
    await new Promise((r) => setTimeout(r, 0));
    expect(service.upload).toHaveBeenCalledWith('file:///prepared.jpg');
    expect(onParsed).toHaveBeenCalledWith('receipt-1', receipt);
  });

  it('retries a busy reader without uploading again', async () => {
    const service = fakeService([new ScanError('busy', 'The receipt reader is busy right now.'), receipt]);
    const { onParsed } = await renderScanner(service);
    await fireEvent.press(screen.getByText('📷  Take photo'));
    expect(await screen.findByText('The receipt reader is busy right now.')).toBeTruthy();
    await fireEvent.press(screen.getByText('Try again'));
    await new Promise((r) => setTimeout(r, 0));
    expect(service.upload).toHaveBeenCalledTimes(1);
    expect(service.parse).toHaveBeenCalledTimes(2);
    expect(onParsed).toHaveBeenCalledWith('receipt-1', receipt);
  });

  it('asks for a new photo when the receipt is unreadable', async () => {
    const service = fakeService([new ScanError('unreadable', 'Could not read this receipt.')]);
    await renderScanner(service);
    await fireEvent.press(screen.getByText('📷  Take photo'));
    expect(await screen.findByText('Could not read this receipt.')).toBeTruthy();
    expect(screen.queryByText('Try again')).toBeNull();
    await fireEvent.press(screen.getByText('Use another photo'));
    expect(screen.getByText('📷  Take photo')).toBeTruthy();
  });

  it('treats a receipt with no food as unreadable', async () => {
    await renderScanner(fakeService([{ ...receipt, products: [] }]));
    await fireEvent.press(screen.getByText('📷  Take photo'));
    expect(await screen.findByText(/No food products found/)).toBeTruthy();
  });

  it('explains when camera access is off', async () => {
    const service = fakeService([]);
    await renderScanner(service, { denied: true });
    await fireEvent.press(screen.getByText('📷  Take photo'));
    expect(await screen.findByText(/Camera access is off/)).toBeTruthy();
    expect(service.upload).not.toHaveBeenCalled();
  });

  it('does nothing when the picker is cancelled', async () => {
    const service = fakeService([]);
    await renderScanner(service, { cancelled: true });
    await fireEvent.press(screen.getByText('🖼  Choose from gallery'));
    expect(screen.getByText('📷  Take photo')).toBeTruthy();
    expect(service.upload).not.toHaveBeenCalled();
  });
});
