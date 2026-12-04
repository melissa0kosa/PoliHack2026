import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { Accent, ExpiryColors, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { MIN_LONG_SIDE, type Photo, type PickResult } from '@/lib/photo';
import { ScanError, type ParsedReceipt, type ScanService } from '@/lib/receipt-scan';

import { ThemedText } from './themed-text';

type Props = {
  service: ScanService;
  pickPhoto: (source: 'camera' | 'gallery') => Promise<PickResult>;
  preparePhoto: (photo: Photo) => Promise<Photo>;
  onParsed: (receiptId: string, receipt: ParsedReceipt) => void;
  /** Shown when scans use the saved demo receipt instead of the real AI. */
  demo?: boolean;
};

type Phase = 'preparing' | 'uploading' | 'reading';

type State =
  | { step: 'pick'; notice?: string }
  | { step: 'working'; photo: Photo; phase: Phase }
  | { step: 'error'; photo: Photo; error: ScanError; receiptId?: string };

const PHASE_TEXT: Record<Phase, string> = {
  preparing: 'Preparing photo…',
  uploading: 'Uploading photo…',
  reading: 'Reading your receipt… this can take up to a minute.',
};

const TIPS = ['Lay the receipt flat', 'Use good light, no shadows', 'Fit the whole receipt in the frame'];

/** Receipt scan: camera or gallery → upload → parse-receipt → onParsed (then Review). */
export function ReceiptScanner({ service, pickPhoto, preparePhoto, onParsed, demo }: Props) {
  const theme = useTheme();
  const [state, setState] = useState<State>({ step: 'pick' });
  const mounted = useRef(true);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  /** Runs the scan; with a receiptId the photo is already uploaded and only the reading is retried. */
  const run = async (photo: Photo, uploadedId?: string) => {
    let receiptId = uploadedId;
    const set = (next: State) => mounted.current && setState(next);
    try {
      if (!receiptId) {
        set({ step: 'working', photo, phase: 'preparing' });
        const prepared = await preparePhoto(photo);
        set({ step: 'working', photo, phase: 'uploading' });
        receiptId = await service.upload(prepared.uri);
      }
      set({ step: 'working', photo, phase: 'reading' });
      const receipt = await service.parse(receiptId);
      if (receipt.products.length === 0) {
        throw new ScanError('unreadable', 'No food products found on this receipt. Try a clearer photo.');
      }
      if (mounted.current) onParsed(receiptId, receipt);
    } catch (e) {
      const error = e instanceof ScanError ? e : new ScanError('failed', 'Something went wrong. Check your connection and try again.');
      // An unreadable photo needs a new photo; anything else can retry the same upload.
      set({ step: 'error', photo, error, receiptId: error.kind === 'unreadable' ? undefined : receiptId });
    }
  };

  const pick = async (source: 'camera' | 'gallery') => {
    try {
      const result = await pickPhoto(source);
      if ('photo' in result) run(result.photo);
      else if ('denied' in result) {
        setState({ step: 'pick', notice: 'Camera access is off. Allow it in your phone settings, or choose a photo from the gallery.' });
      }
    } catch {
      setState({ step: 'pick', notice: 'Could not open the camera or gallery.' });
    }
  };

  if (state.step === 'pick') {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        <ThemedText style={styles.bigEmoji}>🧾</ThemedText>
        <ThemedText style={styles.center}>Photograph your receipt and we&apos;ll fill your fridge.</ThemedText>
        <View style={[styles.tips, { backgroundColor: theme.backgroundElement }]}>
          {TIPS.map((tip) => (
            <ThemedText key={tip} type="small">
              ✓ {tip}
            </ThemedText>
          ))}
        </View>
        {state.notice && (
          <ThemedText type="small" style={[styles.center, { color: ExpiryColors.expired.fg }]}>
            {state.notice}
          </ThemedText>
        )}
        <Button label="📷  Take photo" onPress={() => pick('camera')} />
        <Button label="🖼  Choose from gallery" onPress={() => pick('gallery')} secondary />
        {demo && (
          <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
            Demo mode: every scan returns a saved sample receipt.
          </ThemedText>
        )}
      </ScrollView>
    );
  }

  const lowRes = Math.max(state.photo.width, state.photo.height) < MIN_LONG_SIDE;

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Image
        source={{ uri: state.photo.uri }}
        style={[styles.preview, { backgroundColor: theme.backgroundElement }]}
        contentFit="contain"
        accessibilityLabel="Receipt photo"
      />
      {state.step === 'working' ? (
        <View style={styles.status} accessibilityLiveRegion="polite">
          <ActivityIndicator />
          <ThemedText style={styles.center}>{PHASE_TEXT[state.phase]}</ThemedText>
          {lowRes && (
            <ThemedText type="small" themeColor="textSecondary" style={styles.center}>
              This photo is small, so some products may be missed.
            </ThemedText>
          )}
        </View>
      ) : (
        <View style={styles.status}>
          <ThemedText style={[styles.center, { color: ExpiryColors.expired.fg }]}>{state.error.message}</ThemedText>
          {state.error.kind !== 'unreadable' && (
            <Button label="Try again" onPress={() => run(state.photo, state.receiptId)} />
          )}
          <Button
            label="Use another photo"
            onPress={() => setState({ step: 'pick' })}
            secondary={state.error.kind !== 'unreadable'}
          />
        </View>
      )}
    </ScrollView>
  );
}

function Button({ label, onPress, secondary }: { label: string; onPress: () => void; secondary?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.button,
        secondary ? styles.buttonSecondary : styles.buttonPrimary,
        { opacity: pressed ? 0.8 : 1 },
      ]}>
      <ThemedText type="smallBold" style={secondary ? { color: Accent } : styles.buttonPrimaryText}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.four, gap: Spacing.three, alignItems: 'stretch' },
  bigEmoji: { fontSize: 56, lineHeight: 64, textAlign: 'center' },
  center: { textAlign: 'center' },
  tips: { borderRadius: 12, padding: Spacing.three, gap: Spacing.one },
  preview: { width: '100%', height: 320, borderRadius: 12 },
  status: { gap: Spacing.three, alignItems: 'stretch', paddingTop: Spacing.two },
  button: { borderRadius: 12, paddingVertical: Spacing.three, alignItems: 'center' },
  buttonPrimary: { backgroundColor: Accent },
  buttonPrimaryText: { color: '#ffffff', fontSize: 16 },
  buttonSecondary: { borderWidth: 1.5, borderColor: Accent },
});
