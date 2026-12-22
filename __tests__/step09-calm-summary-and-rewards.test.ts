import { createElement } from "react";
import TestRenderer, { act } from "react-test-renderer";
import { Text } from "react-native";

import { SummaryCard } from "@/components/nutrition/summary-card";
import { computeSummaryCardViewModel } from "@/components/nutrition/summary-card-view-model";
import { evaluateMilestones } from "@/services/rewards/milestones";

function textsOf(renderer: TestRenderer.ReactTestRenderer): string[] {
  return renderer.root.findAllByType(Text).map((node) => {
    const c = node.props.children;
    return Array.isArray(c) ? c.join("") : String(c ?? "");
  });
}

describe("Step 09: Calm summary & restrained rewards", () => {
  it("SummaryCard replaces red over-budget headline with calm 'Logged so far · above target'", () => {
    const vm = computeSummaryCardViewModel({
      eatenKcal: 2300,
      budgetKcal: 2000,
      burnedKcal: 300,
      macrosEaten: { protein: 140, carbs: 230, fat: 70 },
      macroTargets: { protein: 150, carbs: 200, fat: 67 },
    });

    let renderer!: TestRenderer.ReactTestRenderer;
    act(() => {
      renderer = TestRenderer.create(
        createElement(SummaryCard, {
          vm,
          onOpenMicros: jest.fn(),
          dayStatus: "partial",
        }),
      );
    });

    const details = renderer.root.findAll((n) => n.props.accessibilityState?.expanded === false && typeof n.props.onPress === "function")[0];
    act(() => details.props.onPress());
    const texts = textsOf(renderer);
    expect(texts.some((t) => t.includes("Logged so far"))).toBe(true);
    expect(texts.some((t) => t.includes("300 kcal above target"))).toBe(true);
    expect(texts.some((t) => t.includes("kcal over"))).toBe(false);
    act(() => renderer.unmount());
  });

  it("rewards planned weekly consistency (including deloads), valid PRs, returning, and complete diary", () => {
    const items = evaluateMilestones({
      plannedWorkoutsThisWeek: 3,
      completedWorkoutsThisWeek: 3,
      deloadActive: true,
      validPrCount: 1,
      daysSinceLastWorkout: 10,
      returnedToday: true,
      diaryConfirmedCompleteToday: true,
    });

    expect(items.map((m) => m.kind)).toEqual([
      "weekly_plan_met",
      "valid_pr",
      "returned_after_break",
      "complete_diary_day",
    ]);
    expect(items[0].title).toBe("Deload week completed");
  });

  it("respects muted flag and returns no milestones", () => {
    const items = evaluateMilestones({
      muted: true,
      plannedWorkoutsThisWeek: 3,
      completedWorkoutsThisWeek: 3,
      validPrCount: 2,
      diaryConfirmedCompleteToday: true,
    });

    expect(items).toEqual([]);
  });
});
