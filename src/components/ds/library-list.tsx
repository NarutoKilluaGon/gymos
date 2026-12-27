import React, { useMemo, useState } from "react";
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { Q } from "@/constants/quiet";

export type LibraryItem = {
  id: string;
  name: string;
  sub?: string;
  rightValue?: string;
  category?: string;
  uses?: number;
  lastUsedAt?: string;
  archived?: boolean;
};

export type LibraryScopeTab = {
  id: string;
  label: string;
};

export type LibraryListProps<T extends LibraryItem = LibraryItem> = {
  accentColor: string;
  items: T[];
  scopeTabs: LibraryScopeTab[];
  selectedScope: string;
  onSelectScope: (scopeId: string) => void;
  searchPlaceholder?: string;
  onSelectItem: (item: T) => void;
  onAddItem?: () => void;
  addLabel?: string;
  onRestoreItem?: (item: T) => void;
  onDeleteItem?: (item: T) => void;
  headerRight?: React.ReactNode;
};

export function LibraryList<T extends LibraryItem>({
  accentColor,
  items,
  scopeTabs,
  selectedScope,
  onSelectScope,
  searchPlaceholder = "Search...",
  onSelectItem,
  onAddItem,
  addLabel = "+ Add",
  onRestoreItem,
  onDeleteItem,
  headerRight,
}: LibraryListProps<T>) {
  const [query, setQuery] = useState("");
  const [isFocused, setIsFocused] = useState(false);
  const [showArchived, setShowArchived] = useState(false);

  const activeItems = useMemo(
    () => items.filter((item) => (showArchived ? item.archived : !item.archived)),
    [items, showArchived],
  );

  const hasArchivedItems = useMemo(
    () => items.some((item) => item.archived),
    [items],
  );

  const filteredItems = useMemo(() => {
    let result = activeItems;
    if (selectedScope && selectedScope !== "all") {
      result = result.filter(
        (item) => item.category?.toLowerCase() === selectedScope.toLowerCase(),
      );
    }
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      result = result.filter(
        (item) =>
          item.name.toLowerCase().includes(q) ||
          item.sub?.toLowerCase().includes(q),
      );
    }
    return result;
  }, [activeItems, selectedScope, query]);

  // Derived Recent and Most used when search is empty and not viewing archived
  const recentItems = useMemo(() => {
    if (query.trim() || showArchived) return [];
    return [...activeItems]
      .filter((i) => Boolean(i.lastUsedAt))
      .sort(
        (a, b) =>
          new Date(b.lastUsedAt!).getTime() - new Date(a.lastUsedAt!).getTime(),
      )
      .slice(0, 3);
  }, [activeItems, query, showArchived]);

  const mostUsedItems = useMemo(() => {
    if (query.trim() || showArchived) return [];
    const recentIds = new Set(recentItems.map((r) => r.id));
    return [...activeItems]
      .filter((i) => typeof i.uses === "number" && i.uses > 0 && !recentIds.has(i.id))
      .sort((a, b) => (b.uses ?? 0) - (a.uses ?? 0))
      .slice(0, 3);
  }, [activeItems, query, recentItems, showArchived]);

  const renderRow = (item: T) => {
    return (
      <Pressable
        key={item.id}
        onPress={() => onSelectItem(item)}
        style={styles.row}
        accessibilityRole="button"
        accessibilityLabel={item.name}
      >
        <View style={styles.rowLeft}>
          <Text style={styles.rowTitle} numberOfLines={1}>
            {item.name}
          </Text>
          {item.sub ? (
            <Text style={styles.rowSub} numberOfLines={1}>
              {item.sub}
            </Text>
          ) : null}
        </View>
        <View style={styles.rowRight}>
          {item.rightValue ? (
            <Text style={styles.rowRightValue}>{item.rightValue}</Text>
          ) : null}
          {showArchived && onRestoreItem ? (
            <Pressable
              onPress={(e) => {
                e.stopPropagation();
                onRestoreItem(item);
              }}
              hitSlop={8}
              style={styles.restoreButton}
              accessibilityRole="button"
              accessibilityLabel={`Restore ${item.name}`}
            >
              <Text style={styles.restoreText}>Restore</Text>
            </Pressable>
          ) : null}
        </View>
      </Pressable>
    );
  };

  const isBrowsingRoot = !query.trim() && !showArchived && selectedScope === "all";

  return (
    <View style={styles.container}>
      {/* Search Bar (56dp outline) */}
      <View
        style={[
          styles.searchBox,
          isFocused && { borderColor: accentColor },
        ]}
      >
        <TextInput
          value={query}
          onChangeText={setQuery}
          onFocus={() => setIsFocused(true)}
          onBlur={() => setIsFocused(false)}
          placeholder={searchPlaceholder}
          placeholderTextColor={Q.color.mute}
          style={styles.searchInput}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
          accessibilityLabel={searchPlaceholder}
        />
        {query.length > 0 ? (
          <Pressable
            onPress={() => setQuery("")}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel="Clear search"
          >
            <Text style={styles.clearText}>×</Text>
          </Pressable>
        ) : null}
      </View>

      {/* Scope Text Tabs */}
      {scopeTabs.length > 0 ? (
        <View style={styles.tabsContainer}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.tabsContent}
          >
            {scopeTabs.map((tab) => {
              const active = selectedScope === tab.id;
              return (
                <Pressable
                  key={tab.id}
                  onPress={() => onSelectScope(tab.id)}
                  style={[
                    styles.tabButton,
                    active && styles.tabButtonActive,
                  ]}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                >
                  <Text
                    style={[
                      styles.tabText,
                      active && styles.tabTextActive,
                    ]}
                  >
                    {tab.label}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>
      ) : null}

      {/* Primary Ink Add Button (pinned above list for instant access) */}
      {onAddItem ? (
        <View style={styles.footer}>
          <Pressable
            onPress={onAddItem}
            style={styles.addButton}
            accessibilityRole="button"
            accessibilityLabel={addLabel}
          >
            <Text style={styles.addButtonText}>{addLabel}</Text>
          </Pressable>
        </View>
      ) : null}

      {/* Content List */}
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {isBrowsingRoot ? (
          <>
            {recentItems.length > 0 ? (
              <View style={styles.section}>
                <Text style={styles.sectionLabel}>Recent</Text>
                {recentItems.map(renderRow)}
              </View>
            ) : null}

            {mostUsedItems.length > 0 ? (
              <View style={styles.section}>
                <Text style={styles.sectionLabel}>Most used</Text>
                {mostUsedItems.map(renderRow)}
              </View>
            ) : null}

            <View style={styles.section}>
              <Text style={styles.sectionLabel}>All</Text>
              {filteredItems.map(renderRow)}
            </View>
          </>
        ) : (
          <View style={styles.section}>
            {filteredItems.length === 0 ? (
              <Text style={styles.emptyText}>No items found.</Text>
            ) : (
              filteredItems.map(renderRow)
            )}
          </View>
        )}

        {/* Archive toggle */}
        {hasArchivedItems ? (
          <View style={styles.archiveToggleContainer}>
            <Pressable
              onPress={() => setShowArchived((prev) => !prev)}
              hitSlop={8}
              accessibilityRole="button"
            >
              <Text style={styles.archiveToggleText}>
                {showArchived ? "Hide archived" : "Show archived"}
              </Text>
            </Pressable>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Q.color.bg,
  },
  searchBox: {
    height: 56,
    borderWidth: 1,
    borderColor: Q.color.lineStrong,
    borderRadius: 14,
    backgroundColor: "transparent",
    paddingHorizontal: 16,
    marginHorizontal: 24,
    marginTop: 12,
    marginBottom: 8,
    flexDirection: "row",
    alignItems: "center",
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
    color: Q.color.ink,
    fontVariant: ["tabular-nums"],
  },
  clearText: {
    fontSize: 20,
    color: Q.color.mute,
    paddingLeft: 8,
  },
  tabsContainer: {
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
    marginBottom: 4,
  },
  tabsContent: {
    paddingHorizontal: 24,
    gap: 20,
    flexDirection: "row",
    alignItems: "center",
  },
  tabButton: {
    paddingVertical: 12,
    borderBottomWidth: 2,
    borderBottomColor: "transparent",
  },
  tabButtonActive: {
    borderBottomColor: Q.color.ink,
  },
  tabText: {
    fontSize: 14,
    color: Q.color.mute,
  },
  tabTextActive: {
    color: Q.color.ink,
    fontWeight: "600",
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingBottom: 24,
  },
  section: {
    marginTop: 16,
  },
  sectionLabel: {
    fontSize: 13,
    color: Q.color.mute,
    marginBottom: 8,
    paddingHorizontal: 4,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 14,
    paddingHorizontal: 4,
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
  },
  rowLeft: {
    flex: 1,
    paddingRight: 12,
  },
  rowTitle: {
    fontSize: 16,
    fontWeight: "500",
    color: Q.color.ink,
  },
  rowSub: {
    fontSize: 13,
    color: Q.color.mute,
    marginTop: 3,
  },
  rowRight: {
    alignItems: "flex-end",
  },
  rowRightValue: {
    fontSize: 14,
    color: Q.color.mute,
    fontVariant: ["tabular-nums"],
  },
  restoreButton: {
    marginTop: 4,
  },
  restoreText: {
    fontSize: 12,
    color: Q.color.ink,
    textDecorationLine: "underline",
  },
  emptyText: {
    fontSize: 14,
    color: Q.color.mute,
    textAlign: "center",
    marginTop: 32,
  },
  archiveToggleContainer: {
    alignItems: "center",
    paddingVertical: 20,
  },
  archiveToggleText: {
    fontSize: 13,
    color: Q.color.mute,
    textDecorationLine: "underline",
  },
  footer: {
    paddingHorizontal: 24,
    paddingVertical: 16,
    borderTopWidth: 1,
    borderTopColor: Q.color.line,
    backgroundColor: Q.color.bg,
  },
  addButton: {
    height: 58,
    backgroundColor: Q.color.ink,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  addButtonText: {
    fontSize: 16,
    fontWeight: "600",
    color: Q.color.bg,
  },
});
