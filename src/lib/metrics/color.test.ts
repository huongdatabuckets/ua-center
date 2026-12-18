import { describe, expect, test } from "vitest";
import { DARK_PAINT, cellPaint, siblingMax } from "./color";

describe("cellPaint (reference/COSTCENTER-UI.md 'Tô màu ô')", () => {
  test("data bar fills value / max of the column among siblings", () => {
    expect(cellPaint(1079, 1144, { kind: "bar" })).toEqual({
      backgroundImage: "linear-gradient(to right, #dbedfa 94.32%, white 0%)",
    });
  });

  test("heatmap mixes hsl(H, 65%, 45%) at value / max percent", () => {
    expect(cellPaint(8.173, 9.951, { kind: "heat", hue: 190 })).toEqual({
      backgroundColor: "color-mix(in srgb, hsl(190, 65%, 45%) 82.13%, white)",
      color: "white",
    });
  });

  test("text stays dark below the white-text threshold", () => {
    expect(cellPaint(1, 2, { kind: "heat", hue: 165 })).toEqual({
      backgroundColor: "color-mix(in srgb, hsl(165, 65%, 45%) 50%, white)",
    });
  });

  test.each([
    [null, 10],
    [0, 10],
    [-3, 10],
    [5, 0],
    [5, null],
  ])("value %s with max %s is not painted", (value, max) => {
    expect(cellPaint(value, max, { kind: "bar" })).toBeNull();
  });

  test("columns without a paint kind are never painted", () => {
    expect(cellPaint(5, 10, { kind: "none" })).toBeNull();
  });
});

describe("siblingMax", () => {
  test("ignores nulls and returns null when nothing is positive", () => {
    expect(siblingMax([3, null, 9, 1])).toBe(9);
    expect(siblingMax([null, 0])).toBeNull();
    expect(siblingMax([])).toBeNull();
  });

  test("uses the dark theme's bar colour and background", () => {
    expect(cellPaint(5, 10, { kind: "bar" }, DARK_PAINT)).toEqual({
      backgroundImage: "linear-gradient(to right, #1f3a56 50%, var(--ag-background-color) 0%)",
    });
    expect(cellPaint(5, 10, { kind: "heat", hue: 165 }, DARK_PAINT)).toEqual({
      backgroundColor: "color-mix(in srgb, hsl(165, 65%, 45%) 50%, var(--ag-background-color))",
    });
  });
});
