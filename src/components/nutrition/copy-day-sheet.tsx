import { useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Button, Field, Sheet } from "./nourish-ui";
import { Q } from "@/constants/quiet";
import { previewRepeatDayMeals, scaledQty } from "@/services/nourish/diary";
import { scaleAllNutrients } from "@/services/nourish/portion-math";
import { MEAL_SLOTS, type Meal } from "@/types/gymos";
import {
  dateFromKey,
  dateKeyFromTimestamp,
  getTodayKey,
  toDateKey,
} from "@/utils/date";

export function CopyDaySheet({
  source,
  sourceDay,
  destinationDay,
  existing,
  onClose,
  onCopy,
}: {
  source: readonly Meal[];
  sourceDay: string;
  destinationDay: string;
  existing: readonly Meal[];
  onClose: () => void;
  onCopy: (meals: Meal[], date: string) => Promise<boolean>;
}) {
  const [destination, setDestination] = useState(destinationDay);
  const preview = useMemo(
    () =>
      previewRepeatDayMeals(
        source,
        existing.filter(
          (m) => dateKeyFromTimestamp(m.timestamp) === destination,
        ),
        destination,
      ),
    [source, existing, destination],
  );
  const [selected, setSelected] = useState(
    () =>
      new Set(
        preview.filter((p) => !p.isPossibleDuplicate).map((p) => p.meal.id),
      ),
  );
  const [factors, setFactors] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const saving = useRef(false);
  const completed = useRef(false);
  const validDate =
    /^\d{4}-\d{2}-\d{2}$/.test(destination) &&
    toDateKey(dateFromKey(destination)) === destination &&
    destination <= getTodayKey();
  const chosen = preview
    .filter((p) => selected.has(p.meal.id))
    .map(({ meal }) => ({
      ...scaleAllNutrients(meal, factors[meal.id] ?? 1),
      qty: scaledQty(meal.qty, factors[meal.id] ?? 1),
    }));
  function changeDate(next: string) {
    setDestination(next);
    setError("");
    const nextPreview = previewRepeatDayMeals(
      source,
      existing.filter((m) => dateKeyFromTimestamp(m.timestamp) === next),
      next,
    );
    setSelected(
      new Set(
        nextPreview.filter((p) => !p.isPossibleDuplicate).map((p) => p.meal.id),
      ),
    );
  }
  async function save() {
    if (saving.current || completed.current || !validDate || !chosen.length)
      return;
    saving.current = true;
    setBusy(true);
    setError("");
    try {
      if (await onCopy(chosen, destination)) {
        completed.current = true;
        onClose();
      } else setError("Couldn't copy. Your selection is kept. Try again.");
    } catch {
      setError("Couldn't copy. Your selection is kept. Try again.");
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  return (
    <Sheet
      visible
      title="Copy selected meals"
      onClose={() => {
        if (!saving.current) onClose();
      }}
      footer={
        <Button
          label={`Copy ${chosen.length} ${chosen.length === 1 ? "item" : "items"}`}
          busy={busy}
          disabled={!validDate || !chosen.length}
          onPress={() => void save()}
        />
      }
    >
      <Text
        style={s.detail}
      >{`From ${sourceDay}. Copied entries keep their meal times. The destination stays partial.`}</Text>
      <Field
        label="Copy to date (YYYY-MM-DD)"
        value={destination}
        onChangeText={changeDate}
        editable={!busy}
      />
      {!validDate ? (
        <Text accessibilityRole="alert" style={s.detail}>
          Choose a valid date, today or earlier.
        </Text>
      ) : null}
      <Text style={s.detail}>
        Possible duplicates start unselected. Select them only if you ate them
        again.
      </Text>
      {MEAL_SLOTS.map((slot) => {
        const rows = preview.filter((p) => p.slot === slot);
        if (!rows.length) return null;
        const all = rows.every((p) => selected.has(p.meal.id));
        return (
          <View key={slot}>
            <Pressable
              accessibilityRole="checkbox"
              accessibilityState={{ checked: all }}
              accessibilityLabel={`Select ${slot}`}
              disabled={busy}
              style={s.action}
              onPress={() =>
                setSelected((old) => {
                  const next = new Set(old);
                  rows.forEach((p) =>
                    all ? next.delete(p.meal.id) : next.add(p.meal.id),
                  );
                  return next;
                })
              }
            >
              <Text style={s.title}>{`${all ? "✓" : "○"} ${slot}`}</Text>
            </Pressable>
            {rows.map(({ meal, qty, isPossibleDuplicate }) => (
              <View key={meal.id} style={s.row}>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityLabel={`Copy ${meal.name}`}
                  accessibilityState={{ checked: selected.has(meal.id) }}
                  disabled={busy}
                  style={s.action}
                  onPress={() =>
                    setSelected((old) => {
                      const next = new Set(old);
                      if (next.has(meal.id)) next.delete(meal.id);
                      else next.add(meal.id);
                      return next;
                    })
                  }
                >
                  <Text
                    style={s.title}
                  >{`${selected.has(meal.id) ? "✓" : "○"} ${meal.name}`}</Text>
                  <Text
                    style={s.detail}
                  >{`${qty}${isPossibleDuplicate ? " · Possible duplicate" : ""}`}</Text>
                </Pressable>
                {selected.has(meal.id) ? (
                  <View style={s.controls}>
                    <Button
                      label="−"
                      accessibilityLabel={`Smaller portion of ${meal.name}`}
                      kind="ghost"
                      disabled={busy || (factors[meal.id] ?? 1) <= 0.25}
                      onPress={() =>
                        setFactors((old) => ({
                          ...old,
                          [meal.id]: Math.max(0.25, (old[meal.id] ?? 1) - 0.25),
                        }))
                      }
                    />
                    <Text style={s.detail}>{`×${factors[meal.id] ?? 1}`}</Text>
                    <Button
                      label="+"
                      accessibilityLabel={`Larger portion of ${meal.name}`}
                      kind="ghost"
                      disabled={busy || (factors[meal.id] ?? 1) >= 20}
                      onPress={() =>
                        setFactors((old) => ({
                          ...old,
                          [meal.id]: Math.min(20, (old[meal.id] ?? 1) + 0.25),
                        }))
                      }
                    />
                  </View>
                ) : null}
              </View>
            ))}
          </View>
        );
      })}
      <Text
        style={s.title}
      >{`${chosen.length} items · ${Math.round(chosen.reduce((sum, m) => sum + (m.calories ?? 0), 0))} kcal`}</Text>
      {error ? (
        <Text accessibilityRole="alert" style={s.detail}>
          {error}
        </Text>
      ) : null}
    </Sheet>
  );
}
const s = StyleSheet.create({
  row: { borderTopWidth: 1, borderTopColor: Q.color.line, paddingVertical: 8 },
  action: {
    minHeight: 48,
    justifyContent: "center",
    gap: 4,
    paddingVertical: 8,
  },
  controls: { flexDirection: "row", alignItems: "center", gap: 16 },
  title: { fontFamily: Q.font.sansMedium, fontSize: 16, color: Q.color.ink },
  detail: {
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
    lineHeight: 20,
    color: Q.color.mute,
    marginBottom: 8,
  },
});
