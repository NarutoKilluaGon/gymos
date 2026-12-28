/**
 * Local notification reminders, fully offline (no remote push).
 *
 * Uses lazy dynamic import of expo-notifications so the entire module
 * degrades gracefully on Expo Go (SDK 53+ removed push support there).
 * All exported functions are safe no-ops when the module can't load.
 */

import { Platform } from "react-native";
import Constants, { ExecutionEnvironment } from "expo-constants";
import { Q } from "@/constants/quiet";

import type {
  ReminderConfig,
  ReminderPrefs,
  WaterReminderConfig,
} from "@/storage/repositories/reminders";

export type ReminderKind =
  | "workout"
  | "meals"
  | "water"
  | "weeklyReview"
  | "sleep"
  | "supplements";

export const REMINDER_KINDS: ReminderKind[] = [
  "workout",
  "meals",
  "water",
  "weeklyReview",
  "sleep",
  "supplements",
];

const CHANNEL_ID = "default";

const NOTIFICATION_ID = (kind: ReminderKind) =>
  `gymos-reminder-${kind}`;

const CONTENT: Record<ReminderKind, { title: string; body: string }> = {
  workout: {
    title: "Time to train",
    body: "A quick nudge for today's workout. Show up.",
  },
  meals: {
    title: "Time for a meal",
    body: "Don't forget to log what you eat.",
  },
  water: {
    title: "Drink water",
    body: "Hydration is key. Log a glass.",
  },
  weeklyReview: {
    title: "Your week in review",
    body: "Take a quiet look back at your progress this week.",
  },
  sleep: {
    title: "Wind down",
    body: "A bedtime nudge so tomorrow starts rested.",
  },
  supplements: {
    title: "Your supplements",
    body: "Take your stack and log it while you remember.",
  },
};

let Notifications: any = null;
let loadAttempted = false;

async function loadModule(): Promise<boolean> {
  if (
    Platform.OS === "android" &&
    Constants?.executionEnvironment === ExecutionEnvironment.StoreClient
  ) {
    return false;
  }

  if (loadAttempted) return Notifications !== null;
  loadAttempted = true;

  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    Notifications = require("expo-notifications");
    return true;
  } catch {
    return false;
  }
}

let handlerSet = false;

/** Show banners while the app is foregrounded, no sound. */
function setForegroundHandler(): void {
  if (handlerSet || !Notifications) return;
  handlerSet = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

/** Ensure the Android notification channel exists (required on Android 13+). */
export async function setupNotifications(): Promise<void> {
  if (!(await loadModule())) return;

  setForegroundHandler();

  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: "Reminders",
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: Q.accent.brass,
    });
  }
}

/** Request notification permission; returns true when granted. */
export async function requestNotificationPermission(): Promise<boolean> {
  if (!(await loadModule())) return false;

  const current = await Notifications.getPermissionsAsync();
  let status = current.status;

  if (status !== "granted") {
    const requested = await Notifications.requestPermissionsAsync();
    status = requested.status;
  }

  return status === "granted";
}

/** Daily-at-time trigger: DAILY on Android, repeating CALENDAR on iOS. */
function dailyTrigger(
  hour: number,
  minute: number,
): any {
  if (Platform.OS === "android") {
    return {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour,
      minute,
      channelId: CHANNEL_ID,
    };
  }

  return {
    type: Notifications.SchedulableTriggerInputTypes.CALENDAR,
    hour,
    minute,
    repeats: true,
  };
}

async function scheduleDaily(
  kind: "workout" | "meals" | "sleep" | "supplements",
  config: ReminderConfig,
): Promise<void> {
  if (!config.enabled || !Notifications) return;

  await Notifications.scheduleNotificationAsync({
    identifier: NOTIFICATION_ID(kind),
    content: CONTENT[kind],
    trigger: dailyTrigger(config.time.hour, config.time.minute),
  });
}

async function scheduleWater(
  config: WaterReminderConfig,
): Promise<void> {
  if (!config.enabled || !Notifications) return;

  await Notifications.scheduleNotificationAsync({
    identifier: NOTIFICATION_ID("water"),
    content: CONTENT.water,
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
      seconds: config.intervalHours * 60 * 60,
      repeats: true,
      channelId: CHANNEL_ID,
    },
  });
}

/** Cancel a single reminder (safe if it was never scheduled). */
export async function cancelReminder(kind: ReminderKind): Promise<void> {
  if (!Notifications) return;

  try {
    await Notifications.cancelScheduledNotificationAsync(
      NOTIFICATION_ID(kind),
    );
  } catch {
    // No scheduled notification with that id — nothing to cancel.
  }
}

