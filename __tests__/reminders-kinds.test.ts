import AsyncStorage from "@react-native-async-storage/async-storage";

import {
  getReminderPrefs,
  saveReminderPrefs,
  type ReminderPrefs,
} from "@/storage/repositories/reminders";
import { REMINDER_KINDS } from "@/services/notifications";

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe("reminder kinds", () => {
  it("includes sleep and supplements in the scheduled set", () => {
    expect(REMINDER_KINDS).toContain("sleep");
    expect(REMINDER_KINDS).toContain("supplements");
  });

  it("defaults the new kinds off with a sensible time", async () => {
    const prefs = await getReminderPrefs();

    expect(prefs.sleep).toEqual({
      enabled: false,
      time: { hour: 22, minute: 0 },
    });
    expect(prefs.supplements).toEqual({
      enabled: false,
      time: { hour: 9, minute: 0 },
    });
  });

  it("loads prefs saved before the new kinds existed", async () => {
    const legacy = {
      workout: { enabled: true, time: { hour: 18, minute: 30 } },
      meals: { enabled: false, time: { hour: 12, minute: 30 } },
      water: { enabled: false, intervalHours: 2 },
      streak: { enabled: false, time: { hour: 21, minute: 0 } },
    };

    await AsyncStorage.setItem("@gymos/reminders", JSON.stringify(legacy));

    const prefs = await getReminderPrefs();

    expect(prefs.workout).toEqual(legacy.workout);
    expect(prefs.sleep?.enabled).toBe(false);
    expect(prefs.supplements?.enabled).toBe(false);
  });

  it("round-trips an enabled sleep reminder", async () => {
    const prefs: ReminderPrefs = {
      ...(await getReminderPrefs()),
      sleep: { enabled: true, time: { hour: 22, minute: 15 } },
    };

    await saveReminderPrefs(prefs);

    expect((await getReminderPrefs()).sleep).toEqual(prefs.sleep);
  });
});
