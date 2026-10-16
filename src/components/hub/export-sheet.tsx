import { useEffect, useState } from "react";
import { StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ds/button";
import { Sheet } from "@/components/ds/sheet";
import { Q } from "@/constants/quiet";
import { getLastExportDate, shareExport } from "@/services/export";
import { showToast } from "@/utils/toast";

type ExportSheetProps = {
  visible: boolean;
  onClose: () => void;
};

export function ExportSheet({ visible, onClose }: ExportSheetProps) {
  const [exporting, setExporting] = useState(false);
  const [lastExport, setLastExport] = useState<string | null>(null);

  useEffect(() => {
    if (visible) {
      void getLastExportDate().then(setLastExport);
    }
  }, [visible]);

  async function handleExport() {
    if (exporting) return;

    setExporting(true);
    try {
      await shareExport();
      showToast("Data exported", "success");
      const updated = await getLastExportDate();
      setLastExport(updated);
    } catch {
      showToast("Couldn't export data");
    } finally {
      setExporting(false);
    }
  }

  const lastExportText = lastExport
    ? `Last exported ${new Date(lastExport).toLocaleDateString(undefined, {
        month: "short",
        day: "numeric",
        year: "numeric",
      })}`
    : "Never exported";

  return (
    <Sheet visible={visible} onClose={onClose} title="Export data">
      <View style={styles.container}>
        <Text style={styles.body}>
          GymOS exports a single JSON file containing everything stored on this device: workouts, meals, measurements, journal notes, settings, and the event log. Nothing leaves your phone.
        </Text>

        <View style={styles.metaRow}>
          <Text style={styles.metaLabel}>Backup status</Text>
          <Text style={styles.metaValue}>{lastExportText}</Text>
        </View>

        <View style={styles.actionWrap}>
          <Button
            label="Export my data"
            busy={exporting}
            onPress={handleExport}
            style={styles.exportBtn}
          />
        </View>
      </View>
    </Sheet>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingBottom: 24,
    gap: 16,
  },
  body: {
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
    lineHeight: 20,
    color: Q.color.mute,
  },
  metaRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: Q.color.line,
  },
  metaLabel: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
  },
  metaValue: {
    fontFamily: Q.font.sansMedium,
    fontSize: 13,
    color: Q.color.ink,
    fontWeight: "500",
  },
  actionWrap: {
    marginTop: 8,
  },
  exportBtn: {
    width: "100%",
  },
});