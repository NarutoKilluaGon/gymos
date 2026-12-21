import Constants from "expo-constants";
import { useEffect, useState } from "react";
import {
  Alert,
  Linking,
  Pressable,
  StyleSheet,
  Switch,
  Text,
  View,
} from "react-native";

import { Sheet } from "@/components/ds/sheet";
import { LEGAL_LINKS } from "@/constants/links";
import { Q } from "@/constants/quiet";
import {
  getShareCrashReports,
  setShareCrashReports,
} from "@/services/crash-reporting";
import {
  clearErrorLogs,
  getErrorLogs,
  type ErrorLogEntry,
} from "@/services/error-log";
import { showToast } from "@/utils/toast";

type AboutSheetProps = {
  visible: boolean;
  onClose: () => void;
};

export function AboutSheet({ visible, onClose }: AboutSheetProps) {
  const version = Constants.expoConfig?.version ?? "1.0.0";
  const build =
    Constants.expoConfig?.ios?.buildNumber ??
    Constants.expoConfig?.android?.versionCode ??
    "1";

  const [shareCrash, setShareCrash] = useState(false);
  const [errorLogs, setErrorLogs] = useState<ErrorLogEntry[]>([]);
  const [showLogs, setShowLogs] = useState(false);
  const [showLicenses, setShowLicenses] = useState(false);

  useEffect(() => {
    if (visible) {
      void getShareCrashReports().then(setShareCrash);
      void getErrorLogs().then(setErrorLogs);
    }
  }, [visible]);

  async function handleToggleShareCrash(val: boolean) {
    setShareCrash(val);
    await setShareCrashReports(val);
    showToast(val ? "Crash reporting enabled" : "Crash reporting disabled", "success");
  }

  async function handleClearLogs() {
    await clearErrorLogs();
    setErrorLogs([]);
    showToast("Error log cleared", "success");
  }

  function openLink(url: string) {
    void Linking.openURL(url).catch(() => {
      Alert.alert("Unable to open link", url);
    });
  }

  return (
    <Sheet visible={visible} onClose={onClose} title="About GymOS">
      <View style={styles.container}>
        {/* Version & Build */}
        <View style={styles.row}>
          <Text style={styles.rowLabel}>Version</Text>
          <Text style={styles.rowValue}>
            {version} ({build})
          </Text>
        </View>

        <View style={styles.divider} />

        {/* Philosophy */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Philosophy</Text>
          <Text style={styles.bodyText}>
            Privacy-first. Offline-native. Your data lives on your device — you own it. GymOS is a calm, quiet companion for your fitness and nutrition.
          </Text>
        </View>

        <View style={styles.divider} />

        {/* Health Disclaimer */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Health disclaimer</Text>
          <Text style={styles.bodyText}>
            GymOS is not medical advice. Always consult a healthcare professional before starting any diet or exercise program.
          </Text>
        </View>

        <View style={styles.divider} />

        {/* Crash Reporting Toggle */}
        <View style={styles.settingRow}>
          <View style={styles.settingText}>
            <Text style={styles.settingTitle}>Share crash reports</Text>
            <Text style={styles.settingSub}>
              Helps fix crashes automatically. Never includes food names, notes, or photos.
            </Text>
          </View>
          <Switch
            value={shareCrash}
            onValueChange={handleToggleShareCrash}
            trackColor={{ false: Q.color.lineStrong, true: Q.accent.brass }}
            thumbColor={Q.color.ink}
            accessibilityLabel="Share crash reports"
          />
        </View>

        <View style={styles.divider} />

        {/* Error Log */}
        <View style={styles.section}>
          <View style={styles.flexRow}>
            <Text style={styles.sectionTitle}>Error log ({errorLogs.length})</Text>
            {errorLogs.length > 0 && (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Clear error log"
                onPress={handleClearLogs}
                hitSlop={8}
              >
                <Text style={styles.actionLinkMute}>Clear</Text>
              </Pressable>
            )}
          </View>

          {errorLogs.length === 0 ? (
            <Text style={styles.bodyMute}>No errors recorded.</Text>
          ) : (
            <>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={showLogs ? "Hide error log" : "View error log"}
                onPress={() => setShowLogs(!showLogs)}
                style={styles.textLinkPressable}
              >
                <Text style={styles.actionLink}>
                  {showLogs ? "Hide recent errors" : "View recent errors ›"}
                </Text>
              </Pressable>

              {showLogs && (
                <View style={styles.logList}>
                  {errorLogs.map((entry) => (
                    <View key={entry.id} style={styles.logItem}>
                      <Text style={styles.logTime}>
                        {new Date(entry.timestamp).toLocaleString()}
                      </Text>
                      <Text style={styles.logMessage}>{entry.message}</Text>
                    </View>
                  ))}
                </View>
              )}
            </>
          )}
        </View>

        <View style={styles.divider} />

        {/* Legal Links */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>Legal & open source</Text>
          <View style={styles.linksList}>
            <Pressable
              accessibilityRole="link"
              accessibilityLabel="Privacy policy"
              onPress={() => openLink(LEGAL_LINKS.privacyPolicy)}
              style={styles.linkRow}
            >
              <Text style={styles.linkText}>Privacy Policy ›</Text>
            </Pressable>

            <Pressable
              accessibilityRole="link"
              accessibilityLabel="Terms of service"
              onPress={() => openLink(LEGAL_LINKS.termsOfService)}
              style={styles.linkRow}
            >
              <Text style={styles.linkText}>Terms of Service ›</Text>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Open-source licences"
              onPress={() => setShowLicenses(!showLicenses)}
              style={styles.linkRow}
            >
              <Text style={styles.linkText}>
                {showLicenses ? "Hide licences" : "Open-source licences ›"}
              </Text>
            </Pressable>
          </View>

          {showLicenses && (
            <View style={styles.licensesBox}>
              <Text style={styles.licenseItem}>• React Native (MIT)</Text>
              <Text style={styles.licenseItem}>• Expo (MIT)</Text>
              <Text style={styles.licenseItem}>• Lucide Icons (ISC)</Text>
              <Text style={styles.licenseItem}>• React Native Reanimated (MIT)</Text>
              <Text style={styles.licenseItem}>• React Native SVG (MIT)</Text>
            </View>
          )}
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
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 4,
  },
  rowLabel: {
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
    color: Q.color.mute,
  },
  rowValue: {
    fontFamily: Q.font.sansMedium,
    fontSize: 14,
    color: Q.color.ink,
    fontWeight: "500",
  },
  divider: {
    height: 1,
    backgroundColor: Q.color.line,
  },
  section: {
    gap: 6,
  },
  sectionTitle: {
    fontFamily: Q.font.sansMedium,
    fontSize: 13,
    color: Q.color.mute,
    fontWeight: "500",
  },
  bodyText: {
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
    lineHeight: 20,
    color: Q.color.ink,
  },
  bodyMute: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
  },
  settingRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 16,
  },
  settingText: {
    flex: 1,
    gap: 4,
  },
  settingTitle: {
    fontFamily: Q.font.sansMedium,
    fontSize: 15,
    color: Q.color.ink,
    fontWeight: "500",
  },
  settingSub: {
    fontFamily: Q.font.sansRegular,
    fontSize: 12,
    lineHeight: 16,
    color: Q.color.mute,
  },
  flexRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  actionLink: {
    fontFamily: Q.font.sansSemiBold,
    fontSize: 13,
    color: Q.accent.brass,
    fontWeight: "600",
  },
  actionLinkMute: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
  },
  textLinkPressable: {
    paddingVertical: 4,
    alignSelf: "flex-start",
  },
  logList: {
    marginTop: 8,
    backgroundColor: Q.color.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Q.color.line,
    padding: 10,
    gap: 8,
    maxHeight: 180,
  },
  logItem: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Q.color.line,
    paddingBottom: 6,
  },
  logTime: {
    fontFamily: Q.font.sansRegular,
    fontSize: 11,
    color: Q.color.mute,
  },
  logMessage: {
    fontFamily: Q.font.sansRegular,
    fontSize: 12,
    color: Q.color.ink,
  },
  linksList: {
    gap: 8,
    marginTop: 4,
  },
  linkRow: {
    paddingVertical: 4,
    alignSelf: "flex-start",
  },
  linkText: {
    fontFamily: Q.font.sansSemiBold,
    fontSize: 13,
    color: Q.accent.brass,
    fontWeight: "600",
  },
  licensesBox: {
    marginTop: 8,
    padding: 10,
    backgroundColor: Q.color.surface,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Q.color.line,
    gap: 4,
  },
  licenseItem: {
    fontFamily: Q.font.sansRegular,
    fontSize: 12,
    color: Q.color.mute,
  },
});