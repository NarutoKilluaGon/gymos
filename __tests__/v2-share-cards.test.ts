import {
  buildShareCardSvg,
  buildSharePlainText,
} from "@/services/share/card-builders";

describe("share card builders", () => {
  it("hides raw body numbers when hideBodyNumbers is true", () => {
    const svg = buildShareCardSvg({
      type: "then-now",
      title: "Then and now",
      bodyValue: "Waist 24.2 to 22.0 in",
      bodyDirectionOnly: "Waist down",
      hideBodyNumbers: true,
      stats: [],
    });
    expect(svg).toContain("Waist down");
    expect(svg).not.toContain("24.2");

    const text = buildSharePlainText({
      type: "then-now",
      title: "Then and now",
      bodyValue: "Waist 24.2 to 22.0 in",
      bodyDirectionOnly: "Waist down",
      hideBodyNumbers: true,
      stats: [],
    });
    expect(text).toContain("Waist down");
    expect(text).not.toContain("24.2");
  });

  it("handles missing photo, long exercise names, units, and empty state", () => {
    const svg = buildShareCardSvg({
      type: "milestone",
      title: "New milestone",
      exerciseName: "Incline Alternating Single-Arm Dumbbell Chest Press with Pause",
      includePhoto: true,
      photoUri: null,
      weightUnit: "lb",
      lengthUnit: "in",
      stats: [],
    });
    expect(svg).toContain("GymOS");
    expect(svg).not.toContain("Photo attached");
    expect(svg).toContain("No data logged for this period yet.");
    expect(svg).toContain("…");
    expect(svg).not.toContain("linearGradient");
  });
});
