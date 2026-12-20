import { createElement } from "react";
import TestRenderer, { act } from "react-test-renderer";

import { useFoodLogger } from "@/hooks/use-food-logger";
import * as aiProvider from "@/services/meal-description-ai-provider";
import * as resolveLog from "@/services/nourish/resolve-log";
import type { DraftItem } from "@/types/nourish";

jest.mock("@/utils/toast", () => ({
  showToast: jest.fn(),
  showUndoToast: jest.fn(),
}));

const sampleItem = (name: string, cal = 100): DraftItem => ({
  name,
  qty: "1 serving",
  calories: cal,
  protein: 5,
  carbs: 15,
  fat: 2,
  confidence: 0.7,
  multiplier: 1,
  source: "ai",
});

function deferred<T>() {
  let resolve!: (val: T) => void;
  const promise = new Promise<T>((r) => {
    resolve = r;
  });
  return { promise, resolve };
}

function mountLogger(save: jest.Mock) {
  let latest!: ReturnType<typeof useFoodLogger>;
  function Harness() {
    latest = useFoodLogger({
      dayKey: "2026-10-20",
      saved: [],
      filled: new Set(),
      save,
    });
    return null;
  }
  let renderer!: TestRenderer.ReactTestRenderer;
  act(() => {
    renderer = TestRenderer.create(createElement(Harness));
  });
  return {
    get current() {
      return latest;
    },
    unmount() {
      act(() => renderer.unmount());
    },
  };
}

describe("Step 04: Nourish reliable estimation & cancellation", () => {
  beforeEach(() => {
    jest.restoreAllMocks();
  });

  it("handles known + unknown meal with NO provider without spinning indefinitely", async () => {
    jest.spyOn(aiProvider, "getDescriptionAiProvider").mockReturnValue(null);
    jest.spyOn(resolveLog, "resolveStage1").mockResolvedValue({
      resolutions: [
        { segment: "2 eggs", status: "matched", item: sampleItem("Eggs", 140) },
        { segment: "mystery dish", status: "needs-input" },
      ],
      unknownSegments: [{ segment: "mystery dish", index: 1 }],
    });

    const hook = mountLogger(jest.fn().mockResolvedValue(true));

    await act(async () => {
      await hook.current.submit("2 eggs, mystery dish");
    });

    expect(hook.current.review?.estimating).toBe(false);
    expect(hook.current.review?.stagedSegments?.[0].status).toBe("matched");
    expect(hook.current.review?.stagedSegments?.[1].status).toBe("failed");
    expect(hook.current.review?.items).toHaveLength(1);
    hook.unmount();
  });

  it("treats cached AI estimates as resolved rows (estimated), not estimating", async () => {
    jest.spyOn(aiProvider, "getDescriptionAiProvider").mockReturnValue(null);
    jest.spyOn(resolveLog, "resolveStage1").mockResolvedValue({
      resolutions: [
        {
          segment: "cached curry",
          status: "estimated",
          item: sampleItem("Cached Curry", 320),
        },
      ],
      unknownSegments: [],
    });

    const hook = mountLogger(jest.fn().mockResolvedValue(true));

    await act(async () => {
      await hook.current.submit("cached curry");
    });

    expect(hook.current.review?.estimating).toBe(false);
    expect(hook.current.review?.stagedSegments?.[0].status).toBe("estimated");
    expect(hook.current.review?.items[0].name).toBe("Cached Curry");
    hook.unmount();
  });

  it("drops late results when meal A is cancelled and meal B is started", async () => {
    const fakeProvider = { estimate: jest.fn() } as unknown as aiProvider.DescriptionAiProvider;
    jest.spyOn(aiProvider, "getDescriptionAiProvider").mockReturnValue(fakeProvider);

    const lateA = deferred<DraftItem | null>();
    const fastB = deferred<DraftItem | null>();

    jest
      .spyOn(resolveLog, "resolveStage1")
      .mockResolvedValueOnce({
        resolutions: [{ segment: "meal A", status: "needs-input" }],
        unknownSegments: [{ segment: "meal A", index: 0 }],
      })
      .mockResolvedValueOnce({
        resolutions: [{ segment: "meal B", status: "needs-input" }],
        unknownSegments: [{ segment: "meal B", index: 0 }],
      });

    jest
      .spyOn(resolveLog, "resolveSingleSegment")
      .mockImplementationOnce(() => lateA.promise)
      .mockImplementationOnce(() => fastB.promise);

    const hook = mountLogger(jest.fn().mockResolvedValue(true));

    await act(async () => {
      await hook.current.submit("meal A");
    });
    await act(async () => {
      hook.current.setReview(null);
    });
    await act(async () => {
      await hook.current.submit("meal B");
    });
    await act(async () => {
      fastB.resolve(sampleItem("Meal B Food", 400));
      await Promise.resolve();
    });
    await act(async () => {
      lateA.resolve(sampleItem("STALE MEAL A", 999));
      await Promise.resolve();
    });

    expect(hook.current.review?.stagedSegments?.[0].segment).toBe("meal B");
    expect(hook.current.review?.items).toHaveLength(1);
    expect(hook.current.review?.items[0].name).toBe("Meal B Food");
    hook.unmount();
  });

  it("retrySegment reads target from ref and starts reliably", async () => {
    const fakeProvider = { estimate: jest.fn() } as unknown as aiProvider.DescriptionAiProvider;
    jest.spyOn(aiProvider, "getDescriptionAiProvider").mockReturnValue(fakeProvider);
    jest.spyOn(resolveLog, "resolveStage1").mockResolvedValue({
      resolutions: [{ segment: "dal fry", status: "needs-input" }],
      unknownSegments: [{ segment: "dal fry", index: 0 }],
    });
    jest
      .spyOn(resolveLog, "resolveSingleSegment")
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(sampleItem("Dal Fry", 220));

    const hook = mountLogger(jest.fn().mockResolvedValue(true));

    await act(async () => {
      await hook.current.submit("dal fry");
      await Promise.resolve();
    });

    const segId = hook.current.review!.stagedSegments![0].id;
    expect(hook.current.review?.stagedSegments?.[0].status).toBe("failed");

    await act(async () => {
      await hook.current.retrySegment(segId);
    });

    expect(hook.current.review?.stagedSegments?.[0].status).toBe("estimated");
    expect(hook.current.review?.items[0].name).toBe("Dal Fry");
    hook.unmount();
  });

  it("guards double-tap confirm and preserves draft when save fails", async () => {
    jest.spyOn(aiProvider, "getDescriptionAiProvider").mockReturnValue(null);
    jest.spyOn(resolveLog, "resolveStage1").mockResolvedValue({
      resolutions: [{ segment: "oats", status: "matched", item: sampleItem("Oats", 200) }],
      unknownSegments: [],
    });

    const saveDeferred = deferred<boolean>();
    const save = jest.fn().mockReturnValue(saveDeferred.promise);

    const hook = mountLogger(save);

    await act(async () => {
      await hook.current.submit("oats");
    });

    await act(async () => {
      const p1 = hook.current.confirm();
      const p2 = hook.current.confirm();
      saveDeferred.resolve(false);
      await Promise.all([p1, p2]);
    });

    expect(save).toHaveBeenCalledTimes(1);
    expect(hook.current.busy).toBe(false);
    expect(hook.current.review?.dayKey).toBe("2026-10-20");
    expect(hook.current.review?.items[0].name).toBe("Oats");
    hook.unmount();
  });
});
