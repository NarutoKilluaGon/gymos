import { createElement } from "react";
import { StyleSheet } from "react-native";
import { Polyline } from "react-native-svg";

import { DetailChartView } from "@/components/compass/detail-chart";
import { Q } from "@/constants/quiet";

/* eslint-disable @typescript-eslint/no-require-imports */
const TestRenderer = require("react-test-renderer");
const act: (callback: () => unknown) => Promise<void> = TestRenderer.act;

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Renderer = { root: any; toJSON: () => unknown; unmount: () => void };

const textOf = (renderer: Renderer): string => {
  const collect = (node: any): string => {
    if (node === null || node === undefined) return "";
    if (typeof node === "string" || typeof node === "number") {
      return String(node);
    }
    if (Array.isArray(node)) return node.map(collect).join("");
    if (Array.isArray(node.children)) return node.children.map(collect).join("");
    if (typeof node === "object" && node.props) return collect(node.props.children);
    return "";
  };

  return collect(renderer.toJSON());
};

async function renderChart(
  points: { date: string; value: number }[],
  targetValue?: number,
): Promise<Renderer> {
  let renderer: Renderer | undefined;

  await act(async () => {
    renderer = TestRenderer.create(
      createElement(DetailChartView, {
        title: "Waist over time",
        subtitle: "3 readings",
        moduleAccent: Q.accent.brass,
        unit: "in",
        points,
        targetValue,
        onBack: () => {},
      }),
    );
  });

  return renderer!;
}

describe("DetailChartView", () => {
  it("shows an empty state instead of axes when there is no data", async () => {
    const renderer = await renderChart([]);
    const shown = textOf(renderer);

    expect(shown).toContain("No data in this period yet.");
    expect(renderer.root.findAllByType(Polyline)).toHaveLength(0);

    await act(async () => renderer.unmount());
  });

  it("shows a single reading without a trend line", async () => {
    const renderer = await renderChart([{ date: "2026-10-15", value: 22 }]);
    const shown = textOf(renderer);

    expect(shown).toContain("22 in");
    expect(shown).toContain("One reading so far. Log more to see a trend.");
    expect(renderer.root.findAllByType(Polyline)).toHaveLength(0);

    await act(async () => renderer.unmount());
  });

  it("draws no line for two points", async () => {
    const renderer = await renderChart([
      { date: "2026-10-01", value: 23 },
      { date: "2026-10-15", value: 22 },
    ]);
    const shown = textOf(renderer);

    expect(shown).toContain("Two readings. A trend line needs at least three.");
    expect(renderer.root.findAllByType(Polyline)).toHaveLength(0);

    await act(async () => renderer.unmount());
  });

  it("draws one accent polyline and a target line from three points", async () => {
    const renderer = await renderChart(
      [
        { date: "2026-09-17", value: 24 },
        { date: "2026-10-01", value: 23 },
        { date: "2026-10-15", value: 22 },
      ],
      21,
    );
    const shown = textOf(renderer);

    const lines = renderer.root.findAllByType(Polyline);
    expect(lines).toHaveLength(1);
    expect(lines[0].props.stroke).toBe(Q.accent.brass);
    expect(lines[0].props.points.split(" ")).toHaveLength(3);

    expect(shown).toContain("Target 21 in");
    expect(shown).not.toContain("trend line needs");
    expect(shown).not.toContain("One reading so far");

    await act(async () => renderer.unmount());
  });

  it("keeps a 44 pt hit area around each point", async () => {
    const renderer = await renderChart([
      { date: "2026-10-01", value: 23 },
      { date: "2026-10-15", value: 22 },
    ]);

    const targets = renderer.root
      .findAll(
        (node: any) =>
          node.props?.accessibilityLabel === "2026-10-15: 22 in" &&
          node.props?.style !== undefined,
      )
      .map((node: any) => StyleSheet.flatten(node.props.style))
      .filter((style: any) => style && typeof style.width === "number");

    expect(targets.length).toBeGreaterThan(0);
    expect(targets[0].width).toBe(44);
    expect(targets[0].height).toBe(44);

    await act(async () => renderer.unmount());
  });
});
