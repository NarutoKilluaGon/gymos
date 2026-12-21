import { createElement } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import TestRenderer, { act } from "react-test-renderer";
import { CardioSheet } from "@/components/nutrition/more-sheets";
import { Button, Field } from "@/components/nutrition/nourish-ui";
import { ReviewSheet } from "@/components/nutrition/log-sheets";
import { useFoodLogger } from "@/hooks/use-food-logger";
import { addSavedFood, getSavedFoods, type SavedFood } from "@/storage/repositories/saved-foods";
import { resolveStage1 } from "@/services/nourish/resolve-log";

jest.mock("@/services/meal-description-ai-provider", () => ({
  ...jest.requireActual("@/services/meal-description-ai-provider"),
  getDescriptionAiProvider: () => null,
}));
jest.mock("@/utils/toast", () => ({ showToast: jest.fn(), showUndoToast: jest.fn() }));

let renderer: TestRenderer.ReactTestRenderer;
let logger: ReturnType<typeof useFoodLogger>;
beforeEach(async () => { await AsyncStorage.clear(); });
afterEach(async () => { if (renderer) await act(async () => renderer.unmount()); });

async function openCardio(save: jest.Mock, text = "30 min cycling + 20 min walk") {
  const close = jest.fn();
  await act(async () => {
    renderer = TestRenderer.create(createElement(CardioSheet, {
      visible: true, initialText: text, weightKg: 70, onClose: close, onSave: save,
    }));
  });
  return close;
}
async function pressSave() {
  await act(async () => renderer.root.findAllByType(Button).find((b) => b.props.label.startsWith("Save"))!.props.onPress());
}
async function edit(label: string, value: string) {
  await act(async () => renderer.root.findAllByType(Field).find((f) => f.props.label === label)!.props.onChangeText(value));
}

test.each([
  "30 min cycling + 25 min walk",
  "25 min walk + 30 min cycling",
  "25 min walk",
])("partial save then edit/reorder/remove pending text: %s", async (text) => {
  const save = jest.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false).mockResolvedValue(true);
  const close = await openCardio(save);
  await pressSave();
  expect(close).not.toHaveBeenCalled();
  await edit("What did you do?", text);
  await pressSave();
  expect(save.mock.calls.filter(([entry]) => entry.activity === "cycling")).toHaveLength(1);
  expect(save.mock.calls.at(-1)![0]).toMatchObject({ activity: "walking", minutes: 25 });
  expect(close).toHaveBeenCalledTimes(1);
});

test("override edits allocate only the remaining calories, preserving successful rows", async () => {
  const save = jest.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false).mockResolvedValue(true);
  await openCardio(save);
  await edit("Calories burned (optional override)", "400");
  await pressSave();
  const savedCalories = save.mock.calls[0][0].kcal;
  await edit("Calories burned (optional override)", "500");
  await pressSave();
  expect(save).toHaveBeenCalledTimes(3);
  expect(save.mock.calls[2][0].kcal + savedCalories).toBe(500);
});

test("a lower override cannot silently reduce already-saved calories", async () => {
  const save = jest.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false).mockResolvedValue(true);
  const close = await openCardio(save);
  await pressSave();
  await edit("Calories burned (optional override)", "1");
  await pressSave();
  expect(save).toHaveBeenCalledTimes(2);
  expect(close).not.toHaveBeenCalled();
});

test("identical activities keep separate occurrences and a rejection can be retried", async () => {
  const save = jest.fn().mockResolvedValueOnce(true).mockRejectedValueOnce(new Error("storage unavailable")).mockResolvedValue(true);
  const close = await openCardio(save, "20 min walk + 20 min walk");
  await pressSave();
  expect(close).not.toHaveBeenCalled();
  await pressSave();
  expect(save).toHaveBeenCalledTimes(3);
  expect(close).toHaveBeenCalledTimes(1);
});

test("removing a failed duplicate retains the successful occurrence", async () => {
  const save = jest.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true).mockResolvedValue(true);
  const close = await openCardio(save, "20 min walk + 20 min walk");
  await pressSave();
  await edit("What did you do?", "20 min walk");
  await pressSave();
  expect(save).toHaveBeenCalledTimes(2);
  expect(close).toHaveBeenCalledTimes(1);
});

