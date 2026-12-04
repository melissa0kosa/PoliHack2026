import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { Accent, ExpiryColors, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  CATEGORIES,
  CATEGORY_INFO,
  LEFTOVER_SHELF_LIFE_DAYS,
  isCategory,
  type Category,
} from '@/lib/categories';
import { addDays, daysUntil, expiryLabel, formatDate, today as todayISO } from '@/lib/expiry';
import type { Item, ItemPatch, ItemStatus, NewItem } from '@/lib/items';

import { DatePickerButton } from './date-picker-button';
import { ThemedText } from './themed-text';

type Props = {
  /** The item being edited; omit to add a new one. */
  item?: Item;
  /** For a new item: a cooked leftover (3-day default expiry). */
  leftover?: boolean;
  onCreate: (item: NewItem) => Promise<unknown>;
  onUpdate: (patch: ItemPatch) => Promise<unknown>;
  onSetStatus?: (status: ItemStatus) => Promise<unknown>;
  onDelete?: () => void;
  /** Called after a successful save or status change. */
  onDone: () => void;
};

const QUICK_DAYS: [string, number][] = [
  ['Today', 0],
  ['Tomorrow', 1],
  ['3 days', 3],
  ['1 week', 7],
  ['2 weeks', 14],
];

function defaultExpiry(category: Category, leftover: boolean, from: string): string {
  return addDays(from, leftover ? LEFTOVER_SHELF_LIFE_DAYS : CATEGORY_INFO[category].shelfLifeDays);
}

