import { Star, X } from "lucide-react-native";
import { useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

import { GymCard } from "@/components/ui/gym-card";
import { GymColors, Radius, Spacing, Typography } from "@/constants/theme";
import { Q } from "@/constants/quiet";
import { saveNorthStar } from "@/storage/repositories/north-star";
import type { NorthStar } from "@/types/gymos";
import { showToast } from "@/utils/toast";

type NorthStarSetupCardProps = {
  onCreated: (northStar: NorthStar) => void;
};

export function NorthStarSetupCard({
  onCreated,
}: NorthStarSetupCardProps) {
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [why, setWhy] = useState("");
  const [metric, setMetric] = useState<string | null>(null);
  const [targetValue, setTargetValue] = useState("");
  const [targetUnit, setTargetUnit] = useState("");
  const [saving, setSaving] = useState(false);

  async function handleCreate() {
    if (saving || !title.trim() || !why.trim()) {
      return;
    }

    setSaving(true);

    try {
      const northStar: NorthStar = {
        title: title.trim(),
        why: why.trim(),
        lastChangedAt: new Date().toISOString(),
        ...(metric ? { metric: metric as any } : {}),
        ...(targetValue && Number(targetValue) > 0 ? { targetValue: Number(targetValue) } : {}),
        ...(targetUnit ? { targetUnit } : {}),
      };

      await saveNorthStar(northStar);

      onCreated(northStar);
      setOpen(false);
      showToast("North Star set", "success");
    } catch {
      showToast("Couldn't save North Star");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <GymCard style={styles.card}>
        <View style={styles.eyebrowRow}>
          <Star size={12} color={Q.color.starGold} fill={Q.color.starGold} />
          <Text style={styles.eyebrow}>NORTH STAR</Text>
        </View>

        <Text style={styles.title}>Set your North Star</Text>

        <Text style={styles.message}>
          Define the direction every decision pulls toward.
        </Text>

        <Pressable
          onPress={() => setOpen(true)}
          style={styles.button}
          accessibilityRole="button"
          accessibilityLabel="Set your North Star"
        >
          <Text style={styles.buttonText}>Set your North Star</Text>
        </Pressable>
      </GymCard>

      <Modal
        visible={open}
        transparent
        animationType="slide"
        onRequestClose={() => setOpen(false)}
      >
        <KeyboardAvoidingView
          style={styles.modal}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <Pressable
            style={styles.backdrop}
            onPress={() => setOpen(false)}
          />

          <View style={styles.sheet}>
            <View style={styles.header}>
              <Text style={styles.sheetTitle}>Set your North Star</Text>

              <Pressable
                onPress={() => setOpen(false)}
                style={styles.closeButton}
                accessibilityRole="button"
                accessibilityLabel="Close North Star setup"
              >
                <X size={22} color={GymColors.text.secondary} />
              </Pressable>
            </View>

            <Text style={styles.warning}>
              This becomes your long-term direction. Keep it a goal you work
              toward deliberately, not something that changes with the day.
            </Text>

            <Text style={styles.inputLabel}>Examples</Text>
            <View style={styles.examplesRow}>
              {[
                { label: "Waist 23 in", title: "Waist 23 in", why: "Feel light and agile", metric: "waist", val: 23, unit: "in" },
                { label: "Bench 60 kg", title: "Bench 60 kg", why: "Build upper body strength", metric: "bench", val: 60, unit: "kg" },
                { label: "Weight 68 kg", title: "Weight 68 kg", why: "Reach healthy sustainable weight", metric: "weight", val: 68, unit: "kg" },
              ].map((ex) => (
                <Pressable
                  key={ex.label}
                  accessibilityRole="button"
                  accessibilityLabel={`Example: ${ex.label}`}
                  onPress={() => {
                    setTitle(ex.title);
                    setWhy(ex.why);
                    setMetric(ex.metric);
                    setTargetValue(String(ex.val));
                    setTargetUnit(ex.unit);
                  }}
                  style={styles.exampleChip}
                >
                  <Text style={styles.exampleChipText}>{ex.label}</Text>
                </Pressable>
              ))}
            </View>

            <Text style={styles.inputLabel}>What are you working toward?</Text>

            <TextInput
              value={title}
              onChangeText={setTitle}
              placeholder="Your North Star"
              placeholderTextColor={GymColors.text.tertiary}
              style={styles.input}
            />

            <Text style={styles.inputLabel}>Why does this matter?</Text>

            <TextInput
              value={why}
              onChangeText={setWhy}
              placeholder="Why are you pursuing this?"
              placeholderTextColor={GymColors.text.tertiary}
              multiline
              style={[styles.input, styles.whyInput]}
            />

            <Pressable
              onPress={handleCreate}
              disabled={saving || !title.trim() || !why.trim()}
              style={[
                styles.saveButton,
                (saving || !title.trim() || !why.trim()) &&
                  styles.saveButtonDisabled,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Save North Star"
            >
              <Text style={styles.saveButtonText}>
                {saving ? "Saving..." : "Set North Star"}
              </Text>
            </Pressable>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  card: {
    marginBottom: Spacing.two,
  },

  eyebrowRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    marginBottom: Spacing.one,
  },

  eyebrow: {
    color: Q.accent.brass,
    fontSize: Typography.caption,
    fontWeight: "700",
    letterSpacing: 0.5,
  },

  title: {
    color: GymColors.text.primary,
    fontSize: Typography.h2,
    fontWeight: "600",
  },

  message: {
    color: GymColors.text.secondary,
    fontSize: Typography.body,
    lineHeight: 22,
    marginTop: Spacing.one,
  },

  button: {
    marginTop: Spacing.three,
    alignSelf: "flex-start",
    backgroundColor: GymColors.semantic.accent,
    borderRadius: Radius.medium,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },

  buttonText: {
    color: GymColors.background.primary,
    fontSize: Typography.caption,
    fontWeight: "700",
  },

  modal: {
    flex: 1,
    justifyContent: "flex-end",
  },

  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: Q.color.scrim,
  },

  sheet: {
    backgroundColor: GymColors.background.surface,
    borderTopLeftRadius: Radius.extraLarge,
    borderTopRightRadius: Radius.extraLarge,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
    paddingBottom: Spacing.five,
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: Spacing.four,
  },

  sheetTitle: {
    color: GymColors.text.primary,
    fontSize: Typography.h2,
    fontWeight: "600",
  },

  closeButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: "center",
    justifyContent: "center",
  },

  warning: {
    color: GymColors.text.secondary,
    fontSize: Typography.body,
    lineHeight: 22,
    marginBottom: Spacing.two,
  },

  inputLabel: {
    color: GymColors.text.secondary,
    fontSize: Typography.caption,
    marginBottom: Spacing.one,
    marginTop: Spacing.two,
  },

  input: {
    backgroundColor: GymColors.background.card,
    color: GymColors.text.primary,
    borderRadius: Radius.medium,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    fontSize: Typography.body,
  },

  whyInput: {
    minHeight: 100,
    textAlignVertical: "top",
  },

  saveButton: {
    marginTop: Spacing.four,
    backgroundColor: GymColors.semantic.accent,
    paddingVertical: Spacing.two,
    borderRadius: Radius.medium,
    alignItems: "center",
  },

  saveButtonDisabled: {
    opacity: 0.45,
  },

  saveButtonText: {
    color: GymColors.text.primary,
    fontSize: Typography.body,
    fontWeight: "600",
  },
  examplesRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
    marginBottom: Spacing.two,
  },
  exampleChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.full,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: Q.color.line,
    backgroundColor: GymColors.background.card,
  },
  exampleChipText: {
    color: GymColors.text.secondary,
    fontSize: Typography.caption,
  },
});