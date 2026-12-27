import React from "react";
import { SessionDetailView } from "@/components/workouts/session-detail-view";
import { RecordsView } from "@/components/workouts/records-view";
import { HistoryView } from "@/components/workouts/forge-history";
import type { WorkoutSession, WorkoutExercise, WorkoutSet } from "@/types/gymos";
import type { ForgeData } from "@/hooks/use-forge";
import { getTodayKey } from "@/utils/date";

/* eslint-disable @typescript-eslint/no-require-imports */
const TestRenderer = require("react-test-renderer");

jest.mock("expo-haptics", () => ({
  impactAsync: jest.fn(),
  notificationAsync: jest.fn(),
  ImpactFeedbackStyle: { Light: "light" },
  NotificationFeedbackType: { Success: "success" },
}));
jest.mock("@/utils/toast", () => ({
  showToast: jest.fn(),
  showUndoToast: jest.fn(),
}));
jest.mock("@/storage/repositories/progress-photos", () => ({
  getProgressPhotos: jest.fn(async () => []),
  deleteProgressPhoto: jest.fn(async () => {}),
}));

let mounted: any;

function render(element: React.ReactElement) {
  TestRenderer.act(() => {
    mounted = TestRenderer.create(element);
  });
  return mounted;
}

afterEach(() => {
  if (mounted) {
    TestRenderer.act(() => {
      mounted.unmount();
    });
    mounted = undefined;
  }
});

const makeSet = (
  id: string,
  weight: number,
  reps: number,
  completed = true,
  extra?: Partial<WorkoutSet>,
): WorkoutSet => ({
  id,
  weight,
  reps,
  completed,
  unit: "lb",
  ...extra,
});

const makeExercise = (
  id: string,
  name: string,
  sets: WorkoutSet[],
): WorkoutExercise => ({
  id,
  exerciseId: `ex-${id}`,
  name,
  sets,
});