async function scheduleWeeklyReview(
  config: ReminderConfig | undefined,
): Promise<void> {
  if (!config || !config.enabled || !Notifications) return;

  await Notifications.scheduleNotificationAsync({
    identifier: NOTIFICATION_ID("weeklyReview"),
    content: CONTENT.weeklyReview,
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.WEEKLY,
      weekday: 1, // Sunday
      hour: config.time.hour,
      minute: config.time.minute,
      channelId: CHANNEL_ID,
    },
  });
}

/**
 * Apply the full set of reminder prefs: cancels every reminder then
 * re-schedules the enabled ones. Idempotent, safe to call at startup.
 */
export async function applyReminders(
  prefs: ReminderPrefs,
): Promise<void> {
  if (!(await loadModule())) return;

  for (const kind of REMINDER_KINDS) {
    await cancelReminder(kind);
  }
  await cancelLegacyStreakNotifications();

  await Promise.all([
    scheduleDaily("workout", prefs.workout),
    scheduleDaily("meals", prefs.meals),
    scheduleWater(prefs.water),
    scheduleWeeklyReview(prefs.weeklyReview),
    prefs.sleep ? scheduleDaily("sleep", prefs.sleep) : Promise.resolve(),
    prefs.supplements
      ? scheduleDaily("supplements", prefs.supplements)
      : Promise.resolve(),
  ]);
}

/** Cancel every scheduled reminder (e.g. all prefs turned off). */
export async function cancelAllReminders(): Promise<void> {
  if (!(await loadModule())) return;

  for (const kind of REMINDER_KINDS) {
    await cancelReminder(kind);
  }
  await cancelLegacyStreakNotifications();
}

export const REST_NOTIFICATION_ID = "gymos-rest-timer";

/** Schedule a local notification when rest timer ends */
export async function scheduleRestTimerNotification(
  seconds: number,
  sound = false,
): Promise<void> {
  if (seconds <= 0) return;
  if (!(await loadModule()) || !Notifications) return;

  try {
    await Notifications.cancelScheduledNotificationAsync(REST_NOTIFICATION_ID);
    await Notifications.scheduleNotificationAsync({
      identifier: REST_NOTIFICATION_ID,
      content: {
        title: "Rest complete",
        body: "Ready for your next set.",
        sound: sound ? "default" : false,
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
        seconds: Math.max(1, Math.round(seconds)),
        repeats: false,
        channelId: CHANNEL_ID,
      },
    });
  } catch {
    // Non-fatal
  }
}

import { planDailyNudges, type NudgeInput, type PlannedNudge } from "@/services/nudges";

/** Cancel any active rest timer notification */
export async function cancelRestTimerNotification(): Promise<void> {
  if (!Notifications) {
    if (!(await loadModule()) || !Notifications) return;
  }

  try {
    await Notifications.cancelScheduledNotificationAsync(REST_NOTIFICATION_ID);
  } catch {
    // Non-fatal
  }
}

const LEGACY_STREAK_NOTIFICATION_IDS = [
  "gymos-reminder-streak",
  "nudge-streak-grace",
] as const;

/** Cancel any notifications left over from the removed streak feature. */
export async function cancelLegacyStreakNotifications(): Promise<void> {
  if (!Notifications) {
    if (!(await loadModule()) || !Notifications) return;
  }
  for (const id of LEGACY_STREAK_NOTIFICATION_IDS) {
    await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
  }
}

const SMART_NUDGE_IDS = [
  "nudge-protein-gap",
  "nudge-workout-target",
  "nudge-weigh-in",
] as const;

/**
 * Deterministically evaluates and schedules up to 2 local smart nudges,
 * respecting quiet hours (default 22:00-08:00). Never sends more than 2/day.
 */
export async function scheduleSmartNudges(
  input: NudgeInput,
): Promise<PlannedNudge[]> {
  const planned = planDailyNudges(input);
  if (!(await loadModule()) || !Notifications) return planned;

  try {
    for (const id of [...SMART_NUDGE_IDS, ...LEGACY_STREAK_NOTIFICATION_IDS]) {
      await Notifications.cancelScheduledNotificationAsync(id).catch(() => {});
    }

    for (let i = 0; i < planned.length; i++) {
      const nudge = planned[i]!;
      await Notifications.scheduleNotificationAsync({
        identifier: nudge.id,
        content: {
          title: nudge.title,
          body: nudge.body,
          data: { route: nudge.route, kind: nudge.kind },
        },
        trigger: {
          type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL,
          seconds: 60 + i * 3600,
          repeats: false,
          channelId: CHANNEL_ID,
        },
      });
    }
  } catch {
    // Non-fatal
  }

  return planned;
}
