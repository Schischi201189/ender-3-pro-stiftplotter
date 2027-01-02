import test from "node:test";
import assert from "node:assert/strict";
import {
  autoContrast,
  buildPassMasks,
  fallbackSettings,
  fitPathGroups,
  fitPaths,
  formatNumber,
  generateGcode,
  hatchMask,
  requiredPasses,
  sobelEnhance,
  smoothClosedPath,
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

test("requiredPasses keeps a base hatch everywhere except near-white", () => {
  const result = requiredPasses(new Uint8Array([255, 254, 128, 0]), 255, 0, 5, 1);
  assert.deepEqual([...result], [0, 0, 2, 5]);
});

test("requiredPasses supports custom white and black levels", () => {
  const result = requiredPasses(new Uint8Array([200, 199, 50, 0]), 200, 50, 10, 1);
  assert.deepEqual([...result], [1, 1, 10, 10]);
});

test("requiredPasses strength changes the darkening curve", () => {
  const gray = new Uint8Array([128]);
  assert.equal(requiredPasses(gray, 255, 0, 5, 1)[0], 2);
  assert.equal(requiredPasses(gray, 255, 0, 5, 2)[0], 1);
  assert.equal(requiredPasses(gray, 255, 0, 5, 0.5)[0], 3);
});

test("buildPassMasks creates cumulative hatch layers", () => {
  const masks = buildPassMasks(new Uint8Array([255, 128, 0]), 255, 0, 3, 1);
  assert.deepEqual([...masks[0]], [0, 1, 1]);
  assert.deepEqual([...masks[1]], [0, 0, 1]);
  assert.deepEqual([...masks[2]], [0, 0, 1]);
});

test("hatchMask creates line runs inside each mask", () => {
  const mask = new Uint8Array([
    1, 1, 0, 1,
    0, 1, 1, 1,
  ]);
  const paths = hatchMask(mask, 4, 2, 1);
  assert.equal(paths.length, 3);
  assert.deepEqual(paths[0], [[0, 0], [2, 0]]);
  assert.deepEqual(paths[1], [[3, 0], [4, 0]]);
  assert.deepEqual(paths[2], [[1, 1], [4, 1]]);
});

test("hatchMask uses different directions for different passes", () => {
  const mask = new Uint8Array(16).fill(1);
  // Pass 0: horizontal (Richtung 0)
  const paths0 = hatchMask(mask, 4, 4, 2, 0, 4);
  // Pass 1: vertikal (Richtung 1)
  const paths1 = hatchMask(mask, 4, 4, 2, 1, 4);
  // Pass 0 sollte horizontale Linien haben (y-Konstante)
  const ys0 = paths0.map(p => p[0][1]);
  assert.ok(ys0.includes(0));
  // Pass 1 sollte vertikale Linien haben (x-Konstante)
  const xs1 = paths1.map(p => p[0][0]);
  assert.ok(xs1.includes(0) || xs1.includes(1));
});

test("hatchMask supports diagonal directions", () => {
  const mask = new Uint8Array(16).fill(1);
  // Pass 2: diagonal 45°
  const paths2 = hatchMask(mask, 4, 4, 2, 2, 4);
  assert.ok(paths2.length > 0);
  // Pass 3: diagonal -45°
  const paths3 = hatchMask(mask, 4, 4, 2, 3, 4);
  assert.ok(paths3.length > 0);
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

test("fitPathGroups uses one shared transform for all hatch layers", () => {
  const groups = [
    [[[0, 0], [10, 0]]],
    [[[0, 0], [5, 5]]],
  ];
  const fitted = fitPathGroups(groups, 220, 220, 5, true);
  assert.equal(fitted[0][0][0][0], 5);
  assert.equal(fitted[1][0][0][0], 5);
  assert.ok(Math.abs(fitted[1][0][1][0] - 110) < 1e-6);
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

test("grayscale image pipeline creates G-code with automatic hatch layers", () => {
  const width = 20;
  const height = 20;
  const gray = new Uint8Array(width * height).fill(255);
  for (let y = 5; y < 15; y += 1) {
    for (let x = 5; x < 15; x += 1) gray[y * width + x] = 40;
  }
  const masks = buildPassMasks(gray, 255, 0, 5, 1);
  const pathGroups = masks.map((mask, i) => hatchMask(mask, width, height, 2, i, masks.length));
  const contourPaths = traceContours(thresholdImage(gray, 128), width, height);
  if (contourPaths.length > 0) pathGroups.push(contourPaths);
  const fittedGroups = fitPathGroups(pathGroups);
  const gcode = generateGcode(fittedGroups, {
    penUp: 10,
    penDown: 0,
    feed: 1500,
    travelFeed: 3000,
  });
  assert.match(gcode, /G1/);
  assert.match(gcode, /M2/);
});

test("requiredPasses supports more than ten gradations", () => {
  const gray = new Uint8Array([128]);
  assert.equal(requiredPasses(gray, 255, 0, 16, 1)[0], 4);
  assert.equal(requiredPasses(gray, 255, 0, 20, 1)[0], 5);
});

test("fitPathGroups supports a custom image size", () => {
  const fitted = fitPathGroups([[[[0, 0], [10, 10]]]], 100, 150, 5, true);
  for (const [x, y] of fitted.flat(2)) {
    assert.ok(x >= 5 && x <= 95);
    assert.ok(y >= 5 && y <= 145);
  }
});

test("smoothClosedPath rounds closed contours", () => {
  const square = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]];
  const smoothed = smoothClosedPath(square, 1);
  assert.equal(smoothed.length, 9);
  assert.deepEqual(smoothed[0], [2.5, 0]);
  assert.deepEqual(smoothed[smoothed.length - 1], smoothed[0]);
  assert.ok(!smoothed.some(([x, y]) => x === 10 && y === 0));
});

test("fallbackSettings reduces density for complex images", () => {
  const simple = fallbackSettings(new Uint8Array([255, 255, 255, 255]));
  assert.equal(simple.maxPasses, 12);
  assert.equal(simple.whiteLevel, 200);
  assert.equal(simple.hatchSpacing, 0.2);
  assert.equal(simple.includeContours, true);

  const complex = fallbackSettings(new Uint8Array([0, 0, 255, 255]));
  assert.equal(complex.maxPasses, 8);
  assert.equal(complex.whiteLevel, 180);
  assert.equal(complex.hatchSpacing, 0.2);
  assert.equal(complex.includeContours, false);
  assert.equal(complex.edge, 0);
});

test("formatNumber produces compact G-code values", () => {
  assert.equal(formatNumber(10), "10");
  assert.equal(formatNumber(1.234), "1.234");
  assert.equal(formatNumber(1.2), "1.2");
});
