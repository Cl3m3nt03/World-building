import { expect, test } from "vitest";
import { contrast, foregroundOn, VELLUM_GROUNDS } from "@/features/world-theme/accent";
import {
  customColorIn,
  customVariants,
  isCustomColor,
  typeColor,
  typeColorForeground,
} from "./colors";

test("a palette color is its theme token, anything unknown is slate", () => {
  expect(typeColor("teal")).toBe("var(--bz-type-teal)");
  expect(typeColor("crimson")).toBe("var(--bz-type-slate)");
  expect(typeColor("#12345")).toBe("var(--bz-type-slate)");
  expect(isCustomColor("teal")).toBe(false);
  expect(isCustomColor("#A1b2C3")).toBe(true);
});

test("a free colour picks its light or dark variant from the scheme in force", () => {
  const { light, dark } = customVariants("#3366cc");
  expect(typeColor("#3366CC")).toBe(
    `color-mix(in srgb, ${dark} calc(var(--bz-scheme-dark, 0) * 100%), ${light})`,
  );
  expect(customColorIn("#3366cc", "light")).toBe(light);
  expect(customColorIn("#3366cc", "dark")).toBe(dark);
  expect(customColorIn("blue", "dark")).toBeNull();
});

test.each(["#ffffff", "#000000", "#ffff00", "#3366cc", "#ff0044", "#20c997", "#808080"])(
  "%s reads at 4.5:1 on every ground of both modes, and so does its text",
  (hex) => {
    for (const mode of ["light", "dark"] as const) {
      const variant = customVariants(hex)[mode];
      for (const ground of VELLUM_GROUNDS[mode]) {
        expect(contrast(variant, ground)).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrast(foregroundOn(variant), variant)).toBeGreaterThanOrEqual(4.5);
    }
  },
);

test("a colour already readable is kept as it is", () => {
  // Dark enough on vellum, light enough on ink: no change in either mode.
  expect(customVariants("#2a58a6").light).toBe("#2a58a6");
  expect(customVariants("#86a9ec").dark).toBe("#86a9ec");
});

test("text on a free colour is dark or light, whichever reads, per mode", () => {
  const { light, dark } = customVariants("#3366cc");
  expect(typeColorForeground("#3366cc")).toBe(
    `color-mix(in srgb, ${foregroundOn(dark)} calc(var(--bz-scheme-dark, 0) * 100%), ${foregroundOn(light)})`,
  );
  expect(typeColorForeground("blue")).toBeUndefined();
});