/** Parses "1", "0.5" or "0,5" (Romanian decimal comma); null if not a positive number. */
export function parseQuantity(text: string): number | null {
  const n = Number(text.trim().replace(',', '.'));
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Add or edit one fridge item. */
export function ItemForm({ item, leftover = false, onCreate, onUpdate, onSetStatus, onDelete, onDone }: Props) {
  const theme = useTheme();
  const today = todayISO();
  const isLeftover = item ? item.is_leftover : leftover;

  const [name, setName] = useState(item?.name ?? '');
  const [category, setCategory] = useState<Category>(
    item && isCategory(item.category) ? item.category : leftover ? 'ready-meals' : 'other',
  );
  const [quantity, setQuantity] = useState(item ? String(item.quantity) : '1');
  const [unit, setUnit] = useState(item?.unit ?? '');
  const [expiry, setExpiry] = useState<string | null>(
    item ? item.expiry_date : defaultExpiry(category, leftover, today),
  );
  /** Whether the user chose the date (saved as `manual`) or kept the suggestion. */
  const [expiryTouched, setExpiryTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const qty = parseQuantity(quantity);
  const canSave = name.trim() !== '' && qty !== null && !saving;

  const pickCategory = (next: Category) => {
    setCategory(next);
    // A new product's suggested date follows its category until the user picks one.
    if (!item && !expiryTouched) setExpiry(defaultExpiry(next, isLeftover, today));
  };

  const pickExpiry = (next: string) => {
    setExpiry(next);
    setExpiryTouched(true);
  };

  const run = async (action: () => Promise<unknown>) => {
    setSaving(true);
    setError(null);
    try {
      await action();
      onDone();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
      setSaving(false);
    }
  };

  const save = () => {
    if (!canSave || qty === null) return;
    const fields = {
      name: name.trim(),
      category,
      quantity: qty,
      unit: unit.trim() || null,
      expiry_date: expiry,
    };
    if (item) {
      const patch: ItemPatch = { ...fields };
      if (expiry !== item.expiry_date) patch.expiry_source = 'manual';
      run(() => onUpdate(patch));
    } else {
      run(() =>
        onCreate({
          ...fields,
          expiry_source: expiryTouched ? 'manual' : 'suggested',
          is_leftover: isLeftover,
        }),
      );
    }
  };

  const inputStyle = [styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }];
  const days = daysUntil(expiry, today);

  return (
    <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
      <Field label={isLeftover ? 'Dish' : 'Product'}>
        <TextInput
          value={name}
          onChangeText={setName}
          placeholder={isLeftover ? 'e.g. Chicken soup' : 'e.g. Milk 1.5%'}
          placeholderTextColor={theme.textSecondary}
          autoFocus={!item}
          returnKeyType="done"
          accessibilityLabel="Name"
          style={inputStyle}
        />
      </Field>

      <Field label="Category">
        <View style={styles.chips}>
          {CATEGORIES.map((c) => (
            <Chip
              key={c}
              label={`${CATEGORY_INFO[c].emoji} ${CATEGORY_INFO[c].label}`}
              selected={c === category}
              onPress={() => pickCategory(c)}
            />
          ))}
        </View>
      </Field>

      <View style={styles.row}>
        <Field label="Quantity" style={styles.flex}>
          <TextInput
            value={quantity}
            onChangeText={setQuantity}
            keyboardType="decimal-pad"
            accessibilityLabel="Quantity"
            style={inputStyle}
          />
        </Field>
        <Field label="Unit (optional)" style={styles.flex}>
          <TextInput
            value={unit}
            onChangeText={setUnit}
            placeholder="kg, l, pcs…"
            placeholderTextColor={theme.textSecondary}
            autoCapitalize="none"
            accessibilityLabel="Unit"
            style={inputStyle}
          />
        </Field>
      </View>

      <Field label="Expires">
        <ThemedText testID="expiry-summary">
          {expiry ? `${formatDate(expiry)}  ·  ${expiryLabel(days)}` : 'No expiry date'}
          {!item && !expiryTouched && expiry ? '  (suggested)' : ''}
        </ThemedText>
        <View style={styles.chips}>
          {QUICK_DAYS.map(([label, n]) => {
            const date = addDays(today, n);
            return <Chip key={label} label={label} selected={expiry === date} onPress={() => pickExpiry(date)} />;
          })}
        </View>
        <DatePickerButton value={expiry ?? today} onChange={pickExpiry} />
      </Field>

      {error && (
        <ThemedText type="small" style={{ color: ExpiryColors.expired.fg }}>
          {error}
        </ThemedText>
      )}

      <Pressable
        onPress={save}
        disabled={!canSave}
        accessibilityRole="button"
        accessibilityState={{ disabled: !canSave }}
        style={[styles.primary, { opacity: canSave ? 1 : 0.4 }]}>
        <ThemedText type="smallBold" style={styles.primaryText}>
          {item ? 'Save' : 'Add to fridge'}
        </ThemedText>
      </Pressable>

      {item && onSetStatus && (
        <View style={styles.row}>
          <Secondary label="✓ Eaten" color={ExpiryColors.ok.fg} onPress={() => run(() => onSetStatus('consumed'))} />
          <Secondary
            label="🗑 Wasted"
            color={ExpiryColors.expired.fg}
            onPress={() => run(() => onSetStatus('wasted'))}
          />
        </View>
      )}
      {item && onDelete && (
        <Pressable onPress={onDelete} accessibilityRole="button" style={styles.delete}>
          <ThemedText type="small" themeColor="textSecondary">
            Delete (added by mistake)
          </ThemedText>
        </Pressable>
      )}
    </ScrollView>
  );
}

function Field({ label, children, style }: { label: string; children: React.ReactNode; style?: object }) {
  return (
    <View style={[styles.field, style]}>
      <ThemedText type="smallBold" themeColor="textSecondary">
        {label}
      </ThemedText>
      {children}
    </View>
  );
}

function Chip({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={[
        styles.chip,
        { backgroundColor: selected ? Accent : theme.backgroundElement },
      ]}>
      <ThemedText type="small" style={selected ? styles.chipSelectedText : undefined}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

function Secondary({ label, color, onPress }: { label: string; color: string; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={[styles.secondary, { borderColor: color }]}>
      <ThemedText type="smallBold" style={{ color }}>
        {label}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  content: { padding: Spacing.four, gap: Spacing.four, paddingBottom: Spacing.six },
  field: { gap: Spacing.two },
  row: { flexDirection: 'row', gap: Spacing.three },
  flex: { flex: 1 },
  input: { fontSize: 16, paddingHorizontal: Spacing.three, paddingVertical: Spacing.three, borderRadius: 10 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: { paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, borderRadius: 999 },
  chipSelectedText: { color: '#ffffff' },
  primary: { backgroundColor: Accent, borderRadius: 12, paddingVertical: Spacing.three, alignItems: 'center' },
  primaryText: { color: '#ffffff', fontSize: 16 },
  secondary: {
    flex: 1,
    borderWidth: 1.5,
    borderRadius: 12,
    paddingVertical: Spacing.three,
    alignItems: 'center',
  },
  delete: { alignItems: 'center', paddingVertical: Spacing.two },
});
