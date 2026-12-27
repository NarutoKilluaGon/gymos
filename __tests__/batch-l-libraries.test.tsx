import React from "react";
import { LibraryList, type LibraryItem } from "@/components/ds/library-list";
import { FoodDetailView } from "@/components/ds/food-detail-view";
import { ExerciseDetailView } from "@/components/ds/exercise-detail-view";
import { Q } from "@/constants/quiet";
import {
  archiveSavedFood,
  unarchiveSavedFood,
  getSavedFoods,
  addSavedFood,
  type SavedFood,
} from "@/storage/repositories/saved-foods";
import {
  archiveCustomExercise,
  restoreCustomExercise,
  getCustomExercises,
  addCustomExercise,
} from "@/storage/repositories/forge-settings";
import { setStorage } from "@/storage/storage";

/* eslint-disable @typescript-eslint/no-require-imports */
const TestRenderer = require("react-test-renderer");

function render(element: React.ReactElement) {
  let renderer: any;
  TestRenderer.act(() => {
    renderer = TestRenderer.create(element);
  });
  return renderer;
}

describe("Batch L: Libraries (Food and Exercise)", () => {
  beforeEach(async () => {
    await setStorage("@gymos/saved-foods", []);
    await setStorage("@gymos/custom-exercises", []);
    await setStorage("@gymos/daily-activities", {});
  });

  describe("LibraryList Component", () => {
    const mockItems: LibraryItem[] = [
      {
        id: "1",
        name: "Chicken Breast",
        sub: "100 g",
        rightValue: "165 kcal · 31g P",
        category: "meat",
        uses: 15,
        lastUsedAt: "2026-10-15T12:00:00Z",
      },
      {
        id: "2",
        name: "Oatmeal",
        sub: "50 g",
        rightValue: "190 kcal · 7g P",
        category: "grains",
        uses: 30,
        lastUsedAt: "2026-10-16T08:00:00Z",
      },
      {
        id: "3",
        name: "Greek Yogurt",
        sub: "1 cup",
        rightValue: "130 kcal · 22g P",
        category: "dairy",
        uses: 5,
        lastUsedAt: "2026-10-14T08:00:00Z",
      },
      {
        id: "4",
        name: "Whey Isolate",
        sub: "1 scoop",
        rightValue: "120 kcal · 24g P",
        category: "supplements",
        uses: 20,
      },
      {
        id: "5",
        name: "Almonds",
        sub: "30 g",
        rightValue: "160 kcal · 6g P",
        category: "nuts",
        uses: 0,
      },
    ];

    const scopeTabs = [
      { id: "all", label: "All" },
      { id: "meat", label: "Meat" },
      { id: "grains", label: "Grains" },
    ];

    it("renders search field and empty state sections (Recent and Most used)", () => {
      const onSelect = jest.fn();
      const onScope = jest.fn();

      const r = render(
        <LibraryList
          accentColor={Q.accent.sage}
          items={mockItems}
          scopeTabs={scopeTabs}
          selectedScope="all"
          onSelectScope={onScope}
          searchPlaceholder="Search foods..."
          onSelectItem={onSelect}
        />,
      );

      const json = JSON.stringify(r.toJSON());
      expect(json).toContain("Search foods...");
      expect(json).toContain("Recent");
      expect(json).toContain("Most used");
      expect(json).toContain("All");
    });

    it("filters items by search query", () => {
      const onSelect = jest.fn();

      const r = render(
        <LibraryList
          accentColor={Q.accent.sage}
          items={mockItems}
          scopeTabs={scopeTabs}
          selectedScope="all"
          onSelectScope={jest.fn()}
          searchPlaceholder="Search foods..."
          onSelectItem={onSelect}
        />,
      );

      // Find search input and simulate typing
      const input = r.root.findByProps({ placeholder: "Search foods..." });
      TestRenderer.act(() => {
        input.props.onChangeText("chicken");
      });

      const json = JSON.stringify(r.toJSON());
      expect(json).toContain("Chicken Breast");
      expect(json).not.toContain("Oatmeal");
    });

    it("fires onSelectItem when row is tapped", () => {
      const onSelect = jest.fn();

      const r = render(
        <LibraryList
          accentColor={Q.accent.sage}
          items={mockItems}
          scopeTabs={scopeTabs}
          selectedScope="all"
          onSelectScope={jest.fn()}
          searchPlaceholder="Search foods..."
          onSelectItem={onSelect}
        />,
      );

      const chickenBtns = r.root.findAllByProps({
        accessibilityLabel: "Chicken Breast",
      });
      expect(chickenBtns.length).toBeGreaterThan(0);

      TestRenderer.act(() => {
        chickenBtns[0].props.onPress();
      });

      expect(onSelect).toHaveBeenCalledWith(
        expect.objectContaining({ name: "Chicken Breast" }),
      );
    });
  });

  describe("FoodDetailView Component", () => {
    const mockFood: SavedFood = {
      id: "food-1",
      name: "Paneer Bhurji",
      calories: 320,
      protein: 20,
      carbs: 6,
      fat: 24,
      qty: "1 bowl",
      uses: 8,
      lastUsedAt: "2026-10-14T20:00:00Z",
      createdAt: "2026-10-01T10:00:00Z",
    };

    it("renders food details, macros, usage, and handles actions", () => {
      const onBack = jest.fn();
      const onLog = jest.fn();
      const onArchive = jest.fn();

      const r = render(
        <FoodDetailView
          food={mockFood}
          onBack={onBack}
          onLog={onLog}
          onArchive={onArchive}
        />,
      );

      const json = JSON.stringify(r.toJSON());
      expect(json).toContain("Paneer Bhurji");
      expect(json).toContain("320");
      expect(json).toContain("Per 1 bowl");
      expect(json).toContain("Protein");
      expect(json).toContain("Carbs");
      expect(json).toContain("Fat");
      expect(json).toContain("Usage");

      // Press Log
      const logBtn = r.root.findByProps({
        accessibilityLabel: `Log ${mockFood.name}`,
      });
      TestRenderer.act(() => {
        logBtn.props.onPress();
      });
      expect(onLog).toHaveBeenCalledWith(mockFood);

      // Press Archive
      const archiveBtn = r.root.findByProps({
        accessibilityLabel: "Archive food",
      });
      TestRenderer.act(() => {
        archiveBtn.props.onPress();
      });
      expect(onArchive).toHaveBeenCalledWith(mockFood);

      // Press Back
      const backBtn = r.root.findByProps({
        accessibilityLabel: "Back",
      });
      TestRenderer.act(() => {
        backBtn.props.onPress();
      });
      expect(onBack).toHaveBeenCalled();
    });
  });

  describe("ExerciseDetailView Component", () => {
    const mockExercise = {
      id: "bench-press",
      name: "Bench Press",
      muscleGroup: "Chest" as const,
      equipment: "barbell" as const,
      type: "compound" as const,
      difficulty: "intermediate" as const,
      primaryMuscles: ["Pectoralis Major", "Triceps"],
      instructions: "Lie flat and press up with control.",
    };

    it("renders exercise specs and technique notes", async () => {
      const onBack = jest.fn();

      let r: any;
      await TestRenderer.act(async () => {
        r = TestRenderer.create(
          <ExerciseDetailView exercise={mockExercise} onBack={onBack} />,
        );
      });

      const json = JSON.stringify(r.toJSON());
      expect(json).toContain("Bench Press");
      expect(json).toContain("Chest");
      expect(json).toContain("Barbell");
      expect(json).toContain("Technique & notes");
      expect(json).toContain("Lie flat and press up with control.");
    });
  });

  describe("SavedFood archive/unarchive repository methods", () => {
    it("archives and unarchives a saved food item", async () => {
      const saved = await addSavedFood("Almonds", {
        calories: 160,
        protein: 6,
        carbs: 6,
        fat: 14,
      });

      expect(saved.archived).toBeFalsy();

      await archiveSavedFood(saved.id);
      let foods = await getSavedFoods();
      expect(foods[0].archived).toBe(true);

      await unarchiveSavedFood(saved.id);
      foods = await getSavedFoods();
      expect(foods[0].archived).toBe(false);
    });
  });

  describe("CustomExercise archive/restore repository methods", () => {
    it("archives and restores a custom exercise", async () => {
      const created = await addCustomExercise("Cable Flyes", "Chest", false);
      expect(created).not.toBeNull();
      expect(created!.archived).toBeFalsy();

      await archiveCustomExercise(created!.id);
      let custom = await getCustomExercises();
      expect(custom[0].archived).toBe(true);

      await restoreCustomExercise(created!.id);
      custom = await getCustomExercises();
      expect(custom[0].archived).toBe(false);
    });
  });
});
