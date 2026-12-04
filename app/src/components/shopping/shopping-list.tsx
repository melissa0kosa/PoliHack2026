import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  SectionList,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { ThemedView } from '@/components/themed-view';
import { Accent, BottomTabInset, ExpiryColors, MaxContentWidth, Spacing } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { ShoppingEntry, ShoppingRepo, Suggestion } from '@/lib/shopping';
import { useShopping } from '@/lib/use-shopping';

import { ShoppingRow } from './shopping-row';

type Row = { kind: 'suggestion'; s: Suggestion } | { kind: 'entry'; e: ShoppingEntry };
type Section = { key: 'suggestions' | 'toBuy' | 'bought'; title: string; data: Row[] };

/** The Shopping tab (issue #12): learned suggestions, the list, favourites and offers. */
export function ShoppingList({ repo }: { repo?: ShoppingRepo }) {
  const theme = useTheme();
  const shop = useShopping(repo);
  const [draft, setDraft] = useState('');

  const toBuy = useMemo(() => shop.entries.filter((e) => !e.checked), [shop.entries]);
  const bought = useMemo(() => shop.entries.filter((e) => e.checked), [shop.entries]);

  const sections = useMemo(() => {
    const out: Section[] = [];
    if (shop.suggestions.length)
      out.push({ key: 'suggestions', title: 'Suggestions', data: shop.suggestions.map((s) => ({ kind: 'suggestion', s })) });
    if (toBuy.length) out.push({ key: 'toBuy', title: 'To buy', data: toBuy.map((e) => ({ kind: 'entry', e })) });
    if (bought.length) out.push({ key: 'bought', title: 'Bought', data: bought.map((e) => ({ kind: 'entry', e })) });
    return out;
  }, [shop.suggestions, toBuy, bought]);

  const summary = [
    toBuy.length ? `${toBuy.length} to buy` : null,
    shop.suggestions.length
      ? `${shop.suggestions.length} suggestion${shop.suggestions.length === 1 ? '' : 's'}`
      : null,
  ]
    .filter(Boolean)
    .join('  ·  ');

  const submit = () => {
    const name = draft;
    setDraft('');
    shop.addManual(name);
  };

  const renderRow = ({ item }: { item: Row }) => {
    if (item.kind === 'suggestion') {
      const s = item.s;
      return (
        <ShoppingRow
          testID={`suggestion-${s.product_key}`}
          name={s.name}
          category={s.category}
          reason={s.reason}
          hint={s.hint}
          offer={shop.offers.get(s.product_key)}
          favorite={shop.favorites.has(s.product_key)}
          onToggleFavorite={() => shop.toggleFavorite(s)}
          onAdd={() => shop.addSuggestion(s)}
        />
      );
    }
    const e = item.e;
    return (
      <ShoppingRow
        testID={`entry-${e.id}`}
        name={e.name}
        category={e.category}
        reason={e.reason}
        offer={shop.offers.get(e.product_key)}
        favorite={shop.favorites.has(e.product_key)}
        onToggleFavorite={() => shop.toggleFavorite(e)}
        checked={e.checked}
        onToggleChecked={() => shop.toggleChecked(e)}
        onRemove={() => shop.remove(e)}
      />
    );
  };

  let body;
  if (shop.status === 'loading') {
    body = <ActivityIndicator style={styles.center} accessibilityLabel="Loading your shopping list" />;
  } else if (shop.status === 'error') {
    body = (
      <View style={styles.center}>
        <ThemedText style={styles.centerText}>Could not load your shopping list</ThemedText>
        <ThemedText type="small" themeColor="textSecondary" style={styles.centerText}>
          {shop.error}
        </ThemedText>
        <Pressable onPress={shop.refresh} accessibilityRole="button" style={styles.button}>
          <ThemedText type="smallBold" style={styles.buttonText}>
            Try again
          </ThemedText>
        </Pressable>
      </View>
    );
  } else {
    body = (
      <SectionList
        sections={sections}
        keyExtractor={(row) => (row.kind === 'suggestion' ? `s-${row.s.product_key}` : `e-${row.e.id}`)}
        renderItem={renderRow}
        renderSectionHeader={({ section }) => (
          <ThemedView style={styles.sectionHeader}>
            <ThemedText type="smallBold" themeColor="textSecondary">
              {section.title.toUpperCase()}
            </ThemedText>
            {section.key === 'suggestions' && (
              <ThemedText type="small" themeColor="textSecondary">
                Learned from what you buy
              </ThemedText>
            )}
            {section.key === 'bought' && (
              <Pressable onPress={shop.clearChecked} accessibilityRole="button" hitSlop={8}>
                <ThemedText type="smallBold" style={{ color: Accent }}>
                  Clear
                </ThemedText>
              </Pressable>
            )}
          </ThemedView>
        )}
        ItemSeparatorComponent={() => (
          <View style={[styles.separator, { backgroundColor: theme.backgroundElement }]} />
        )}
        stickySectionHeadersEnabled={false}
        // Shopping lists are short; render them in one go (headers count as rows).
        initialNumToRender={30}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={shop.refreshing} onRefresh={shop.refresh} />}
        contentContainerStyle={sections.length === 0 ? styles.emptyContainer : styles.listContent}
        ListEmptyComponent={
          <View style={styles.center}>
            <ThemedText style={styles.bigEmoji}>🛒</ThemedText>
            <ThemedText style={styles.centerText}>Nothing to buy yet</ThemedText>
            <ThemedText type="small" themeColor="textSecondary" style={styles.centerText}>
              Suggestions appear as the app learns what you buy. Add anything above.
            </ThemedText>
          </View>
        }
      />
    );
  }

  return (
    <ThemedView style={styles.container}>
      <SafeAreaView edges={['top']} style={styles.safeArea}>
        <View style={styles.header}>
          <ThemedText type="subtitle">Shopping list</ThemedText>
          {!!summary && (
            <ThemedText type="small" themeColor="textSecondary">
              {summary}
            </ThemedText>
          )}
          {shop.status === 'ready' && shop.error && (
            <ThemedText type="small" style={{ color: ExpiryColors.expired.fg }}>
              {shop.error}
            </ThemedText>
          )}
        </View>

        <View style={[styles.addRow, { backgroundColor: theme.backgroundElement }]}>
          <TextInput
            value={draft}
            onChangeText={setDraft}
            onSubmitEditing={submit}
            placeholder="Add an item…"
            placeholderTextColor={theme.textSecondary}
            accessibilityLabel="New item name"
            returnKeyType="done"
            style={[styles.input, { color: theme.text }]}
          />
          <Pressable
            onPress={submit}
            disabled={!draft.trim()}
            accessibilityRole="button"
            accessibilityLabel="Add item"
            style={[styles.addButton, !draft.trim() && styles.disabled]}>
            <ThemedText type="smallBold" style={styles.buttonText}>
              Add
            </ThemedText>
          </Pressable>
        </View>

        {body}
      </SafeAreaView>
    </ThemedView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  safeArea: { flex: 1, width: '100%', maxWidth: MaxContentWidth, alignSelf: 'center' },
  header: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.two, gap: Spacing.half },
  addRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: Spacing.three,
    marginBottom: Spacing.two,
    paddingLeft: Spacing.three,
    padding: Spacing.one,
    borderRadius: 999,
    gap: Spacing.two,
  },
  input: { flex: 1, fontSize: 16, paddingVertical: Spacing.two },
  addButton: {
    backgroundColor: Accent,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: 999,
  },
  disabled: { opacity: 0.4 },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.four,
    paddingBottom: Spacing.one,
  },
  listContent: { paddingBottom: BottomTabInset + Spacing.five },
  emptyContainer: { flexGrow: 1, paddingBottom: BottomTabInset },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: Spacing.five + Spacing.three },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: Spacing.two, padding: Spacing.four },
  centerText: { textAlign: 'center' },
  bigEmoji: { fontSize: 56, lineHeight: 64 },
  button: {
    marginTop: Spacing.three,
    backgroundColor: Accent,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
    borderRadius: 999,
  },
  buttonText: { color: '#ffffff' },
});
