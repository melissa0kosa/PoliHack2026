import { useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, TextInput, View } from 'react-native';
import ReanimatedSwipeable from 'react-native-gesture-handler/ReanimatedSwipeable';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Accent, ExpiryColors, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { categoryInfo } from '@/lib/categories';
import { daysUntil, expiryLabel, expiryState, formatDate, today as todayISO } from '@/lib/expiry';
import type { NewItem } from '@/lib/items';
import type { ParsedReceipt } from '@/lib/receipt-scan';
import { draftsFromReceipt, suggestionBaseDate, toNewItems, type DraftItem } from '@/lib/review';

import { useDateSheet } from './date-sheet';
import { formatQuantity } from './item-row';
import { ThemedText } from './themed-text';

type Props = {
  receipt: ParsedReceipt;
  receiptId: string | null;
  onSubmit: (items: NewItem[]) => Promise<unknown>;
  /** Called after the products were added. */
  onDone: (count: number) => void;
  /** Overrides the native date picker (tests). */
  pickDate?: (value: string, onPick: (iso: string) => void) => void;
};

const UNDO_MS = 5000;

/** Review products (issue #6): check names and expiry dates, remove wrong lines, add all to the fridge. */
export function ReviewList({ receipt, receiptId, onSubmit, onDone, pickDate }: Props) {
  const theme = useTheme();
  const today = todayISO();
  const [drafts, setDrafts] = useState(() => draftsFromReceipt(receipt, today));
  const [removed, setRemoved] = useState<{ draft: DraftItem; index: number } | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const dateSheet = useDateSheet();
  const openDate = pickDate ?? dateSheet.open;

  const change = (key: string, patch: Partial<DraftItem>) =>
    setDrafts((list) => list.map((d) => (d.key === key ? { ...d, ...patch } : d)));

  const remove = (key: string) => {
    const index = drafts.findIndex((d) => d.key === key);
    if (index < 0) return;
    setRemoved({ draft: drafts[index], index });
    setDrafts((list) => list.filter((d) => d.key !== key));
    if (undoTimer.current) clearTimeout(undoTimer.current);
    undoTimer.current = setTimeout(() => setRemoved(null), UNDO_MS);
  };

  const undoRemove = () => {
    if (!removed) return;
    setDrafts((list) => [...list.slice(0, removed.index), removed.draft, ...list.slice(removed.index)]);
    setRemoved(null);
  };

  const emptyName = drafts.some((d) => d.name.trim() === '');
  const uncertainCount = drafts.filter((d) => d.uncertain).length;
  const canSave = drafts.length > 0 && !emptyName && !saving;

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    try {
      await onSubmit(toNewItems(drafts, receiptId));
      onDone(drafts.length);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not add the products. Please try again.');
      setSaving(false);
    }
  };

  const base = suggestionBaseDate(receipt.purchaseDate, today);
  const header = [receipt.store ?? 'Receipt', base === today ? 'bought today' : `bought ${formatDate(base)}`].join(' · ');

  return (
    <View style={styles.container}>
      <FlatList
        data={drafts}
        keyExtractor={(d) => d.key}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.header}>
            <ThemedText type="smallBold">{header}</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              Check the expiry dates (tap to change). Swipe left to remove a wrong line.
            </ThemedText>
            {uncertainCount > 0 && (
              <ThemedText type="small" style={{ color: ExpiryColors.soon.fg }}>
                {uncertainCount === 1
                  ? '1 line was hard to read. Check it, marked below.'
                  : `${uncertainCount} lines were hard to read. Check them, marked below.`}
              </ThemedText>
            )}
          </View>
        }
        ListEmptyComponent={
          <ThemedText themeColor="textSecondary" style={styles.empty}>
            No products left on this receipt.
          </ThemedText>
        }
        ItemSeparatorComponent={() => (
          <View style={[styles.separator, { backgroundColor: theme.backgroundElement }]} />
        )}
        renderItem={({ item }) => (
          <ReviewRow
            draft={item}
            today={today}
            onRename={(name) => change(item.key, { name, uncertain: false })}
            onPickDate={() =>
              openDate(item.expiry, (expiry) => change(item.key, { expiry, expirySource: 'manual', uncertain: false }))
            }
            onRemove={() => remove(item.key)}
          />
        )}
      />

      {removed && (
        <View style={[styles.undo, { backgroundColor: theme.text }]} testID="undo-bar">
          <ThemedText type="small" style={[styles.undoText, { color: theme.background }]} numberOfLines={1}>
            Removed {removed.draft.name || removed.draft.rawName}
          </ThemedText>
          <Pressable onPress={undoRemove} accessibilityRole="button" hitSlop={12}>
            <ThemedText type="smallBold" style={{ color: Accent }}>
              Undo
            </ThemedText>
          </Pressable>
        </View>
      )}

      <SafeAreaView edges={['bottom']} style={[styles.footer, { borderColor: theme.backgroundElement }]}>
        {error && (
          <ThemedText type="small" style={{ color: ExpiryColors.expired.fg }}>
            {error}
          </ThemedText>
        )}
        {emptyName && (
          <ThemedText type="small" style={{ color: ExpiryColors.expired.fg }}>
            Every product needs a name.
          </ThemedText>
        )}
        <Pressable
          onPress={save}
          disabled={!canSave}
          accessibilityRole="button"
          accessibilityState={{ disabled: !canSave, busy: saving }}
          style={[styles.primary, { opacity: canSave ? 1 : 0.4 }]}>
          {saving ? (
            <ActivityIndicator color="#ffffff" />
          ) : (
            <ThemedText type="smallBold" style={styles.primaryText}>
              {drafts.length === 1 ? 'Add 1 product to fridge' : `Add ${drafts.length} products to fridge`}
            </ThemedText>
          )}
        </Pressable>
      </SafeAreaView>
      {dateSheet.sheet}
    </View>
  );
}