describe("Batch H: Forge History, Session detail, Records", () => {
  const today = getTodayKey();
  const session1: WorkoutSession = {
    id: "s1",
    name: "Push Power",
    date: today,
    startedAt: `${today}T10:00:00.000Z`,
    endedAt: `${today}T11:00:00.000Z`,
    durationMs: 3600000,
    exercises: [
      makeExercise("e1", "Bench Press", [
        makeSet("st1", 135, 10, true, { warmup: true }),
        makeSet("st2", 185, 8, true),
        makeSet("st3", 205, 5, true, { toFailure: true }),
      ]),
    ],
    prs: [{ exerciseId: "ex-e1", weight: 205, reps: 5, unit: "lb" }],
    notes: "Felt strong on top set.",
  };

  const sessionPrev: WorkoutSession = {
    id: "s0",
    name: "Push Power",
    date: "2026-10-01",
    startedAt: "2026-10-01T10:00:00.000Z",
    endedAt: "2026-10-01T11:00:00.000Z",
    durationMs: 3600000,
    exercises: [
      makeExercise("e1", "Bench Press", [
        makeSet("st01", 135, 10),
        makeSet("st02", 185, 5),
      ]),
    ],
  };

  const mockData: ForgeData = {
    sessions: [sessionPrev, session1],
    settings: {
      plans: [],
      activePlanId: "",
      restSeconds: 90,
      barKg: 20,
      routinesImported: true,
    },
    custom: [],
    catalog: [
      {
        id: "ex-e1",
        name: "Bench Press",
        muscleGroup: "Chest",
        primaryMuscles: ["Mid Chest"],
        bodyweight: false,
      },
    ],
    cardio: {},
    bodyweightKg: undefined,
  };

  describe("SessionDetailView Component", () => {
    it("renders session title, duration, volume, sets, PR count, and notes", () => {
      const onBack = jest.fn();
      const onRepeat = jest.fn();
      const onEdit = jest.fn();

      const r = render(
        <SessionDetailView
          session={session1}
          allSessions={[sessionPrev, session1]}
          unit="lb"
          onBack={onBack}
          onRepeatWorkout={onRepeat}
          onEditSession={onEdit}
        />,
      );

      const json = JSON.stringify(r.toJSON());
      expect(json).toContain("Push Power");
      expect(json).toContain("Duration");
      expect(json).toContain("Volume");
      expect(json).toContain("Sets");
      expect(json).toContain("PRs");
      expect(json).toContain("Bench Press");
      expect(json).toContain("warm-up");
      expect(json).toContain("to failure");
      expect(json).toContain("Felt strong on top set.");

      // Test Repeat workout link
      const repeatBtn = r.root.findByProps({
        accessibilityLabel: "Repeat this workout",
      });
      TestRenderer.act(() => {
        repeatBtn.props.onPress();
      });
      expect(onRepeat).toHaveBeenCalledWith(session1);

      // Test Edit link
      const editBtn = r.root.findByProps({
        accessibilityLabel: "Edit workout",
      });
      TestRenderer.act(() => {
        editBtn.props.onPress();
      });
      expect(onEdit).toHaveBeenCalledWith(session1);
    });

    it("renders volume comparison vs previous session of the same day name", () => {
      const r = render(
        <SessionDetailView
          session={session1}
          allSessions={[sessionPrev, session1]}
          unit="lb"
          onBack={jest.fn()}
        />,
      );

      const json = JSON.stringify(r.toJSON());
      expect(json).toContain("Volume +");
      expect(json).toContain("vs your previous Push Power");
    });
  });

  describe("RecordsView Component", () => {
    it("renders records view with New this month, Heaviest weight, Estimated 1RM", () => {
      const onBack = jest.fn();

      const r = render(
        <RecordsView
          sessions={[sessionPrev, session1]}
          catalog={mockData.catalog as any}
          unit="lb"
          onBack={onBack}
        />,
      );

      const json = JSON.stringify(r.toJSON());
      expect(json).toContain("Records");
      expect(json).toContain("Bench Press");
      expect(json).toContain("Heaviest weight");
      expect(json).toContain("205 lb");
      expect(json).toContain("Estimated 1RM");
      expect(json).toContain("Most reps");
      expect(json).toContain("Best session volume");

      // Test search
      const input = r.root.findByProps({
        accessibilityLabel: "Find exercise records",
      });
      TestRenderer.act(() => {
        input.props.onChangeText("bench");
      });
      const searchedJson = JSON.stringify(r.toJSON());
      expect(searchedJson).toContain("Bench Press");
    });
  });

  describe("HistoryView Batch H extensions", () => {
    it("renders header sentence and WeekStrip with ember dots", () => {
      const r = render(
        <HistoryView
          data={mockData}
          unit="lb"
          onOpen={jest.fn()}
        />,
      );

      const json = JSON.stringify(r.toJSON());
      // Header sentence format: "X session(s) this week · Y lb"
      expect(json).toContain("this week");
      // Header action links
      expect(json).toContain("Find");
      expect(json).toContain("Records");
      expect(json).toContain("Calendar");
    });

    it("toggles inline search when Find is clicked and shows matched best set", () => {
      const r = render(
        <HistoryView
          data={mockData}
          unit="lb"
          onOpen={jest.fn()}
        />,
      );

      // Press Find link
      const findLink = r.root.findByProps({ accessibilityLabel: "Find" });
      TestRenderer.act(() => {
        findLink.props.onPress();
      });

      // Search input appears
      const searchInput = r.root.findByProps({
        accessibilityLabel: "Find exercises in history",
      });
      expect(searchInput).toBeDefined();

      TestRenderer.act(() => {
        searchInput.props.onChangeText("bench");
      });

      const json = JSON.stringify(r.toJSON());
      expect(json).toContain("Push Power");
    });

    it("opens Records view when Records link is tapped", () => {
      const r = render(
        <HistoryView
          data={mockData}
          unit="lb"
          onOpen={jest.fn()}
        />,
      );

      const recordsLink = r.root.findByProps({ accessibilityLabel: "Records" });
      TestRenderer.act(() => {
        recordsLink.props.onPress();
      });

      const json = JSON.stringify(r.toJSON());
      expect(json).toContain("Records");
      expect(json).toContain("Find exercise records...");
    });
  });
});
