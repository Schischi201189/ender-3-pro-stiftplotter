import test from "node:test";
import assert from "node:assert/strict";
import {
  autoContrast,
  buildPassMasks,
  fitPaths,
  formatNumber,
  generateGcode,
  requiredPasses,
  sobelEnhance,
  thresholdImage,
  toGrayscale,
  traceContours,
  validateSettings,
} from "../plotter.js";

test("toGrayscale handles black, white and transparency", () => {
  const gray = toGrayscale({
    data: new Uint8ClampedArray([
      0, 0, 0, 255,
      255, 255, 255, 255,
      0, 0, 0, 0,
    ]),
    width: 3,
    height: 1,
  });
  assert.deepEqual([...gray], [0, 255, 255]);
});

test("autoContrast normalizes the value range", () => {
  assert.deepEqual([...autoContrast(new Uint8Array([10, 20, 30]))], [0, 128, 255]);
});

test("sobelEnhance leaves the image unchanged at zero", () => {
  const gray = new Uint8Array([0, 255, 0]);
  assert.deepEqual([...sobelEnhance(gray, 3, 1, 0)], [0, 255, 0]);
});

test("thresholdImage creates the expected mask", () => {
  assert.deepEqual([...thresholdImage(new Uint8Array([127, 128, 129]), 128)], [1, 0, 0]);
});

test("requiredPasses assigns more passes to darker pixels", () => {
  const result = requiredPasses(new Uint8Array([0, 50, 99, 100]), 100, 3);
  assert.deepEqual([...result], [3, 2, 1, 0]);
});

test("buildPassMasks creates one mask per pass", () => {
  const masks = buildPassMasks(new Uint8Array([0, 50, 255]), 100, 2);
  assert.deepEqual([...masks[0]], [1, 1, 0]);
  assert.deepEqual([...masks[1]], [1, 0, 0]);
});

test("traceContours closes a single pixel contour", () => {
  const mask = new Uint8Array(9);
  mask[4] = 1;
  const paths = traceContours(mask, 3, 3);
  assert.equal(paths.length, 1);
  const path = paths[0];
  assert.ok(path.length >= 5);
  assert.deepEqual(path[0], path[path.length - 1]);
});

test("fitPaths keeps coordinates inside the plot area", () => {
  const fitted = fitPaths([[[0, 0], [10, 0], [10, 10]]], 220, 220, 5, true);
  for (const [x, y] of fitted.flat()) {
    assert.ok(x >= 5 && x <= 215);
    assert.ok(y >= 5 && y <= 215);
  }
});

test("generateGcode contains drawing commands but no heater or extruder commands", () => {
  const gcode = generateGcode(
    [[[[5, 5], [10, 10]]]],
    { penUp: 10, penDown: 0, feed: 1500, travelFeed: 3000 },
  );
  assert.match(gcode, /G1 X10 Y10/);
  assert.doesNotMatch(gcode, /M104|M109/);
  assert.doesNotMatch(gcode, / E/);
});

test("generateGcode travels only with the pen up", () => {
  const gcode = generateGcode(
    [[[[5, 5], [10, 10]]]],
    { penUp: 10, penDown: 0, feed: 1500, travelFeed: 3000 },
  );
  let penUp = true;
  for (const line of gcode.split("\n")) {
    if (line.startsWith("G0 Z")) penUp = Number(line.split(" ")[1].slice(1)) > 0;
    if (line.startsWith("G0 X")) assert.equal(penUp, true);
  }
});

test("validateSettings rejects unsafe values", () => {
  const settings = {
    plotWidth: 220,
    plotHeight: 220,
    margin: 5,
    penUp: 10,
    penDown: 0,
    feed: 1500,
    travelFeed: 3000,
  };
  assert.throws(() => validateSettings({ ...settings, plotWidth: 221 }), /Plotfläche/);
  assert.throws(() => validateSettings({ ...settings, penUp: 0 }), /Stift/);
});

test("grayscale image pipeline creates G-code with automatic passes", () => {
  const width = 20;
  const height = 20;
  const gray = new Uint8Array(width * height).fill(255);
  for (let y = 5; y < 15; y += 1) {
    for (let x = 5; x < 15; x += 1) gray[y * width + x] = 40;
  }
  const masks = buildPassMasks(gray, 128, 5);
  const pathGroups = masks.map((mask) => {
    const paths = traceContours(mask, width, height);
    return paths.length > 0 ? fitPaths(paths) : [];
  });
  const gcode = generateGcode(pathGroups, {
    penUp: 10,
    penDown: 0,
    feed: 1500,
    travelFeed: 3000,
  });
  assert.match(gcode, /G1/);
  assert.match(gcode, /M2/);
});

test("formatNumber produces compact G-code values", () => {
  assert.equal(formatNumber(10), "10");
  assert.equal(formatNumber(1.234), "1.234");
  assert.equal(formatNumber(1.2), "1.2");
});
