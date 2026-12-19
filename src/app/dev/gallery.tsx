import React, { useState } from "react";
import { View, Text, StyleSheet, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { Redirect, useRouter } from "expo-router";
import { Q } from "../../constants/quiet";
import { Card } from "../../components/ds/card";
import { Field } from "../../components/ds/field";
import { Label } from "../../components/ds/typography";
import { Button } from "../../components/ds/button";
import { Chip } from "../../components/ds/chip";
import { Stepper } from "../../components/ds/stepper";
import { ProgressLine } from "../../components/ds/progress-line";
import { Seg } from "../../components/ds/seg";
import { Skeleton } from "../../components/ds/skeleton";
import { EmptyState } from "../../components/ds/empty-state";
import { ScreenHeader } from "../../components/ds/screen-header";
import { TextLinkBar } from "../../components/ds/text-link";
import { HeroStat } from "../../components/ds/hero-stat";
import { WeekBars } from "../../components/ds/week-bars";
import { EntryList } from "../../components/ds/entry-list";

/**
 * /dev/gallery
 * Dev-only screen rendering every Design System primitive and module component
 * across interactive and visual states for eye regression checks.
 */
export default function DevGalleryScreen() {
  const router = useRouter();
  const [segValue, setSegValue] = useState("first");
  const [fieldValue, setFieldValue] = useState("Example input text");
  const [stepperValue, setStepperValue] = useState(60);
  const [chipSelected, setChipSelected] = useState(true);

  // Expo Router registers every file under `app/`, so without this guard the
  // design-system gallery ships as a reachable route in release builds.
  if (!__DEV__) {
    return <Redirect href="/" />;
  }

  return (
    <SafeAreaView style={styles.safe}>
      <ScrollView contentContainerStyle={styles.container} showsVerticalScrollIndicator={false}>
        <ScreenHeader
          module="Dev"
          onBack={() => router.back()}
          right={<Button label="Close" variant="ghost" onPress={() => router.back()} />}
        />
        <Text style={[styles.display, { marginBottom: 12 }]}>Component Gallery</Text>

        {/* 1. Typography & Labels */}
        <View style={styles.section}>
          <Label>1. Typography & Labels</Label>
          <Text style={styles.display}>32px Display</Text>
          <Text style={styles.titleLarge}>22px Title Large</Text>
          <Text style={styles.titleSmall}>17px Title Small</Text>
          <Text style={styles.body}>15px Body copy in neutral ink</Text>
          <Text style={styles.mute}>13px Mute explanatory text</Text>
        </View>

        {/* 2. Buttons */}
        <View style={styles.section}>
          <Label>2. Button Variants</Label>
          <View style={styles.row}>
            <Button label="Primary" variant="primary" onPress={() => {}} />
            <Button label="Secondary" variant="secondary" onPress={() => {}} />
          </View>
          <View style={[styles.row, { marginTop: 8 }]}>
            <Button label="Ghost" variant="ghost" onPress={() => {}} />
            <Button label="Danger" variant="danger" onPress={() => {}} />
          </View>
        </View>

        {/* 3. Text Inputs & Stepper */}
        <View style={styles.section}>
          <Label>3. Form Controls & Inputs</Label>
          <Field
            label="Input label"
            value={fieldValue}
            onChangeText={setFieldValue}
            placeholder="Type something..."
          />
          <View style={styles.spacer} />
          <Stepper
            label="Weight"
            value={stepperValue}
            unit="kg"
            onIncrement={() => setStepperValue((v) => v + 2.5)}
            onDecrement={() => setStepperValue((v) => Math.max(0, v - 2.5))}
          />
        </View>

        {/* 4. Segmented Control & Chips */}
        <View style={styles.section}>
          <Label>4. Segmented Control & Chips</Label>
          <Seg
            options={[
              { label: "Day", value: "first" },
              { label: "Week", value: "second" },
              { label: "Month", value: "third" },
            ]}
            value={segValue}
            onChange={setSegValue}
          />
          <View style={[styles.row, { marginTop: 12 }]}>
            <Chip
              label="Active Chip"
              active={chipSelected}
              onPress={() => setChipSelected(!chipSelected)}
            />
            <Chip
              label="Inactive Chip"
              active={!chipSelected}
              onPress={() => setChipSelected(!chipSelected)}
            />
          </View>
        </View>

        {/* 5. Cards & Progress Line */}
        <View style={styles.section}>
          <Label>5. Flat Cards & Progress Line</Label>
          <Card>
            <Text style={styles.cardTitle}>Quiet Flat Card</Text>
            <Text style={styles.mute}>Separated by 1px hairlines without elevation</Text>
            <View style={{ marginTop: 12 }}>
              <ProgressLine value={68} target={100} color={Q.accent.brass} />
            </View>
          </Card>
        </View>

        {/* 6. Hero Stat & Week Bars */}
        <View style={styles.section}>
          <Label>6. Module Hero Stat & Week Bars</Label>
          <HeroStat
            value="7h 24m"
            unit="sleep"
            sentence="Target 8h · 36m under target"
          />
          <View style={{ marginTop: 16 }}>
            <WeekBars
              data={[
                { day: "M", value: 7.2 },
                { day: "T", value: 8.0 },
                { day: "W", value: 6.8 },
                { day: "T", value: 7.5 },
                { day: "F", value: 8.1 },
                { day: "S", value: 8.4 },
                { day: "S", value: 7.1 },
              ]}
              target={8}
              accent={Q.accent.orchid}
            />
          </View>
        </View>

        {/* 7. Entry List & Rows */}
        <View style={styles.section}>
          <Label>7. Entry List & Rows</Label>
          <EntryList
            items={[
              { id: "1", title: "Bench Press", sub: "4 sets · 3,420 kg", value: "PR" },
              { id: "2", title: "Overhead Press", sub: "3 sets · 1,800 kg" },
            ]}
          />
        </View>

        {/* 8. Text Link Bar & Empty State */}
        <View style={styles.section}>
          <Label>8. Navigation Links & Empty State</Label>
          <TextLinkBar
            items={[
              { label: "Body", onPress: () => {} },
              { label: "Sleep", onPress: () => {} },
              { label: "Journal", onPress: () => {} },
              { label: "Cardio", onPress: () => {} },
            ]}
          />
          <View style={{ marginTop: 16 }}>
            <EmptyState
              title="No entries recorded"
              description="Quiet empty state with calm guidance."
              action={<Button label="Create entry" variant="secondary" onPress={() => {}} />}
            />
          </View>
        </View>

        {/* 9. Skeleton Loading */}
        <View style={styles.section}>
          <Label>9. Skeleton States</Label>
          <Skeleton width="100%" height={24} style={{ marginBottom: 8 }} />
          <Skeleton width="60%" height={16} />
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
    backgroundColor: Q.color.bg,
  },
  container: {
    paddingHorizontal: 24,
    paddingBottom: 60,
  },
  section: {
    marginTop: 28,
  },
  display: {
    color: Q.color.ink,
    fontSize: 32,
    fontWeight: "500",
    fontFamily: Q.font.displayMedium,
    marginTop: 8,
  },
  titleLarge: {
    color: Q.color.ink,
    fontSize: 22,
    fontWeight: "500",
    fontFamily: Q.font.sansSemiBold,
    marginTop: 6,
  },
  titleSmall: {
    color: Q.color.ink,
    fontSize: 17,
    fontWeight: "500",
    fontFamily: Q.font.sansMedium,
    marginTop: 6,
  },
  body: {
    color: Q.color.ink,
    fontSize: 15,
    fontFamily: Q.font.sansRegular,
    marginTop: 6,
  },
  mute: {
    color: Q.color.mute,
    fontSize: 13,
    fontFamily: Q.font.sansRegular,
    marginTop: 4,
  },
  row: {
    flexDirection: "row",
    gap: 12,
    marginTop: 10,
  },
  spacer: {
    height: 12,
  },
  cardTitle: {
    color: Q.color.ink,
    fontSize: 16,
    fontFamily: Q.font.sansMedium,
  },
});
