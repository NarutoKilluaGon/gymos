import AsyncStorage from "@react-native-async-storage/async-storage";

import { createId } from "@/utils/id";

export const ERROR_LOG_STORAGE_KEY = "@gymos/error-log";
const MAX_ERROR_LOGS = 20;

export type ErrorLogEntry = {
  id: string;
  timestamp: string;
  message: string;
  stack?: string;
  componentStack?: string;
};

/**
 * Record an error into the bounded local error log (last 20 entries).
 * Completely safe and non-blocking.
 */
export async function recordError(
  error: unknown,
  componentStack?: string,
): Promise<ErrorLogEntry> {
  const message =
    error instanceof Error
      ? error.message
      : typeof error === "string"
        ? error
        : "Unknown error";
  const stack = error instanceof Error ? error.stack : undefined;

  const entry: ErrorLogEntry = {
    id: createId(),
    timestamp: new Date().toISOString(),
    message,
    stack,
    componentStack,
  };

  try {
    const raw = await AsyncStorage.getItem(ERROR_LOG_STORAGE_KEY);
    const logs: ErrorLogEntry[] = raw ? (JSON.parse(raw) as ErrorLogEntry[]) : [];

    logs.unshift(entry);
    if (logs.length > MAX_ERROR_LOGS) {
      logs.splice(MAX_ERROR_LOGS);
    }

    await AsyncStorage.setItem(ERROR_LOG_STORAGE_KEY, JSON.stringify(logs));
  } catch {
    // Logging is best-effort and must never throw
  }

  return entry;
}

export async function getErrorLogs(): Promise<ErrorLogEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(ERROR_LOG_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as ErrorLogEntry[]) : [];
  } catch {
    return [];
  }
}

export async function clearErrorLogs(): Promise<void> {
  try {
    await AsyncStorage.removeItem(ERROR_LOG_STORAGE_KEY);
  } catch {
    // Best-effort
  }
}
