import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Accent, ExpiryColors, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { categoryInfo } from '@/lib/categories';
import { offerLabel, type Offer } from '@/lib/offers';
import type { ShoppingReason } from '@/lib/shopping';

/** Why a product is on the list or suggested, as a short tag. Manual entries have none. */
export function reasonLabel(reason: ShoppingReason): string | null {
  switch (reason) {
    case 'runningOut':
      return 'Running out';
    case 'favorite':
      return 'Favourite';
    case 'frequent':
      return 'Often bought';
    default:
      return null;
  }
}

type Props = {
  testID: string;
  name: string;
  category: string;
  reason: ShoppingReason;
  hint?: string | null;
  offer?: Offer;
  favorite: boolean;
  onToggleFavorite: () => void;
  /** List entries: tick box. */
  checked?: boolean;
  onToggleChecked?: () => void;
  /** List entries: delete button. */
  onRemove?: () => void;
  /** Suggestions: add to list button. */
  onAdd?: () => void;
};

/** One product on the shopping list, or one suggestion. */
export function ShoppingRow(p: Props) {
  const theme = useTheme();
  const info = categoryInfo(p.category);
  const tag = reasonLabel(p.reason);
  const isEntry = p.onToggleChecked !== undefined;

  return (
    <View testID={p.testID} style={styles.row}>
      {isEntry ? (
        <Pressable
          onPress={p.onToggleChecked}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: !!p.checked }}
          accessibilityLabel={p.name}
          hitSlop={8}
          style={[styles.box, { borderColor: p.checked ? Accent : theme.textSecondary }, p.checked && styles.boxOn]}>
          {p.checked && <ThemedText style={styles.tick}>✓</ThemedText>}
        </Pressable>
      ) : (
        <ThemedText style={styles.emoji}>{info.emoji}</ThemedText>
      )}

      <View style={styles.main}>
        <ThemedText
          numberOfLines={1}
          themeColor={p.checked ? 'textSecondary' : undefined}
          style={p.checked && styles.done}>
          {p.name}
        </ThemedText>
        {!p.checked && (tag || p.hint) && (
          <View style={styles.tags}>
            {tag && (
              <View style={[styles.tag, { backgroundColor: theme.backgroundElement }]}>
                <ThemedText type="small" themeColor="textSecondary">
                  {tag}
                </ThemedText>
              </View>
            )}
            {p.hint === 'buy less' && (
              <View style={[styles.tag, { backgroundColor: ExpiryColors.soon.bg }]}>
                <ThemedText type="small" style={{ color: ExpiryColors.soon.fg }}>
                  Buy less: often thrown away
                </ThemedText>
              </View>
            )}
          </View>
        )}
        {!p.checked && p.offer && (
          <ThemedText type="small" style={{ color: ExpiryColors.ok.fg }} numberOfLines={1}>
            {offerLabel(p.offer)}
          </ThemedText>
        )}
      </View>

      <Pressable
        onPress={p.onToggleFavorite}
        accessibilityRole="button"
        accessibilityLabel={p.favorite ? `Remove ${p.name} from favourites` : `Add ${p.name} to favourites`}
        hitSlop={8}
        style={styles.iconButton}>
        <ThemedText style={[styles.icon, { color: p.favorite ? '#F5A623' : theme.textSecondary }]}>
          {p.favorite ? '★' : '☆'}
        </ThemedText>
      </Pressable>

      {p.onAdd && (
        <Pressable
          onPress={p.onAdd}
          accessibilityRole="button"
          accessibilityLabel={`Add ${p.name} to the list`}
          style={({ pressed }) => [styles.addButton, { opacity: pressed ? 0.8 : 1 }]}>
          <ThemedText type="smallBold" style={styles.addText}>
            + Add
          </ThemedText>
        </Pressable>
      )}

      {p.onRemove && (
        <Pressable
          onPress={p.onRemove}
          accessibilityRole="button"
          accessibilityLabel={`Delete ${p.name}`}
          hitSlop={8}
          style={styles.iconButton}>
          <ThemedText style={[styles.icon, { color: theme.textSecondary }]}>×</ThemedText>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.three,
  },
  emoji: { fontSize: 24, lineHeight: 30, width: 28, textAlign: 'center' },
  box: {
    width: 26,
    height: 26,
    marginHorizontal: 1,
    borderRadius: 7,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  boxOn: { backgroundColor: Accent },
  tick: { color: '#ffffff', fontSize: 16, lineHeight: 18, fontWeight: 700 },
  main: { flex: 1, gap: Spacing.one },
  done: { textDecorationLine: 'line-through' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one },
  tag: { paddingHorizontal: Spacing.two, paddingVertical: Spacing.half, borderRadius: 999 },
  iconButton: { minWidth: 32, alignItems: 'center' },
  icon: { fontSize: 22, lineHeight: 28 },
  addButton: {
    backgroundColor: Accent,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: 999,
  },
  addText: { color: '#ffffff' },
});
