import { createElement } from "react";
import { LogFoodSheet } from "@/components/nutrition/log-food-sheet";
import type { FoodLogger } from "@/hooks/use-food-logger";
import { getAllMeals } from "@/storage/repositories/meals";
import { saveDraft } from "@/services/nourish/diary";
import { timestampForKey } from "@/utils/date";

jest.mock("@/storage/repositories/meals", () => ({ getAllMeals: jest.fn() }));
jest.mock("@/storage/repositories/saved-foods", () => ({ getSavedFoods: jest.fn(async () => []) }));
jest.mock("@/services/nourish/diary", () => ({ saveDraft: jest.fn(async () => []) }));
jest.mock("@/hooks/use-today-key", () => ({ useTodayKey: () => "2026-12-20" }));
jest.mock("@/utils/toast", () => ({ showToast: jest.fn() }));
jest.mock("@/components/nutrition/nourish-ui", () => {
  const { View } = require("react-native");
  const React = require("react");
  return {
    Sheet: ({ visible, children }: any) => visible ? React.createElement(View, null, children) : null,
    Field: () => null, Pill: () => null, Button: () => null,
  };
});
let mockLogger: FoodLogger;
jest.mock("@/components/nutrition/log-sheets", () => ({
  ReviewSheet: ({ logger }: { logger: FoodLogger }) => { mockLogger = logger; return null; },
  ManualSheet: () => null,
}));
/* eslint-disable @typescript-eslint/no-require-imports */
const TestRenderer = require("react-test-renderer");
const act = TestRenderer.act;
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("Home recent food waits for confirmation and resolves today at tap time", async () => {
  jest.useFakeTimers();
  jest.setSystemTime(new Date(2026, 11, 20, 23, 59));
  (getAllMeals as jest.Mock).mockResolvedValue([{
    id: "dal", name: "Dal", qty: "1 bowl", calories: 210, protein: 12, carbs: 30, fat: 5,
    timestamp: timestampForKey("2026-12-20", "12:00"),
  }]);
  const onClose = jest.fn();
  const onLogged = jest.fn();
  let renderer: any;
  try {
    await act(async () => {
      renderer = TestRenderer.create(createElement(LogFoodSheet, { visible: true, onClose, onLogged }));
    });
    jest.setSystemTime(new Date(2026, 11, 21, 0, 1));
    const button = renderer.root.findAll((node: any) => node.props.accessibilityLabel === "Log again: Dal, 1 bowl" && typeof node.props.onPress === "function")[0];
    await act(async () => button.props.onPress());
    expect(saveDraft).not.toHaveBeenCalled();
    expect(mockLogger.review?.dayKey).toBe("2026-12-21");
    await act(async () => mockLogger.confirm());
    expect(saveDraft).toHaveBeenCalledWith(expect.objectContaining({
      dayKey: "2026-12-21", items: [expect.objectContaining({ name: "Dal", calories: 210, source: "recent" })],
    }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(onLogged).toHaveBeenCalledTimes(1);
  } finally {
    await act(async () => renderer?.unmount());
    jest.useRealTimers();
  }
});
