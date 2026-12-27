import { Activity, Bell, BookOpen, Camera, Compass, Droplets, FileDown, FolderInput, History, Info, Lock, Pill, Ruler, Scale, SlidersHorizontal, Trophy, User } from "lucide-react-native";
import { useEffect, useState } from "react";
import { Modal, Pressable, StyleSheet, Switch, Text, View } from "react-native";

import { AboutSheet } from "@/components/hub/about-sheet";
import { ExportSheet } from "@/components/hub/export-sheet";
import { ImportSheet } from "@/components/hub/import-sheet";
import { HubSectionRow } from "@/components/hub/hub-section-row";
import { ModulesSheet } from "@/components/hub/modules-sheet";
import { PersonalRecordsSheet } from "@/components/hub/prs-sheet";
import { WorkoutHistorySheet } from "@/components/hub/workout-history-sheet";
import { RemindersSheet } from "@/components/hub/reminders-sheet";
import { JournalTimeline } from "@/components/journal/journal-timeline";
import { Q } from "@/constants/quiet";
import { useWeightUnit } from "@/hooks/use-weight-unit";
import { applyReminders } from "@/services/notifications";
import type { ReminderPrefs } from "@/storage/repositories/reminders";
import { getPhotoLock, setPhotoLock } from "@/storage/repositories/photo-lock";
import { getAccountMeta, type AccountMeta } from "@/storage/repositories/account";
import { getNorthStar } from "@/storage/repositories/north-star";
import type { NorthStar } from "@/types/gymos";
import {
  getLengthUnit as loadLengthUnit,
  setLengthUnit as saveLengthUnit,
  type LengthUnit,
} from "@/storage/repositories/preferences";

import { useRouter } from "expo-router";
import { Screen } from "@/components/ds/screen";
import { ScreenHeader } from "@/components/ds/screen-header";
import { TabTourBanner } from "@/components/ds/tab-tour-banner";