test("two presses in the same render cannot start overlapping saves", async () => {
  let finish!: (value: boolean) => void;
  const save = jest.fn(() => new Promise<boolean>((resolve) => { finish = resolve; }));
  const close = await openCardio(save, "20 min walk");
  const press = renderer.root.findAllByType(Button).find((b) => b.props.label.startsWith("Save"))!.props.onPress;
  await act(async () => { press(); press(); });
  expect(save).toHaveBeenCalledTimes(1);
  await act(async () => finish(true));
  expect(close).toHaveBeenCalledTimes(1);
});

async function openFood(saved: SavedFood[]) {
  function Harness() {
    logger = useFoodLogger({ dayKey: "2026-12-21", saved, filled: new Set(), save: async () => true });
    return createElement(ReviewSheet, { logger });
  }
  await act(async () => { renderer = TestRenderer.create(createElement(Harness)); });
}
async function convert(text: string, unit: string, measure: number, remember: boolean) {
  await act(async () => { await logger.submit(text); });
  expect({ text, row: logger.review?.stagedSegments?.[0] }).toMatchObject({ row: { needsConversion: expect.any(Object) } });
  const field = renderer.root.findAllByType(Field).find((f) => String(f.props.label).startsWith(`${unit} per 1`))!;
  await act(async () => field.props.onChangeText(String(measure)));
  if (!remember) {
    const checkbox = renderer.root.findAll((n) => n.props.accessibilityRole === "checkbox" && typeof n.props.onPress === "function")[0];
    await act(async () => checkbox.props.onPress());
  }
  const apply = renderer.root.findAll((n) => String(n.props.accessibilityLabel).startsWith(`Apply ${unit} conversion`) && typeof n.props.onPress === "function")[0];
  await act(async () => apply.props.onPress());
  expect(logger.review?.stagedSegments?.[0].status).toBe("matched");
}

test.each([true, false])("bowl conversion scales all nutrients; remember = %s", async (remember) => {
  const food = await addSavedFood("Paneer", { calories: 300, protein: 18, fiber: 2, sodium: 0 }, undefined, {
    qty: "100 g", basis: { kind: "per_100g", state: "cooked", servingMassG: 100 },
  });
  await openFood([food]);
  await convert("2 bowls Paneer", "g", 150, remember);
  expect(logger.review?.items[0]).toMatchObject({ calories: 900, protein: 54, fiber: 6, sodium: 0, qty: "2 bowl" });
  expect(logger.review?.items[0].iron).toBeUndefined();
  const persisted = await getSavedFoods();
  expect(persisted[0].basis?.state).toBe("cooked");
  expect(persisted[0].basis?.servingMassG).toBe(100);
  await act(async () => renderer.unmount());
  await openFood(persisted);
  await act(async () => { await logger.submit("0.5 bowl Paneer"); });
  if (remember) expect(logger.review?.items[0].calories).toBe(225);
  else expect(logger.review?.stagedSegments?.[0].needsConversion).toBeTruthy();
  const cup = await resolveStage1(["1 cup Paneer"], persisted);
  expect(cup.resolutions[0].status).toBe("needs-input");
});

test("ml cup and bowl sizes are independent and accumulate in one open logger", async () => {
  const food = await addSavedFood("Mango drink", { calories: 50 }, undefined, { qty: "100 ml", basis: { kind: "per_100ml" } });
  expect((await resolveStage1(["1 cup Mango drink"], [food])).resolutions[0]).toHaveProperty("needsConversion");
  await openFood([food]);
  await convert("1 cup Mango drink", "ml", 240, true);
  expect(logger.review?.items[0].calories).toBe(120);
  await convert("1 bowl Mango drink", "ml", 300, true);
  expect(logger.review?.items[0].calories).toBe(150);
  await act(async () => { await logger.submit("2 cups Mango drink"); });
  expect(logger.review?.items[0].calories).toBe(240);
  const persisted = await getSavedFoods();
  const result = await resolveStage1(["0.5 bowl Mango drink", "2 cups Mango drink", "1 piece Mango drink"], persisted);
  expect(result.resolutions.map((r) => r.item?.calories)).toEqual([75, 240, undefined]);
  expect(result.resolutions[2].status).toBe("needs-input");
});
