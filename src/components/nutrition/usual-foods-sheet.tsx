import { useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Button, Field, Sheet } from "./nourish-ui";
import { Q } from "@/constants/quiet";
import {
  isSavedMeal,
  type SavedFood,
} from "@/storage/repositories/saved-foods";
import { sourceDisplayLabel } from "@/services/nourish/nutrition";
import { savedFoodToDraft } from "@/services/nourish/resolve-log";
import type { DraftItem } from "@/types/nourish";

export function UsualFoodsSheet({
  foods,
  onClose,
  onReview,
  onUpdate,
}: {
  foods: readonly SavedFood[];
  onClose: () => void;
  onReview: (items: DraftItem[]) => void;
  onUpdate: (id: string, patch: Partial<SavedFood>) => Promise<boolean>;
}) {
  // Freeze ordering while open. Preference edits update the row, never move it under a finger.
  const [rows, setRows] = useState(() =>
    foods
      .filter((f) => !isSavedMeal(f) && !f.archived)
      .filter((f) =>
        [f.calories, f.protein, f.carbs, f.fat].every(
          (n) => typeof n === "number" && Number.isFinite(n) && n >= 0,
        ),
      )
      .sort(
        (a, b) =>
          Number(!!b.pinned) - Number(!!a.pinned) ||
          (b.uses ?? 0) - (a.uses ?? 0) ||
          (b.lastUsedAt ?? b.createdAt).localeCompare(
            a.lastUsedAt ?? a.createdAt,
          ),
      ),
  );
  const [selected, setSelected] = useState<Record<string, number>>({});
  const [optionsId, setOptionsId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [showHidden, setShowHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const updating = useRef(false);
  const handedOff = useRef(false);
  async function update(food: SavedFood, patch: Partial<SavedFood>) {
    if (updating.current) return;
    updating.current = true;
    setBusy(true);
    setError("");
    try {
      if (!(await onUpdate(food.id, patch))) {
        setError("Couldn't save this preference. Try again.");
        return;
      }
      setRows((old) =>
        old.map((f) => (f.id === food.id ? { ...f, ...patch } : f)),
      );
      if (patch.hidden)
        setSelected((old) => {
          const next = { ...old };
          delete next[food.id];
          return next;
        });
    } catch {
      setError("Couldn't save this preference. Try again.");
    } finally {
      updating.current = false;
      setBusy(false);
    }
  }
  const visible = rows.filter(
    (f) =>
      (showHidden || !f.hidden) &&
      f.name.toLocaleLowerCase().includes(search.trim().toLocaleLowerCase()),
  );
  const chosen = rows.filter((f) => selected[f.id] !== undefined && !f.hidden);
  return (
    <Sheet
      visible
      title="Usual foods"
      onClose={() => {
        if (!updating.current) onClose();
      }}
      footer={
        <Button
          label={`Review ${chosen.length} ${chosen.length === 1 ? "item" : "items"}`}
          disabled={!chosen.length || busy}
          onPress={() => {
            if (handedOff.current || updating.current || !chosen.length) return;
            handedOff.current = true;
            onReview(
              chosen.map((f) => ({
                ...savedFoodToDraft(f),
                multiplier: selected[f.id],
              })),
            );
          }}
        />
      }
    >
      <Text style={s.detail}>
        Your saved and previously confirmed foods. Select several, adjust
        portions, then review once.
      </Text>
      <Field
        label="Find a usual food"
        value={search}
        onChangeText={setSearch}
      />
      <Pressable
        accessibilityRole="button"
        style={s.action}
        onPress={() => setShowHidden(!showHidden)}
      >
        <Text style={s.detail}>
          {showHidden ? "Hide hidden foods" : "Show hidden foods"}
        </Text>
      </Pressable>
      {visible.length === 0 ? (
        <Text style={s.detail}>
          No foods here yet. Log a food or try another search.
        </Text>
      ) : null}
      {visible.map((food) => (
        <View key={food.id} style={s.row}>
          <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel={`Select ${food.name}`}
            accessibilityState={{
              checked: selected[food.id] !== undefined,
              disabled: busy || !!food.hidden,
            }}
            disabled={busy || food.hidden}
            style={s.action}
            onPress={() =>
              setSelected((old) => {
                const next = { ...old };
                if (next[food.id] !== undefined) delete next[food.id];
                else next[food.id] = 1;
                return next;
              })
            }
          >
            <Text
              style={s.title}
            >{`${selected[food.id] !== undefined ? "✓" : "○"} ${food.name}${food.pinned ? " · Pinned" : ""}`}</Text>
            <Text
              style={s.detail}
            >{`${food.qty ?? "1 serving"} · ${Math.round(food.calories!)} kcal${food.hidden ? " · Hidden" : ""}`}</Text>
            <Text
              style={s.detail}
            >{`${sourceDisplayLabel(food.provenance)} · check the portion`}</Text>
          </Pressable>
          {selected[food.id] !== undefined ? (
            <View style={s.controls}>
              <Button
                label="−"
                accessibilityLabel={`Smaller portion of ${food.name}`}
                kind="ghost"
                disabled={busy || selected[food.id] <= 0.25}
                onPress={() =>
                  setSelected((old) => ({
                    ...old,
                    [food.id]: Math.max(0.25, old[food.id] - 0.25),
                  }))
                }
              />
              <Text style={s.title}>{`×${selected[food.id]}`}</Text>
              <Button
                label="+"
                accessibilityLabel={`Larger portion of ${food.name}`}
                kind="ghost"
                disabled={busy || selected[food.id] >= 20}
                onPress={() =>
                  setSelected((old) => ({
                    ...old,
                    [food.id]: Math.min(20, old[food.id] + 0.25),
                  }))
                }
              />
            </View>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Options for ${food.name}`}
            accessibilityState={{ expanded: optionsId === food.id }}
            style={s.action}
            onPress={() => setOptionsId(optionsId === food.id ? null : food.id)}
          >
            <Text style={s.detail}>Food options</Text>
          </Pressable>
          {optionsId === food.id ? (
            <View style={s.controls}>
              <Button
                kind="ghost"
                label={food.pinned ? "Unpin" : "Pin"}
                disabled={busy}
                onPress={() => void update(food, { pinned: !food.pinned })}
              />
              <Button
                kind="ghost"
                label={food.hidden ? "Show food" : "Hide food"}
                disabled={busy}
                onPress={() => void update(food, { hidden: !food.hidden })}
              />
            </View>
          ) : null}
        </View>
      ))}
      {error ? (
        <Text accessibilityRole="alert" style={s.detail}>
          {error}
        </Text>
      ) : null}
    </Sheet>
  );
}
const s = StyleSheet.create({
  row: { paddingVertical: 12, borderTopWidth: 1, borderTopColor: Q.color.line },
  action: { minHeight: 48, gap: 6, justifyContent: "center" },
  title: { color: Q.color.ink, fontFamily: Q.font.sansMedium, fontSize: 16 },
  detail: {
    color: Q.color.mute,
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
    lineHeight: 20,
  },
  controls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 16,
    flexWrap: "wrap",
  },
});
