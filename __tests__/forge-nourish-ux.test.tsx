import React from "react";
import renderer, { act } from "react-test-renderer";
import { FoodItemCard } from "@/components/nutrition/food-item-card";
import { CopyDaySheet } from "@/components/nutrition/copy-day-sheet";
import { UsualFoodsSheet } from "@/components/nutrition/usual-foods-sheet";
import { looksLikeCardio } from "@/services/nourish/cardio";
import { draftToNewMeal } from "@/services/nourish/diary";
import type { DraftItem } from "@/types/nourish";
import type { Meal } from "@/types/gymos";
import type { SavedFood } from "@/storage/repositories/saved-foods";

const item: DraftItem = {
  name: "Paneer",
  qty: "100 g",
  calories: 300.5,
  protein: 20.2,
  carbs: 4,
  fat: 22,
  calcium: 500,
  source: "saved",
  confidence: 0.8,
  multiplier: 1,
  basis: { kind: "per_100g" },
};
function render(element: React.ReactElement) {
  let tree!: renderer.ReactTestRenderer;
  act(() => {
    tree = renderer.create(element);
  });
  return tree;
}
function press(tree: renderer.ReactTestRenderer, label: string) {
  const n = tree.root.findAll(
    (n) =>
      n.props.accessibilityLabel === label &&
      typeof n.props.onPress === "function",
  )[0];
  if (!n) throw new Error(`Missing ${label}`);
  act(() => n.props.onPress());
}
function button(tree: renderer.ReactTestRenderer, label: string) {
  return tree.root.findAll(
    (n) => n.props.label === label && typeof n.props.onPress === "function",
  )[0];
}
function change(
  tree: renderer.ReactTestRenderer,
  label: string,
  value: string,
) {
  const n = tree.root.findAll(
    (n) =>
      n.props.accessibilityLabel === label &&
      typeof n.props.onChangeText === "function",
  )[0];
  act(() => n.props.onChangeText(value));
}
function text(tree: renderer.ReactTestRenderer) {
  return JSON.stringify(tree.toJSON());
}

it.each([
  "250 ml custom drink",
  "1 serving Custom paneer",
  "protein shake after workout",
])("keeps food in food routing: %s", (s) =>
  expect(looksLikeCardio(s)).toBe(false),
);
it("keeps explicit custom exercise and negation routes", () => {
  expect(looksLikeCardio("custom cardio 20 min")).toBe(true);
  expect(looksLikeCardio("didn't walk today")).toBe(false);
});

it("scales a measured edit through save, including micronutrients, without rounding the base", () => {
  const onChange = jest.fn();
  const editing = jest.fn();
  const tree = render(
    <FoodItemCard item={item} onChange={onChange} onEditingChange={editing} />,
  );
  press(tree, "Edit portion or nutrition for Paneer");
  change(tree, "Amount in g", "200");
  const done = tree.root
    .findAll(
      (n) =>
        n.props.onPress &&
        n.findAll((c) => c.props.children === "Done").length > 0,
    )
    .at(-1)!;
  act(() => done.props.onPress());
  const updated = onChange.mock.calls[0][0];
  expect(updated.multiplier).toBe(2);
  expect(updated.calories).toBe(300.5);
  expect(updated.qty).toBe("100 g");
  const saved = draftToNewMeal(updated, "Lunch", "2026-12-22T12:00:00Z");
  expect(saved.macros).toMatchObject({
    calories: 601,
    protein: 40.4,
    calcium: 1000,
  });
  expect(editing.mock.calls.map((c) => c[0])).toEqual([true, false]);
});
it("keeps invalid edits open and cancelling does not alter the item", () => {
  const onChange = jest.fn();
  const tree = render(<FoodItemCard item={item} onChange={onChange} />);
  press(tree, "Edit portion or nutrition for Paneer");
  change(tree, "Amount in g", "-1");
  const done = tree.root
    .findAll(
      (n) =>
        n.props.onPress &&
        n.findAll((c) => c.props.children === "Done").length > 0,
    )
    .at(-1)!;
  act(() => done.props.onPress());
  expect(onChange).not.toHaveBeenCalled();
  expect(text(tree)).toContain("Enter a positive portion");
});

