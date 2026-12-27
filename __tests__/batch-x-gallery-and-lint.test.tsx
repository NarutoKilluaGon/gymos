import React, { createElement } from "react";
import DevGalleryScreen from "../src/app/dev/gallery";

/* eslint-disable @typescript-eslint/no-require-imports */
const { execSync } = require("child_process");
const path = require("path");
const TestRenderer = require("react-test-renderer");

declare const __dirname: string;

function render(element: React.ReactElement) {
  let renderer: any;
  TestRenderer.act(() => {
    renderer = TestRenderer.create(element);
  });
  return renderer;
}

// Mock router
jest.mock("expo-router", () => ({
  useRouter: () => ({
    push: jest.fn(),
    back: jest.fn(),
    replace: jest.fn(),
  }),
}));

describe("Batch X: Dev Gallery and Lint Gate", () => {
  it("renders DevGalleryScreen with DS primitives without crashing", () => {
    const r = render(createElement(DevGalleryScreen));
    const json = JSON.stringify(r.toJSON());
    expect(json).toContain("Component Gallery");
    expect(json).toContain("1. Typography &amp; Labels".replace("&amp;", "&"));
    expect(json).toContain("2. Button Variants");
    expect(json).toContain("Primary");
    expect(json).toContain("Secondary");
    expect(json).toContain("3. Form Controls & Inputs");
    expect(json).toContain("4. Segmented Control & Chips");
    expect(json).toContain("5. Flat Cards & Progress Line");
    expect(json).toContain("6. Module Hero Stat & Week Bars");
    expect(json).toContain("7. Entry List & Rows");
    expect(json).toContain("8. Navigation Links & Empty State");
    expect(json).toContain("9. Skeleton States");
  });

  it("passes lint-quiet.js gate cleanly", () => {
    const scriptPath = path.resolve(__dirname, "../scripts/lint-quiet.js");
    const output = execSync(`node "${scriptPath}"`, { encoding: "utf8" });
    expect(output).toContain("Quiet Design System lint passed: 0 violations found");
  });
});
