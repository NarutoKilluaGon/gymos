import React from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { ChevronLeft } from "lucide-react-native";
import { Q } from "@/constants/quiet";
import { HeroStat } from "@/components/ds/hero-stat";
import type { SavedFood } from "@/storage/repositories/saved-foods";

export type FoodDetailViewProps = {
  food: SavedFood;
  onBack: () => void;
  onLog: (food: SavedFood) => void;
  onEdit?: (food: SavedFood) => void;
  onArchive?: (food: SavedFood) => void;
  onRestore?: (food: SavedFood) => void;
  onDelete?: (food: SavedFood) => void;
  children?: React.ReactNode;
};

export function FoodDetailView({
  food,
  onBack,
  onLog,
  onEdit,
  onArchive,
  onRestore,
  onDelete,
  children,
}: FoodDetailViewProps) {
  const calories = food.calories ?? 0;
  const protein = food.protein ?? 0;
  const carbs = food.carbs ?? 0;
  const fat = food.fat ?? 0;
  const serving = food.qty || (food.servings ? `${food.servings} serving` : "1 serving");
  const uses = food.uses ?? 0;

  let lastLoggedText = "Never logged";
  if (food.lastUsedAt) {
    const d = new Date(food.lastUsedAt);
    if (!isNaN(d.getTime())) {
      lastLoggedText = `Last logged ${d.toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
      })}`;
    }
  }

  const handleDelete = () => {
    Alert.alert(
      "Delete food",
      `Are you sure you want to permanently delete "${food.name}"?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => onDelete?.(food),
        },
      ],
    );
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable
          onPress={onBack}
          hitSlop={12}
          style={styles.backButton}
          accessibilityRole="button"
          accessibilityLabel="Back"
        >
          <ChevronLeft size={22} color={Q.color.ink} strokeWidth={2} />
        </Pressable>
        <Text style={styles.headerTitle} numberOfLines={1}>
          {food.name}
        </Text>
        <Text style={styles.moduleName}>Foods</Text>
      </View>

      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Hero */}
        <View style={styles.heroSection}>
          <HeroStat
            value={String(calories)}
            unit="kcal"
            sentence={`Per ${serving}`}
          />
        </View>

        {/* Macros Breakdown */}
        <View style={styles.macrosSection}>
          <View style={styles.macroRow}>
            <Text style={styles.macroLabel}>Protein</Text>
            <Text style={styles.macroValue}>{protein} g</Text>
          </View>
          <View style={styles.macroRow}>
            <Text style={styles.macroLabel}>Carbs</Text>
            <Text style={styles.macroValue}>{carbs} g</Text>
          </View>
          <View style={styles.macroRow}>
            <Text style={styles.macroLabel}>Fat</Text>
            <Text style={styles.macroValue}>{fat} g</Text>
          </View>
        </View>

        {/* History / Usage Stats */}
        <View style={styles.metaSection}>
          <View style={styles.metaRow}>
            <Text style={styles.metaLabel}>Usage</Text>
            <Text style={styles.metaValue}>Logged {uses} time{uses === 1 ? "" : "s"}</Text>
          </View>
          <View style={styles.metaRow}>
            <Text style={styles.metaLabel}>Recent</Text>
            <Text style={styles.metaValue}>{lastLoggedText}</Text>
          </View>
        </View>

        {/* Action Links */}
        <View style={styles.linksSection}>
          {onEdit ? (
            <Pressable
              onPress={() => onEdit(food)}
              style={styles.linkButton}
              accessibilityRole="button"
              accessibilityLabel="Edit food"
            >
              <Text style={styles.linkText}>Edit</Text>
            </Pressable>
          ) : null}

          {food.archived ? (
            onRestore ? (
              <Pressable
                onPress={() => onRestore(food)}
                style={styles.linkButton}
                accessibilityRole="button"
                accessibilityLabel="Restore food"
              >
                <Text style={styles.linkText}>Restore</Text>
              </Pressable>
            ) : null
          ) : (
            onArchive ? (
              <Pressable
                onPress={() => onArchive(food)}
                style={styles.linkButton}
                accessibilityRole="button"
                accessibilityLabel="Archive food"
              >
                <Text style={styles.linkText}>Archive</Text>
              </Pressable>
            ) : null
          )}

          {onDelete ? (
            <Pressable
              onPress={handleDelete}
              style={styles.linkButton}
              accessibilityRole="button"
              accessibilityLabel="Delete food permanently"
            >
              <Text style={[styles.linkText, styles.deleteText]}>Delete permanently</Text>
            </Pressable>
          ) : null}
        </View>
      </ScrollView>

      {/* Primary Ink Log Button */}
      <View style={styles.footer}>
        <Pressable
          onPress={() => onLog(food)}
          style={styles.logButton}
          accessibilityRole="button"
          accessibilityLabel={`Log ${food.name}`}
        >
          <Text style={styles.logButtonText}>Log</Text>
        </Pressable>
      </View>
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Q.color.bg,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 24,
    paddingTop: 16,
    paddingBottom: 12,
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
  },
  backButton: {
    marginRight: 12,
  },
  headerTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: "500",
    color: Q.color.ink,
  },
  moduleName: {
    fontSize: 13,
    color: Q.accent.sage,
    fontWeight: "600",
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 24,
    paddingTop: 24,
    paddingBottom: 32,
  },
  heroSection: {
    marginBottom: 24,
  },
  macrosSection: {
    borderTopWidth: 1,
    borderTopColor: Q.color.line,
    marginBottom: 24,
  },
  macroRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
  },
  macroLabel: {
    fontSize: 16,
    fontWeight: "500",
    color: Q.color.ink,
  },
  macroValue: {
    fontSize: 16,
    color: Q.color.ink,
    fontVariant: ["tabular-nums"],
  },
  metaSection: {
    marginBottom: 24,
  },
  metaRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 10,
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
  },
  metaLabel: {
    fontSize: 13,
    color: Q.color.mute,
  },
  metaValue: {
    fontSize: 13,
    color: Q.color.mute,
  },
  linksSection: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 24,
    paddingTop: 12,
  },
  linkButton: {
    paddingVertical: 8,
  },
  linkText: {
    fontSize: 14,
    color: Q.color.ink,
    textDecorationLine: "underline",
  },
  deleteText: {
    color: Q.color.mute,
  },
  footer: {
    paddingHorizontal: 24,
    paddingVertical: 16,
    borderTopWidth: 1,
    borderTopColor: Q.color.line,
    backgroundColor: Q.color.bg,
  },
  logButton: {
    height: 58,
    backgroundColor: Q.color.ink,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  logButtonText: {
    fontSize: 16,
    fontWeight: "600",
    color: Q.color.bg,
  },
});
