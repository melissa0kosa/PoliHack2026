import { FunctionsHttpError } from '@supabase/supabase-js';

import type { Category } from './categories';
import { getConnection, isNetworkError } from './connection';
import { today } from './expiry';
import demoReceipt from './fixtures/demo-receipt.json';
import type { TypedSupabaseClient } from './supabase';

/** One product read from a receipt (contract of the `parse-receipt` edge function). */
export type ParsedProduct = {
  rawName: string;
  name: string;
  category: Category;
  quantity: number;
  unit: string | null;
  shelfLifeDays: number;
  /** The AI guessed part of this line (blurry, cut off) or it landed in "other": ask the user to check it. */
  uncertain?: boolean;
};

export type ParsedReceipt = {
  store: string | null;
  /** YYYY-MM-DD, or null when not readable. */
  purchaseDate: string | null;
  products: ParsedProduct[];
};

export type ScanErrorKind = 'unreadable' | 'busy' | 'failed' | 'offline';

export const OFFLINE_SCAN_MESSAGE =
  "You're offline. Reading a receipt needs an internet connection; you can still add items by hand.";

/** A scan failure with a message that can be shown to the user as is. */
export class ScanError extends Error {
  constructor(
    readonly kind: ScanErrorKind,
    message: string,
  ) {
    super(message);
    this.name = 'ScanError';
  }
}

/** Maps a `parse-receipt` HTTP status to what the user should do (see issue #5). */
export function scanErrorFromStatus(status: number | undefined): ScanError {
  if (status === 422) {
    return new ScanError('unreadable', 'Could not read this receipt. Try a clearer photo: flat, good light, whole receipt in frame.');
  }
  if (status === 503 || status === 429) {
    return new ScanError('busy', 'The receipt reader is busy right now. Try again in a minute.');
  }
  return new ScanError('failed', 'Something went wrong while reading the receipt. Please try again.');
}

/**
 * Receipt scanning in two steps, so a failed read can be retried without
 * uploading the photo again.
 */
export interface ScanService {
  /** Uploads the photo and creates the `receipts` row; returns the receipt id. */
  upload(photoUri: string): Promise<string>;
  /** Runs `parse-receipt` on an uploaded receipt. */
  parse(receiptId: string): Promise<ParsedReceipt>;
}

type Deps = {
  /** Reads a local file (`file://…`) into bytes. */
  readFile: (uri: string) => Promise<ArrayBuffer>;
  /** Random UUID for the file name. */
  uuid: () => string;
};

/** Turns "could not reach the server" into the offline message (issue #16). */
async function offlineAware<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (e) {
    if (e instanceof ScanError && e.kind !== 'failed') throw e;
    if (isNetworkError(e) || !getConnection().online) throw new ScanError('offline', OFFLINE_SCAN_MESSAGE);
    throw e;
  }
}

export function supabaseScanService(client: TypedSupabaseClient, deps: Deps): ScanService {
  return {
    upload: (photoUri) => offlineAware(async () => {
      const { data: session } = await client.auth.getSession();
      const userId = session.session?.user.id;
      if (!userId) throw new ScanError('failed', 'Not signed in. Check your connection and restart the app.');

      // Path rule from the storage policy: <user id>/<file name>.
      const path = `${userId}/${deps.uuid()}.jpg`;
      const bytes = await deps.readFile(photoUri);
      const { error: uploadError } = await client.storage
        .from('receipts')
        .upload(path, bytes, { contentType: 'image/jpeg' });
      if (uploadError) throw new ScanError('failed', `Could not upload the photo: ${uploadError.message}`);

      const { data, error } = await client.from('receipts').insert({ image_path: path }).select('id').single();
      if (error) throw new ScanError('failed', `Could not save the receipt: ${error.message}`);
      return data.id;
    }),

    parse: (receiptId) => offlineAware(async () => {
      const { data, error } = await client.functions.invoke<ParsedReceipt>('parse-receipt', {
        body: { receiptId },
      });
      if (error && !(error instanceof FunctionsHttpError) && isNetworkError(error)) {
        throw new ScanError('offline', OFFLINE_SCAN_MESSAGE);
      }
      if (error) {
        const status = error instanceof FunctionsHttpError ? (error.context as Response).status : undefined;
        throw scanErrorFromStatus(status);
      }
      if (!data || !Array.isArray(data.products)) throw scanErrorFromStatus(undefined);
      return data;
    }),
  };
}

/**
 * Offline / demo mode: returns a saved real answer (same fixture as the edge
 * function's DEMO_MODE) dated today, without uploading anything.
 */
export function demoScanService(delayMs = 1200): ScanService {
  const wait = () => new Promise((resolve) => setTimeout(resolve, delayMs));
  let next = 1;
  return {
    async upload() {
      await wait();
      return `demo-${next++}`;
    },
    async parse() {
      await wait();
      return { ...(demoReceipt as ParsedReceipt), purchaseDate: today() };
    },
  };
}

/**
 * Parsed receipts waiting for the Review screen, by receipt id. Kept in memory
 * so Review opens instantly (and works in demo mode); Review can also reload
 * a receipt's `lines` from the database.
 */
const pending = new Map<string, ParsedReceipt>();

export function setPendingReceipt(receiptId: string, receipt: ParsedReceipt): void {
  pending.set(receiptId, receipt);
}

export function getPendingReceipt(receiptId: string): ParsedReceipt | undefined {
  return pending.get(receiptId);
}

export function clearPendingReceipt(receiptId: string): void {
  pending.delete(receiptId);
}
