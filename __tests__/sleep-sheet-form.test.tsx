import AsyncStorage from "@react-native-async-storage/async-storage";
import { createElement } from "react";

import { SleepSheet } from "@/components/quick-add/sleep-sheet";
import { getAllSleep, logSleepSession } from "@/storage/repositories/sleep";

jest.mock("expo-haptics", () => ({
  notificationAsync: jest.fn(async () => {}),
  NotificationFeedbackType: { Success: "success", Error: "error" },
}));

/* eslint-disable @typescript-eslint/no-require-imports */
const TestRenderer = require("react-test-renderer");
const act: (callback: () => unknown) => Promise<void> = TestRenderer.act;

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Renderer = { root: any; unmount: () => void };

async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}

function findByLabel(renderer: Renderer, label: string) {
  return renderer.root.findAll(
    (node: any) =>
      node.props?.accessibilityLabel === label &&
      typeof node.props?.onPress === "function",
  )[0];
}

function inputByLabel(renderer: Renderer, label: string) {
  return renderer.root.findAll(
    (node: any) =>
      node.props?.accessibilityLabel === label &&
      typeof node.props?.onChangeText === "function",
  )[0];
}

async function press(renderer: Renderer, label: string) {
  const target = findByLabel(renderer, label);

  expect(target).toBeDefined();

  await act(async () => {
    await target.props.onPress();
  });
  await settle();
}

async function changeText(renderer: Renderer, label: string, value: string) {
  const target = inputByLabel(renderer, label);

  expect(target).toBeDefined();

  await act(async () => {
    target.props.onChangeText(value);
  });
}

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe("SleepSheet", () => {
  it("logs last night from bedtime and wake time", async () => {
    const onSaved = jest.fn();
    const onClose = jest.fn();
    let renderer: Renderer | undefined;

    await act(async () => {
      renderer = TestRenderer.create(
        createElement(SleepSheet, {
          visible: true,
          onClose,
          onSaved,
          defaultDateKey: "2026-10-15",
        }),
      );
    });

    await changeText(renderer!, "Bedtime", "23:15");
    await changeText(renderer!, "Wake time", "06:45");
    await press(renderer!, "Save sleep");

    const stored = await getAllSleep();

    expect(stored).toHaveLength(1);
    expect(
      new Date(stored[0].endedAt!).getTime() -
        new Date(stored[0].startedAt).getTime(),
    ).toBe(7.5 * 3_600_000);
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalled();

    await act(async () => renderer?.unmount());
  });

  it("prefills an existing night and saves the edit", async () => {
    const existing = await logSleepSession({
      dateKey: "2026-10-12",
      bedtime: "23:00",
      wakeTime: "07:00",
      quality: 3,
    });
    const onSaved = jest.fn();
    let renderer: Renderer | undefined;

    await act(async () => {
      renderer = TestRenderer.create(
        createElement(SleepSheet, {
          visible: true,
          onClose: () => {},
          onSaved,
          initial: existing,
          defaultDateKey: "2026-10-15",
        }),
      );
    });

    const bedtime = inputByLabel(renderer!, "Bedtime");
    expect(bedtime.props.value).toBe("23:00");

    await changeText(renderer!, "Wake time", "08:30");
    await press(renderer!, "Save changes");

    const stored = await getAllSleep();

    expect(stored).toHaveLength(1);
    expect(
      new Date(stored[0].endedAt!).getTime() -
        new Date(stored[0].startedAt).getTime(),
    ).toBe(9.5 * 3_600_000);

    await act(async () => renderer?.unmount());
  });

  it("refuses to save equal clock times", async () => {
    let renderer: Renderer | undefined;

    await act(async () => {
      renderer = TestRenderer.create(
        createElement(SleepSheet, {
          visible: true,
          onClose: () => {},
          defaultDateKey: "2026-10-15",
        }),
      );
    });

    await changeText(renderer!, "Bedtime", "23:00");
    await changeText(renderer!, "Wake time", "23:00");
    await press(renderer!, "Save sleep");

    expect(await getAllSleep()).toHaveLength(0);

    await act(async () => renderer?.unmount());
  });
});
