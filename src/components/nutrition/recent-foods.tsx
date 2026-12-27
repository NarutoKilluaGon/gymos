import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { Q } from "@/constants/quiet";
import type { Meal } from "@/types/gymos";

export function RecentFoods({ foods, onSelect, disabled = false }: {
  foods: readonly Meal[];
  onSelect: (food: Meal) => void;
  disabled?: boolean;
}) {
  if (foods.length === 0) return null;
  return (
    <View style={s.container}>
      <Text style={s.heading}>Recent foods</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={s.row}>
        {foods.map((food) => (
          <Pressable
            key={food.id}
            accessibilityRole="button"
            accessibilityLabel={`Log again: ${food.name}, ${food.qty || "1 serving"}`}
            accessibilityHint="Review the portion before saving"
            accessibilityState={{ disabled }}
            disabled={disabled}
            onPress={() => onSelect(food)}
            style={({ pressed }) => [s.food, pressed && s.pressed]}
          >
            <Text style={s.name} numberOfLines={1}>{food.name}</Text>
            <Text style={s.detail} numberOfLines={1}>{food.qty || "1 serving"} · {Math.round(food.calories!)} kcal</Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const s = StyleSheet.create({
  container: { gap: 8, paddingVertical: 10 },
  heading: { fontFamily: Q.font.sansMedium, fontSize: 12, color: Q.color.mute },
  row: { gap: 8 },
  food: { minHeight: 52, maxWidth: 220, paddingHorizontal: 12, paddingVertical: 9, gap: 3, borderRadius: 12, borderWidth: 1, borderColor: Q.color.line, backgroundColor: Q.color.surface },
  pressed: { backgroundColor: Q.color.surface2, borderColor: Q.accent.sage },
  name: { fontFamily: Q.font.sansMedium, fontSize: 14, color: Q.color.ink },
  detail: { fontFamily: Q.font.sansRegular, fontSize: 12, color: Q.color.mute },
});
