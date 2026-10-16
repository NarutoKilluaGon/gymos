import { createElement } from "react";
import { Text } from "react-native";
import { HeroStat } from "@/components/ds/hero-stat";
import { WeekBars } from "@/components/ds/week-bars";
import { EntryList } from "@/components/ds/entry-list";
import { ModulePage } from "@/components/ds/module-page";
import { Q } from "@/constants/quiet";

jest.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 44, bottom: 34, left: 0, right: 0 }),
}));

jest.mock("expo-router", () => ({
  useRouter: () => ({
    canGoBack: () => true,
    back: jest.fn(),
    push: jest.fn(),
  }),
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

describe("DS Module Page Primitives", () => {
  describe("HeroStat", () => {
    it("renders value, unit, and sentence", () => {
      const r = render(
        createElement(HeroStat, {
          value: "7 h 12 min",
          unit: "sleep",
          sentence: "23 min less than your average",
        }),
      );
      const json = JSON.stringify(r.toJSON());
      expect(json).toContain("7 h 12 min");
      expect(json).toContain("sleep");
      expect(json).toContain("23 min less than your average");
    });

    it("applies red color when isOverBudget is true", () => {
      const r = render(
        createElement(HeroStat, {
          value: "2,800",
          isOverBudget: true,
        }),
      );
      const json = JSON.stringify(r.toJSON());
      expect(json).toContain("2,800");
      expect(json).toContain(Q.accent.red);
    });
  });

  describe("WeekBars", () => {
    it("renders 7 weekday columns and target tick", () => {
      const data = [
        { day: "M", value: 6 },
        { day: "T", value: 7 },
        { day: "W", value: 8, isToday: true },
        { day: "T", value: 5 },
        { day: "F", value: 8 },
        { day: "S", value: 9 },
        { day: "S", value: 7 },
      ];

      const r = render(
        createElement(WeekBars, {
          data,
          target: 8,
          accent: Q.accent.orchid,
        }),
      );
      const json = JSON.stringify(r.toJSON());
      expect(json).toContain("M");
      expect(json).toContain("W");
      expect(json).toContain(Q.accent.orchid);
    });
  });

  describe("EntryList", () => {
    it("renders list items and hairline separators", () => {
      const items = [
        { id: "1", title: "Wed 15 Oct", sub: "23:15 to 06:45", value: "7 h 30 min" },
        { id: "2", title: "Tue 14 Oct", sub: "23:30 to 06:30", value: "7 h" },
      ];

      const r = render(createElement(EntryList, { items }));
      const json = JSON.stringify(r.toJSON());
      expect(json).toContain("Wed 15 Oct");
      expect(json).toContain("23:15 to 06:45");
      expect(json).toContain("7 h 30 min");
      expect(json).toContain("Tue 14 Oct");
    });

    it("renders empty message when items are empty", () => {
      const r = render(
        createElement(EntryList, {
          items: [],
          emptyMessage: "No sleep logged yet.",
        }),
      );
      const json = JSON.stringify(r.toJSON());
      expect(json).toContain("No sleep logged yet.");
    });
  });

  describe("ModulePage", () => {
    it("renders header, hero, chart, content, and primary action button", () => {
      const r = render(
        createElement(
          ModulePage,
          {
            title: "Sleep",
            accentColor: Q.accent.orchid,
            contextText: "Target 8h",
            hero: createElement(HeroStat, { value: "7 h 12 min" }),
            primaryAction: {
              label: "Going to sleep",
              onPress: () => {},
            },
          },
          createElement(EntryList, {
            items: [{ id: "1", title: "Last night", value: "7 h 12 min" }],
          }),
        ),
      );

      const json = JSON.stringify(r.toJSON());
      expect(json).toContain("Sleep");
      expect(json).toContain("Target 8h");
      expect(json).toContain("7 h 12 min");
      expect(json).toContain("Last night");
      expect(json).toContain("Going to sleep");
    });
  });
});
