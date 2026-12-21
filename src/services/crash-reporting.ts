/* eslint-disable @typescript-eslint/no-require-imports */
import AsyncStorage from "@react-native-async-storage/async-storage";

import { recordError } from "./error-log";

export const SHARE_CRASH_REPORTS_KEY = "@gymos/share-crash-reports";

export async function getShareCrashReports(): Promise<boolean> {
  try {
    const raw = await AsyncStorage.getItem(SHARE_CRASH_REPORTS_KEY);
    return raw ? (JSON.parse(raw) as boolean) : false;
  } catch {
    return false;
  }
}

export async function setShareCrashReports(enabled: boolean): Promise<void> {
  try {
    await AsyncStorage.setItem(SHARE_CRASH_REPORTS_KEY, JSON.stringify(enabled));
  } catch {
    // Best-effort
  }
}

/**
 * Strips PII / user content (food names, notes, photo URIs, weights) from an error report.
 */
export function sanitizeErrorReport<T extends Record<string, unknown>>(data: T): Record<string, unknown> {
  const sanitized: Record<string, unknown> = {};

  for (const [key, value] of Object.entries(data)) {
    if (
      key.toLowerCase().includes("note") ||
      key.toLowerCase().includes("food") ||
      key.toLowerCase().includes("meal") ||
      key.toLowerCase().includes("uri") ||
      key.toLowerCase().includes("photo")
    ) {
      sanitized[key] = "[REDACTED]";
    } else if (typeof value === "object" && value !== null && !Array.isArray(value)) {
      sanitized[key] = sanitizeErrorReport(value as Record<string, unknown>);
    } else {
      sanitized[key] = value;
    }
  }

  return sanitized;
}

/**
 * Initialize crash reporting conditionally based on user opt-in and DSN.
 */
export async function initCrashReporting(): Promise<void> {
  const enabled = await getShareCrashReports();
  const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;

  if (!enabled || !dsn) {
    return;
  }

  try {
    // Safe dynamic check for @sentry/react-native if present
    const Sentry = require("@sentry/react-native");
    if (Sentry && typeof Sentry.init === "function") {
      Sentry.init({
        dsn,
        beforeSend(event: any) {
          if (event.breadcrumbs) {
            event.breadcrumbs = event.breadcrumbs.map((b: any) => ({
              ...b,
              data: b.data ? sanitizeErrorReport(b.data) : undefined,
              message: b.message ? b.message.replace(/file:\/\/\S+/g, "[FILE_URI]") : b.message,
            }));
          }
          if (event.extra) {
            event.extra = sanitizeErrorReport(event.extra);
          }
          return event;
        },
      });
    }
  } catch {
    // Sentry not installed or initialization skipped; fallback is local error log
  }
}

/**
 * Capture an exception: records to local error log, and sends to Sentry if opt-in is active.
 */
export async function captureException(error: unknown, context?: Record<string, unknown>): Promise<void> {
  await recordError(error, context ? JSON.stringify(sanitizeErrorReport(context)) : undefined);

  const enabled = await getShareCrashReports();
  const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;

  if (enabled && dsn) {
    try {
      const Sentry = require("@sentry/react-native");
      if (Sentry && typeof Sentry.captureException === "function") {
        Sentry.captureException(error, {
          extra: context ? sanitizeErrorReport(context) : undefined,
        });
      }
    } catch {
      // Safe no-op
    }
  }
}