export default function HubScreen() {
  const router = useRouter();
  const { unit: weightUnit, toggle: toggleWeightUnit } = useWeightUnit();
  const [modulesOpen, setModulesOpen] = useState(false);
  const [remindersOpen, setRemindersOpen] = useState(false);
  const [aboutOpen, setAboutOpen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [journalOpen, setJournalOpen] = useState(false);
  const [prsOpen, setPrsOpen] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [photoLock, setPhotoLockState] = useState(false);
  const [lengthUnit, setLengthUnit] = useState<LengthUnit>("in");
  const [accountMeta, setAccountMeta] = useState<AccountMeta | null>(null);
  const [northStar, setNorthStar] = useState<NorthStar | null>(null);

  useEffect(() => {
    void getPhotoLock().then(setPhotoLockState);
    void loadLengthUnit().then(setLengthUnit).catch(() => {});
    void getAccountMeta().then(setAccountMeta).catch(() => {});
    void getNorthStar().then(setNorthStar).catch(() => {});
  }, []);

  const toggleLengthUnit = async () => {
    const previous = lengthUnit;
    const next: LengthUnit = previous === "in" ? "cm" : "in";

    setLengthUnit(next);

    try {
      await saveLengthUnit(next);
    } catch {
      setLengthUnit(previous);
    }
  };

  const togglePhotoLock = async () => {
    const next = !photoLock;
    await setPhotoLock(next);
    setPhotoLockState(next);
  };

  async function handleRemindersSaved(prefs: ReminderPrefs) {
    try {
      await applyReminders(prefs);
    } catch {
      // Scheduling failure shouldn't block closing the sheet.
      if (__DEV__) console.error("Failed to apply reminders");
    }
  }

  return (
    <>
      <Screen>
        <ScreenHeader module="Hub" accentColor={Q.accent.brass} />
        <TabTourBanner tab="hub" accentColor={Q.accent.brass} />

        <View style={styles.list}>
          <View style={styles.profileCard}>
            <Text style={styles.profileName}>
              {accountMeta?.displayName?.trim() || "GymOS Athlete"}
            </Text>
            <Text style={styles.profileMeta}>
              {`Member since ${accountMeta?.createdDateKey ?? "today"}${northStar?.title ? ` · Goal: ${northStar.title}` : ""}`}
            </Text>
          </View>

          <Text style={styles.sectionHeader}>Sections</Text>

          <HubSectionRow
            icon={User}
            title="Body & Photos"
            subtitle="Measurements with photo captions & comparison"
            onPress={() => router.push("/body" as never)}
          />

          <View style={styles.divider} />

          <HubSectionRow
            icon={BookOpen}
            title="Journal"
            subtitle="Full daily timeline & diary notes"
            onPress={() => router.push("/journal" as never)}
          />

          <View style={styles.divider} />

          <HubSectionRow
            icon={Droplets}
            title="Water"
            subtitle="Daily hydration log and undo"
            onPress={() => router.push("/water" as never)}
          />

          <View style={styles.divider} />

          <HubSectionRow
            icon={Activity}
            title="Cardio"
            subtitle="Sessions merged with daily steps"
            onPress={() => router.push("/cardio" as never)}
          />

          <View style={styles.divider} />

          <HubSectionRow
            icon={Pill}
            title="Supplements"
            subtitle="What you take daily"
            onPress={() => router.push("/supplements")}
          />

          <View style={styles.divider} />

          <HubSectionRow
            icon={Compass}
            title="Guides"
            subtitle="30-second offline training & nutrition briefs"
            onPress={() => router.push("/guides" as never)}
          />

          <Text style={styles.sectionHeader}>Settings</Text>
          <HubSectionRow
            icon={SlidersHorizontal}
            title="Modules"
            subtitle="Turn features on or off"
            onPress={() => setModulesOpen(true)}
          />

          <View style={styles.divider} />

          <HubSectionRow
            icon={Scale}
            title="Weight unit"
            subtitle="Tap to switch kg / lb"
            onPress={toggleWeightUnit}
            trailing={
              <View style={styles.unitBadge}>
                <Text style={styles.unitBadgeText}>{weightUnit}</Text>
              </View>
            }
          />

          <View style={styles.divider} />

          <HubSectionRow
            icon={Ruler}
            title="Length unit"
            subtitle="Tap to switch in / cm"
            onPress={toggleLengthUnit}
            trailing={
              <View style={styles.unitBadge}>
                <Text style={styles.unitBadgeText}>{lengthUnit}</Text>
              </View>
            }
          />

          <View style={styles.divider} />

          <HubSectionRow
            icon={Bell}
            title="Reminders"
            subtitle="Workout, meals, water, streak nudges"
            onPress={() => setRemindersOpen(true)}
          />

          <View style={styles.divider} />

          <HubSectionRow
            icon={Lock}
            title="Lock photos"
            subtitle="Require biometrics for photo timeline"
            onPress={togglePhotoLock}
            trailing={
              <Switch
                value={photoLock}
                onValueChange={togglePhotoLock}
                trackColor={{ false: Q.color.line, true: Q.accent.brass }}
              />
            }
          />

          <Text style={styles.sectionHeader}>Activity & history</Text>

          <HubSectionRow
            icon={History}
            title="Workout history"
            subtitle="Review your past sessions"
            onPress={() => setHistoryOpen(true)}
          />

          <View style={styles.divider} />

          <HubSectionRow
            icon={Trophy}
            title="Personal records"
            subtitle="Your best lift for each exercise"
            onPress={() => setPrsOpen(true)}
          />

          <Text style={styles.sectionHeader}>Data & export</Text>

          <HubSectionRow
            icon={FileDown}
            title="Export data"
            subtitle="Save a copy of your history"
            onPress={() => setExportOpen(true)}
          />

          <View style={styles.divider} />

          <HubSectionRow
            icon={FolderInput}
            title="Import data"
            subtitle="Restore a backup"
            onPress={() => setImportOpen(true)}
          />

          <Text style={styles.sectionHeader}>About</Text>

          <HubSectionRow
            icon={Info}
            title="About"
            subtitle="Version and philosophy"
            onPress={() => setAboutOpen(true)}
          />
        </View>
      </Screen>

      <Modal
        visible={modulesOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setModulesOpen(false)}
      >
        <View style={styles.modal}>
          <Pressable
            style={styles.backdrop}
            onPress={() => setModulesOpen(false)}
          />
          <ModulesSheet onClose={() => setModulesOpen(false)} />
        </View>
      </Modal>

      <Modal
        visible={remindersOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setRemindersOpen(false)}
      >
        <View style={styles.modal}>
          <Pressable
            style={styles.backdrop}
            onPress={() => setRemindersOpen(false)}
          />
          <RemindersSheet
            onClose={() => setRemindersOpen(false)}
            onSaved={handleRemindersSaved}
          />
        </View>
      </Modal>


      <Modal
        visible={prsOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setPrsOpen(false)}
      >
        <View style={styles.modal}>
          <Pressable
            style={styles.backdrop}
            onPress={() => setPrsOpen(false)}
          />
          <PersonalRecordsSheet onClose={() => setPrsOpen(false)} />
        </View>
      </Modal>

      <Modal
        visible={historyOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setHistoryOpen(false)}
      >
        <View style={styles.modal}>
          <Pressable
            style={styles.backdrop}
            onPress={() => setHistoryOpen(false)}
          />
          <WorkoutHistorySheet onClose={() => setHistoryOpen(false)} />
        </View>
      </Modal>

      <ExportSheet visible={exportOpen} onClose={() => setExportOpen(false)} />

      <ImportSheet visible={importOpen} onClose={() => setImportOpen(false)} />

      <AboutSheet visible={aboutOpen} onClose={() => setAboutOpen(false)} />

      <Modal
        visible={journalOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setJournalOpen(false)}
      >
        <View style={styles.modal}>
          <Pressable
            style={styles.backdrop}
            onPress={() => setJournalOpen(false)}
          />
          <JournalTimeline onClose={() => setJournalOpen(false)} />
        </View>
      </Modal>

    </>
  );
}

const styles = StyleSheet.create({
  list: {
    paddingHorizontal: 0,
    paddingBottom: 40,
  },

  profileCard: {
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: Q.color.line,
  },

  profileName: {
    fontFamily: Q.font.displaySemiBold,
    fontSize: 18,
    color: Q.color.ink,
  },

  profileMeta: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
    marginTop: 4,
  },

  sectionHeader: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
    marginTop: 24,
    marginBottom: 6,
  },

  divider: {
    height: 1,
    backgroundColor: Q.color.line,
  },

  unitBadge: {
    backgroundColor: Q.color.surface,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: Q.color.line,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },

  unitBadgeText: {
    fontFamily: Q.font.sansMedium,
    color: Q.color.ink,
    fontSize: 14,
    fontWeight: "600",
  },

  modal: {
    flex: 1,
    justifyContent: "flex-end",
  },

  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: Q.color.scrim,
  },
});