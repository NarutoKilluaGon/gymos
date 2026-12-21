import React, { Component, type ErrorInfo, type ReactNode } from "react";
import {
  ActivityIndicator,
  Pressable,
  SafeAreaView,
  StyleSheet,
  Text,
  View,
} from "react-native";

import { Button } from "@/components/ds/button";
import { Q } from "@/constants/quiet";
import { captureException } from "@/services/crash-reporting";
import { shareExport } from "@/services/export";

type Props = {
  children: ReactNode;
};

type State = {
  hasError: boolean;
  error?: Error;
  exporting: boolean;
  exportMessage?: string;
};

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    exporting: false,
  };

  static getDerivedStateFromError(error: Error): State {
    return { hasError: true, error, exporting: false };
  }

  componentDidCatch(error: Error, errorInfo: ErrorInfo): void {
    void captureException(error, {
      componentStack: errorInfo.componentStack,
    });
  }

  handleReset = (): void => {
    this.setState({ hasError: false, error: undefined, exporting: false });
  };

  handleExport = async (): Promise<void> => {
    this.setState({ exporting: true, exportMessage: undefined });
    try {
      await shareExport();
      this.setState({ exporting: false });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Export failed";
      this.setState({ exporting: false, exportMessage: msg });
    }
  };

  render(): ReactNode {
    if (this.state.hasError) {
      return (
        <SafeAreaView style={styles.container}>
          <View style={styles.content}>
            <View style={styles.textBlock}>
              <Text style={styles.title}>
                Something went wrong, but your data is safe on this device.
              </Text>
              <Text style={styles.subtitle}>
                You can try reloading the app, or export a complete backup of your data right now.
              </Text>
            </View>

            <View style={styles.actions}>
              <Button
                label="Try again"
                onPress={this.handleReset}
                style={styles.retryButton}
              />

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Export my data"
                onPress={this.handleExport}
                disabled={this.state.exporting}
                style={styles.exportLink}
              >
                {this.state.exporting ? (
                  <ActivityIndicator size="small" color={Q.accent.brass} />
                ) : (
                  <Text style={styles.exportText}>Export my data ›</Text>
                )}
              </Pressable>

              {this.state.exportMessage ? (
                <Text style={styles.errorFeedback}>
                  {this.state.exportMessage}
                </Text>
              ) : null}
            </View>
          </View>
        </SafeAreaView>
      );
    }

    return this.props.children;
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Q.color.bg,
  },
  content: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 24,
    gap: 32,
  },
  textBlock: {
    gap: 12,
  },
  title: {
    fontFamily: Q.font.sansMedium,
    fontSize: 20,
    lineHeight: 26,
    color: Q.color.ink,
    fontWeight: "500",
  },
  subtitle: {
    fontFamily: Q.font.sansRegular,
    fontSize: 14,
    lineHeight: 20,
    color: Q.color.mute,
  },
  actions: {
    gap: 18,
    alignItems: "stretch",
  },
  retryButton: {
    width: "100%",
  },
  exportLink: {
    alignItems: "center",
    justifyContent: "center",
    minHeight: 44,
    paddingVertical: 8,
  },
  exportText: {
    fontFamily: Q.font.sansSemiBold,
    fontSize: 14,
    fontWeight: "600",
    color: Q.accent.brass,
  },
  errorFeedback: {
    fontFamily: Q.font.sansRegular,
    fontSize: 13,
    color: Q.color.mute,
    textAlign: "center",
  },
});
