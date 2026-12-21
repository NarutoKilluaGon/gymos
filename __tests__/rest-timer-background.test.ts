import {
  scheduleRestTimerNotification,
  cancelRestTimerNotification,
  REST_NOTIFICATION_ID,
} from "@/services/notifications";

// Mock Notifications
const mockCancelScheduledNotificationAsync = jest.fn();
const mockScheduleNotificationAsync = jest.fn();

jest.mock("expo-constants", () => ({
  executionEnvironment: "bare",
}));

jest.mock("expo-notifications", () => ({
  cancelScheduledNotificationAsync: (...args: any[]) => mockCancelScheduledNotificationAsync(...args),
  scheduleNotificationAsync: (...args: any[]) => mockScheduleNotificationAsync(...args),
  SchedulableTriggerInputTypes: {
    TIME_INTERVAL: "timeInterval",
  },
}));

describe("Batch X1: Rest timer that survives backgrounding", () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it("schedules a local notification with correct title, body, and interval", async () => {
    await scheduleRestTimerNotification(90, false);

    expect(mockCancelScheduledNotificationAsync).toHaveBeenCalledWith(REST_NOTIFICATION_ID);
    expect(mockScheduleNotificationAsync).toHaveBeenCalledWith({
      identifier: REST_NOTIFICATION_ID,
      content: {
        title: "Rest complete",
        body: "Ready for your next set.",
        sound: false,
      },
      trigger: {
        type: "timeInterval",
        seconds: 90,
        repeats: false,
        channelId: "default",
      },
    });
  });

  it("configures sound if user enabled it", async () => {
    await scheduleRestTimerNotification(60, true);

    expect(mockScheduleNotificationAsync).toHaveBeenCalledWith(
      expect.objectContaining({
        content: expect.objectContaining({ sound: "default" }),
      }),
    );
  });

  it("cancels notification on skip, next set, or finish", async () => {
    await cancelRestTimerNotification();
    expect(mockCancelScheduledNotificationAsync).toHaveBeenCalledWith(REST_NOTIFICATION_ID);
  });

  it("does not schedule if seconds is 0 or negative", async () => {
    await scheduleRestTimerNotification(0, false);
    expect(mockScheduleNotificationAsync).not.toHaveBeenCalled();

    await scheduleRestTimerNotification(-10, false);
    expect(mockScheduleNotificationAsync).not.toHaveBeenCalled();
  });
});
