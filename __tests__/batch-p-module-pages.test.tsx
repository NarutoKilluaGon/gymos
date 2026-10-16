import React, { createElement } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import SleepScreen from "@/app/sleep";
import MoveScreen from "@/app/move";
import SupplementsScreen from "@/app/supplements";

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}));

jest.mock("expo-router", () => ({
  useRouter: () => ({
    canGoBack: () => true,
    back: jest.fn(),
    push: jest.fn(),
  }),
  useFocusEffect: (effect: any) => {
    const ReactHook = require("react");
    ReactHook.useEffect(() => {
      return effect();
    }, [effect]);
  },
}));

jest.mock("expo-sensors", () => ({
  Pedometer: {
    isAvailableAsync: jest.fn().mockResolvedValue(true),
    getPermissionsAsync: jest.fn().mockResolvedValue({ granted: true, canAskAgain: true }),
    requestPermissionsAsync: jest.fn().mockResolvedValue({ granted: true }),
    watchStepCount: jest.fn().mockReturnValue({ remove: jest.fn() }),
  },
}));

/* eslint-disable @typescript-eslint/no-require-imports */
const TestRenderer = require("react-test-renderer");

function render(element: React.ReactElement) {
  let renderer: any;
  TestRenderer.act(() => {
    renderer = TestRenderer.create(element);
  });
  return renderer;
}

beforeEach(async () => {
  await AsyncStorage.clear();
});

describe("Batch P: Module Pages (Sleep, Move, Supplements)", () => {
  describe("SleepScreen", () => {
    it("renders Sleep module page with hero, target, and primary action", async () => {
      let r: any;
      await TestRenderer.act(async () => {
        r = render(createElement(SleepScreen));
      });

      const json = JSON.stringify(r.toJSON());
      expect(json).toContain("Sleep");
      expect(json).toContain("Target 8h");
      expect(json).toContain("Going to sleep");
      expect(json).toContain("History");
    });
  });

  describe("MoveScreen", () => {
    it("renders Move module page with step count and weekbars", async () => {
      let r: any;
      await TestRenderer.act(async () => {
        r = render(createElement(MoveScreen));
      });

      const json = JSON.stringify(r.toJSON());
      expect(json).toContain("Move");
      expect(json).toContain("Goal 8,000");
      expect(json).toContain("Days at goal this week");
    });
  });

  describe("SupplementsScreen", () => {
    it("renders Supplements page with Today checklist and Stack section", async () => {
      let r: any;
      await TestRenderer.act(async () => {
        r = render(createElement(SupplementsScreen));
      });

      const json = JSON.stringify(r.toJSON());
      expect(json).toContain("Supplements");
      expect(json).toContain("Today");
      expect(json).toContain("Stack");
      expect(json).toContain("+ Add");
    });
  });
});