type RowProps = {
  draft: DraftItem;
  today: string;
  onRename: (name: string) => void;
  onPickDate: () => void;
  onRemove: () => void;
};

function ReviewRow({ draft, today, onRename, onPickDate, onRemove }: RowProps) {
  const theme = useTheme();
  const days = daysUntil(draft.expiry, today);
  const colors = ExpiryColors[expiryState(days)];
  const showRaw = draft.rawName && draft.rawName.trim().toLowerCase() !== draft.name.trim().toLowerCase();

  return (
    <ReanimatedSwipeable
      friction={1.5}
      rightThreshold={80}
      overshootRight={false}
      renderRightActions={() => (
        <View style={[styles.removeAction, { backgroundColor: ExpiryColors.expired.fg }]}>
          <ThemedText type="smallBold" style={styles.white}>
            Remove
          </ThemedText>
        </View>
      )}
      onSwipeableOpen={onRemove}>
      <View
        testID={`review-${draft.key}`}
        style={[styles.row, { backgroundColor: draft.uncertain ? ExpiryColors.soon.bg : theme.background }]}
        accessible={false}
        accessibilityActions={[{ name: 'remove', label: 'Remove this line' }]}
        onAccessibilityAction={(e) => e.nativeEvent.actionName === 'remove' && onRemove()}>
        <ThemedText style={styles.emoji}>{categoryInfo(draft.category).emoji}</ThemedText>
        <View style={styles.main}>
          <TextInput
            value={draft.name}
            onChangeText={onRename}
            placeholder={draft.rawName || 'Product name'}
            placeholderTextColor={theme.textSecondary}
            accessibilityLabel={`Name for ${draft.rawName || 'product'}`}
            style={[styles.name, { color: theme.text }]}
          />
          {draft.uncertain && (
            <ThemedText type="smallBold" style={{ color: ExpiryColors.soon.fg }}>
              ⚠ Check this line
            </ThemedText>
          )}
          <ThemedText type="small" themeColor="textSecondary" numberOfLines={1}>
            {formatQuantity(draft)}
            {showRaw ? `  ·  ${draft.rawName}` : ''}
          </ThemedText>
        </View>
        <Pressable
          onPress={onPickDate}
          accessibilityRole="button"
          accessibilityLabel={`Expiry for ${draft.name}: ${formatDate(draft.expiry)}, ${expiryLabel(days)}. Change`}
          style={[styles.chip, { backgroundColor: colors.bg }]}>
          <ThemedText type="smallBold" style={{ color: colors.fg }}>
            {formatDate(draft.expiry)}
          </ThemedText>
          <ThemedText type="small" style={{ color: colors.fg }}>
            {draft.expirySource === 'manual' ? 'set by you' : 'suggested'}
          </ThemedText>
        </Pressable>
      </View>
    </ReanimatedSwipeable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  list: { paddingBottom: Spacing.six },
  header: { padding: Spacing.four, paddingBottom: Spacing.two, gap: Spacing.one },
  empty: { textAlign: 'center', padding: Spacing.five },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: Spacing.six },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
  },
  emoji: { fontSize: 26, lineHeight: 32 },
  main: { flex: 1 },
  name: { fontSize: 16, fontWeight: 500, paddingVertical: Spacing.one },
  chip: { alignItems: 'center', paddingHorizontal: Spacing.two, paddingVertical: Spacing.one, borderRadius: 10, minWidth: 92 },
  removeAction: { flex: 1, justifyContent: 'center', alignItems: 'flex-end', paddingHorizontal: Spacing.four },
  white: { color: '#ffffff' },
  undo: {
    position: 'absolute',
    left: Spacing.three,
    right: Spacing.three,
    bottom: 96,
    minHeight: 44,
    borderRadius: 12,
    paddingHorizontal: Spacing.three,
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
  },
  undoText: { flex: 1 },
  footer: { paddingHorizontal: Spacing.four, paddingTop: Spacing.three, gap: Spacing.two, borderTopWidth: StyleSheet.hairlineWidth },
  primary: { backgroundColor: Accent, borderRadius: 12, paddingVertical: Spacing.three, alignItems: 'center', marginBottom: Spacing.three },
  primaryText: { color: '#ffffff', fontSize: 16 },
});
