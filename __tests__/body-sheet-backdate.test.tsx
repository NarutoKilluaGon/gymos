import AsyncStorage from "@react-native-async-storage/async-storage";
import { createElement } from "react";

import { BodySheet } from "@/components/quick-add/body-sheet";
import { getDailyActivity } from "@/storage/daily";
import { addDaysToKey, getTodayKey } from "@/utils/date";

jest.mock("expo-image", () => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const React = require("react");
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { View } = require("react-native");

  const Image = (props: Record<string, unknown>) =>
    React.createElement(View, props, null);
  Image.displayName = "MockExpoImage";

  return { Image };
});

jest.mock("expo-image-picker", () => ({
  requestCameraPermissionsAsync: jest.fn(async () => ({ granted: true })),
  requestMediaLibraryPermissionsAsync: jest.fn(async () => ({ granted: true })),
  launchImageLibraryAsync: jest.fn(async () => ({ canceled: true, assets: [] })),
  launchCameraAsync: jest.fn(async () => ({ canceled: true, assets: [] })),
}));

/* eslint-disable @typescript-eslint/no-require-imports */
const TestRenderer = require("react-test-renderer");
const act: (callback: () => unknown) => void | Promise<void> = TestRenderer.act;

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Renderer = { root: any; unmount: () => void };

async function renderWeighIn(): Promise<Renderer> {
  let renderer: Renderer | undefined;

  await act(async () => {
    renderer = TestRenderer.create(
      createElement(BodySheet, {
        visible: true,
        initialTab: "weight",
        onClose: jest.fn(),
      }),
    );
  });

  return renderer!;
}

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe("Body sheet backdating", () => {
  it("saves a weigh-in to the day chosen in the date row", async () => {
    const yesterday = addDaysToKey(getTodayKey(), -1);
    const renderer = await renderWeighIn();

    await act(async () => {
      renderer.root
        .findByProps({ accessibilityLabel: "Previous day" })
        .props.onPress();
    });

    const input = renderer.root.findByProps({ accessibilityLabel: "Weight value" });
    await act(async () => {
      input.props.onChangeText("80");
    });

    await act(async () => {
      await renderer.root
        .findByProps({ accessibilityLabel: "Save weight" })
        .props.onPress();
    });

    const pastDay = await getDailyActivity(yesterday);
    expect(
      pastDay.measurements.some((m) => m.type === "weight" && m.value === 80),
    ).toBe(true);

    const today = await getDailyActivity(getTodayKey());
    expect(today.measurements.filter((m) => m.type === "weight")).toHaveLength(0);

    await act(async () => renderer.unmount());
  });

  it("cannot step past today", async () => {
    const renderer = await renderWeighIn();

    const next = renderer.root.findByProps({ accessibilityLabel: "Next day" });

    expect(next.props.disabled).toBe(true);

    await act(async () => renderer.unmount());
  });
});
