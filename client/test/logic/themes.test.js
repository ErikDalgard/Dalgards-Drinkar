import test from "node:test";
import assert from "node:assert/strict";
import {
  buildThemeColorMap,
  themeHue,
  themeOverrideColor,
  themePickerColor,
} from "../../public/js/themes.js";

test("theme colors default to generated hues and accept explicit overrides", () => {
  buildThemeColorMap(["Friday", "Summer"]);
  const defaultHue = themeHue("Friday");
  const defaultSummerHue = themeHue("Summer");
  assert.equal(themeOverrideColor("Friday"), null);

  buildThemeColorMap([
    { name: "Friday", color: "#7ABF43" },
    { name: "Summer", color: null },
  ]);
  assert.equal(themeOverrideColor("Friday"), "#7abf43");
  assert.equal(themePickerColor("Friday"), "#7abf43");
  assert.equal(themeOverrideColor("Summer"), null);
  assert.equal(themeHue("Summer"), defaultSummerHue);
  assert.notEqual(themeHue("Friday"), defaultHue);
});

test("theme picker uses the generated theme hue when no override is set", () => {
  buildThemeColorMap(["Friday"]);
  assert.match(themePickerColor("Friday"), /^#[0-9a-f]{6}$/);
});

test("theme names that match object properties still use generated hues", () => {
  buildThemeColorMap(["constructor", "toString"]);
  assert.equal(themeOverrideColor("constructor"), null);
  assert.equal(Number.isFinite(themeHue("constructor")), true);
});