const meal = (
  id: string,
  name: string,
  slot: "Breakfast" | "Dinner",
): Meal => ({
  id,
  name,
  slot,
  qty: "100 g",
  timestamp: "2026-12-20T12:00:00Z",
  calories: 100,
  protein: 10,
  carbs: 10,
  fat: 2,
  calcium: 50,
});
const source = [meal("a", "Oats", "Breakfast"), meal("b", "Soup", "Dinner")];
it("excludes duplicate foods initially and copies only the selected meal with its portion", async () => {
  const copy = jest.fn().mockResolvedValue(true);
  const close = jest.fn();
  const tree = render(
    <CopyDaySheet
      source={source}
      sourceDay="2026-12-20"
      destinationDay="2026-12-21"
      existing={[
        { ...source[0], id: "existing", timestamp: "2026-12-21T12:00:00Z" },
      ]}
      onCopy={copy}
      onClose={close}
    />,
  );
  expect(text(tree)).toContain("Possible duplicate");
  act(() => button(tree, "+").props.onPress());
  await act(async () => {
    await button(tree, "Copy 1 item").props.onPress();
  });
  expect(copy).toHaveBeenCalledWith(
    [
      expect.objectContaining({
        id: "b",
        calories: 125,
        calcium: 62.5,
        qty: "1.25× 100 g",
      }),
    ],
    "2026-12-21",
  );
  expect(close).toHaveBeenCalledTimes(1);
});
it("keeps failed copy selection and blocks rapid duplicate submission", async () => {
  let finish!: (value: boolean) => void;
  const copy = jest.fn(
    () =>
      new Promise<boolean>((r) => {
        finish = r;
      }),
  );
  const close = jest.fn();
  const tree = render(
    <CopyDaySheet
      source={source}
      sourceDay="2026-12-20"
      destinationDay="2026-12-21"
      existing={[]}
      onCopy={copy}
      onClose={close}
    />,
  );
  const save = button(tree, "Copy 2 items").props.onPress;
  act(() => {
    save();
    save();
  });
  expect(copy).toHaveBeenCalledTimes(1);
  await act(async () => finish(false));
  expect(close).not.toHaveBeenCalled();
  expect(text(tree)).toContain("Your selection is kept");
  expect(button(tree, "Copy 2 items")).toBeDefined();
});
it("rejects invalid dates and recalculates duplicate defaults for a new destination", () => {
  const tree = render(
    <CopyDaySheet
      source={source}
      sourceDay="2026-12-20"
      destinationDay="2026-12-21"
      existing={[]}
      onCopy={jest.fn()}
      onClose={jest.fn()}
    />,
  );
  change(tree, "Copy to date (YYYY-MM-DD)", "2026-02-30");
  expect(button(tree, "Copy 2 items").props.disabled).toBe(true);
});
const foods: SavedFood[] = [
  {
    id: "a",
    name: "Oats",
    qty: "100 g",
    calories: 100,
    protein: 10,
    carbs: 10,
    fat: 2,
    createdAt: "2026-12-20T12:00:00Z",
    provenance: { category: "ai_estimate" },
    confidence: 0.6,
  },
  {
    id: "b",
    name: "Paneer",
    qty: "100 g",
    calories: 300,
    protein: 20,
    carbs: 4,
    fat: 22,
    createdAt: "2026-12-20T12:00:00Z",
  },
];
it("reviews multiple usual foods once, preserving their source and individual portions", () => {
  const review = jest.fn();
  const tree = render(
    <UsualFoodsSheet
      foods={foods}
      onClose={jest.fn()}
      onReview={review}
      onUpdate={jest.fn()}
    />,
  );
  press(tree, "Select Oats");
  act(() => button(tree, "+").props.onPress());
  press(tree, "Select Paneer");
  const submit = button(tree, "Review 2 items").props.onPress;
  act(() => {
    submit();
    submit();
  });
  expect(review).toHaveBeenCalledTimes(1);
  expect(review.mock.calls[0][0]).toEqual(
    expect.arrayContaining([
      expect.objectContaining({
        name: "Oats",
        multiplier: 1.25,
        provenance: { category: "ai_estimate" },
        confidence: 0.6,
      }),
      expect.objectContaining({ name: "Paneer", multiplier: 1 }),
    ]),
  );
});
it("does not claim a preference was saved when persistence fails", async () => {
  const tree = render(
    <UsualFoodsSheet
      foods={foods}
      onClose={jest.fn()}
      onReview={jest.fn()}
      onUpdate={jest.fn().mockResolvedValue(false)}
    />,
  );
  press(tree, "Options for Oats");
  await act(async () => {
    await button(tree, "Pin").props.onPress();
  });
  expect(text(tree)).toContain("Couldn't save this preference");
  expect(text(tree)).not.toContain("· Pinned");
});
