import * as DocumentPicker from "expo-document-picker";
import { useState } from "react";
import { Alert, StyleSheet, Text, View } from "react-native";

import { Button } from "@/components/ds/button";
import { Sheet } from "@/components/ds/sheet";
import { Q } from "@/constants/quiet";
import { importFromUri } from "@/services/import";
import { showToast } from "@/utils/toast";

type ImportSheetProps = {
  visible: boolean;
  onClose: () => void;
};

export function ImportSheet({ visible, onClose }: ImportSheetProps) {
  const [importing, setImporting] = useState(false);

  async function runImport(uri: string) {
    if (importing) return;

    setImporting(true);
    try {
      const count = await importFromUri(uri);
      showToast(`Imported ${count} ${count === 1 ? "item" : "items"}`, "success");
      onClose();
    } catch (error) {
      showToast(
        error instanceof Error && error.message
          ? error.message
          : "Couldn't import data",
      );
    } finally {
      setImporting(false);
    }
  }

  async function handleChoose() {
    if (importing) return;

    const result = await DocumentPicker.getDocumentAsync({
      type: "application/json",
      copyToCacheDirectory: true,
      multiple: false,
    });

    if (result.canceled) return;

    const asset = result.assets?.[0];
    if (!asset) return;

    Alert.alert(
      "Import this backup?",
      `Data in "${asset.name}" will replace matching records on this device.`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Import",
          onPress: () => void runImport(asset.uri),
        },
      ],
    );
  }

  return (
    <Sheet visible={visible} onClose={onClose} title="Import data">
      <View style={styles.container}>
        <Text style={styles.body}>
          Restore a backup from a JSON export file. Existing records with matching IDs will be updated with the backup copy.
        </Text>

        <View style={styles.actionWrap}>
          <Button
            label="Select backup file"
            busy={importing}
            onPress={handleChoose}
            style={styles.btn}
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
  actionWrap: {
    marginTop: 8,
  },
  btn: {
    width: "100%",
  },
});