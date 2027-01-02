export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function toGrayscale(imageData) {
  const { data, width, height } = imageData;
  const gray = new Uint8Array(width * height);
  for (let pixel = 0; pixel < width * height; pixel += 1) {
    const index = pixel * 4;
    const alpha = data[index + 3] / 255;
    const red = data[index] * alpha + 255 * (1 - alpha);
    const green = data[index + 1] * alpha + 255 * (1 - alpha);
    const blue = data[index + 2] * alpha + 255 * (1 - alpha);
    gray[pixel] = Math.round(0.2126 * red + 0.7152 * green + 0.0722 * blue);
  }
  return gray;
}

export function autoContrast(gray) {
  let min = 255;
  let max = 0;
  for (const value of gray) {
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  if (max === min) {
    return new Uint8Array(gray);
  }
  const result = new Uint8Array(gray.length);
  const scale = 255 / (max - min);
  for (let index = 0; index < gray.length; index += 1) {
    result[index] = Math.round((gray[index] - min) * scale);
  }
  return result;
}

export function sobelEnhance(gray, width, height, amount) {
  const result = new Uint8Array(gray);
  if (amount <= 0 || width < 3 || height < 3) {
    return result;
  }
  for (let y = 1; y < height - 1; y += 1) {
    for (let x = 1; x < width - 1; x += 1) {
      const topLeft = gray[(y - 1) * width + x - 1];
      const top = gray[(y - 1) * width + x];
      const topRight = gray[(y - 1) * width + x + 1];
      const left = gray[y * width + x - 1];
      const right = gray[y * width + x + 1];
      const bottomLeft = gray[(y + 1) * width + x - 1];
      const bottom = gray[(y + 1) * width + x];
      const bottomRight = gray[(y + 1) * width + x + 1];
      const gradientX = -topLeft + topRight - 2 * left + 2 * right - bottomLeft + bottomRight;
      const gradientY = -topLeft - 2 * top - topRight + bottomLeft + 2 * bottom + bottomRight;
      const magnitude = Math.min(255, Math.sqrt(gradientX * gradientX + gradientY * gradientY) * 0.5);
      const edgeDark = 255 - magnitude;
      const index = y * width + x;
      result[index] = Math.round(clamp(gray[index] * (1 - amount) + edgeDark * amount, 0, 255));
    }
  }
  return result;
}

export function thresholdImage(gray, threshold) {
  const mask = new Uint8Array(gray.length);
  for (let index = 0; index < gray.length; index += 1) {
    mask[index] = gray[index] < threshold ? 1 : 0;
  }
  return mask;
}

export function requiredPasses(gray, whiteLevel, blackLevel, passes, strength = 1) {
  if (whiteLevel <= blackLevel) {
    throw new Error("Der Weiß-Wert muss größer als der Schwarz-Wert sein.");
  }
  const result = new Uint8Array(gray.length);
  for (let index = 0; index < gray.length; index += 1) {
    const value = gray[index];
    if (value >= 254) {
      // Nur echtes Weiß bekommt keine Linie
      result[index] = 0;
    } else if (value >= whiteLevel) {
      // Helle Areas bekommen 1 Pass (duenne Grund-Schraffur)
      result[index] = 1;
    } else if (value <= blackLevel) {
      result[index] = passes;
    } else {
      const ratio = (whiteLevel - value) / (whiteLevel - blackLevel);
      // Quadratische Verteilung: helle Areas bekommen weniger Passes
      const adjusted = Math.pow(ratio, strength * 2);
      result[index] = clamp(Math.ceil(adjusted * passes), 1, passes);
    }
  }
  return result;
}

export function fallbackSettings(gray) {
  let darkPixels = 0;
  for (const value of gray) {
    if (value < 200) darkPixels += 1;
  }
  const complex = gray.length > 0 && darkPixels / gray.length > 0.35;
  return {
    maxPasses: complex ? 8 : 12,
    whiteLevel: complex ? 180 : 200,
    blackLevel: 0,
    strength: 1.5,
    hatchSpacing: 0.2,
    hatchStyle: "crosshatch",
    plotWidth: 220,
    plotHeight: 220,
    threshold: 128,
    edge: complex ? 0 : 25,
    autocontrast: true,
    includeContours: !complex,
    smoothContours: true,
    penUp: 10,
    penDown: 0,
    feed: 1500,
    travelFeed: 3000,
    margin: 5,
  };
}

export function buildPassMasks(gray, whiteLevel, blackLevel, passes, strength = 1) {
  const required = requiredPasses(gray, whiteLevel, blackLevel, passes, strength);
  const masks = Array.from({ length: passes }, () => new Uint8Array(gray.length));
  for (let index = 0; index < gray.length; index += 1) {
    for (let level = 1; level <= required[index]; level += 1) {
      masks[level - 1][index] = 1;
    }
  }
  return masks;
}

export function hatchMask(mask, width, height, spacingPx, passIndex = 0, totalPasses = 1, style = "crosshatch") {
  if (style === "parallel") {
    return hatchParallel(mask, width, height, spacingPx, passIndex, totalPasses);
  } else if (style === "stipple") {
    return hatchStipple(mask, width, height, spacingPx);
  } else if (style === "scribble") {
    return hatchScribble(mask, width, height, spacingPx, passIndex);
  } else {
    // crosshatch (default): 4 Richtungen zyklisch
    return hatchCross(mask, width, height, spacingPx, passIndex, totalPasses);
  }
}

function hatchParallel(mask, width, height, spacingPx, passIndex, totalPasses) {
  const paths = [];
  const spacing = Math.max(1, Math.round(spacingPx));
  const offset = totalPasses > 1 ? Math.round((passIndex / totalPasses) * spacing) : 0;
  for (let y = offset; y < height; y += spacing) {
    let x = 0;
    while (x < width) {
      while (x < width && !mask[y * width + x]) x += 1;
      if (x >= width) break;
      const start = x;
      while (x < width && mask[y * width + x]) x += 1;
      paths.push([[start, y], [x, y]]);
    }
  }
  return paths;
}

function hatchCross(mask, width, height, spacingPx, passIndex, totalPasses) {
  const paths = [];
  const spacing = Math.max(1, Math.round(spacingPx));
  const direction = passIndex % 4;
  const offset = totalPasses > 1 ? Math.round((passIndex / totalPasses) * spacing) : 0;

  if (direction === 0) {
    return hatchParallel(mask, width, height, spacingPx, passIndex, totalPasses);
  } else if (direction === 1) {
    for (let x = offset; x < width; x += spacing) {
      let y = 0;
      while (y < height) {
        while (y < height && !mask[y * width + x]) y += 1;
        if (y >= height) break;
        const start = y;
        while (y < height && mask[y * width + x]) y += 1;
        paths.push([[x, start], [x, y]]);
      }
    }
  } else if (direction === 2) {
    for (let d = -width + 1 + offset; d < height; d += spacing) {
      let x = 0;
      while (x < width) {
        while (x < width) {
          const yy = x + d;
          if (yy >= 0 && yy < height && mask[yy * width + x]) break;
          x += 1;
        }
        if (x >= width) break;
        const startX = x;
        while (x < width) {
          const yy = x + d;
          if (yy < 0 || yy >= height || !mask[yy * width + x]) break;
          x += 1;
        }
        paths.push([[startX, startX + d], [x, x + d]]);
      }
    }
  } else {
    for (let d = offset; d < width + height; d += spacing) {
      let x = 0;
      while (x < width) {
        while (x < width) {
          const yy = d - x;
          if (yy >= 0 && yy < height && mask[yy * width + x]) break;
          x += 1;
        }
        if (x >= width) break;
        const startX = x;
        while (x < width) {
          const yy = d - x;
          if (yy < 0 || yy >= height || !mask[yy * width + x]) break;
          x += 1;
        }
        paths.push([[startX, d - startX], [x, d - x]]);
      }
    }
  }
  return paths;
}

function hatchStipple(mask, width, height, spacingPx) {
  const paths = [];
  const spacing = Math.max(1, Math.round(spacingPx));
  for (let y = 0; y < height; y += spacing) {
    for (let x = 0; x < width; x += spacing) {
      if (mask[y * width + x]) {
        // Kleiner Punkt als sehr kurze Linie
        paths.push([[x, y], [x + 0.5, y + 0.5]]);
      }
    }
  }
  return paths;
}

function hatchScribble(mask, width, height, spacingPx, passIndex) {
  const paths = [];
  const spacing = Math.max(1, Math.round(spacingPx));
  // Zufällige lose Linien innerhalb der Maske
  let seed = passIndex * 12345 + 67890;
  const random = () => {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    return seed / 0x7fffffff;
  };
  const numStrokes = Math.floor((width * height) / (spacing * spacing * 4));
  for (let i = 0; i < numStrokes; i += 1) {
    const x = Math.floor(random() * width);
    const y = Math.floor(random() * height);
    if (!mask[y * width + x]) continue;
    const length = 3 + Math.floor(random() * 8);
    const angle = random() * Math.PI * 2;
    const x2 = Math.min(width - 1, Math.max(0, Math.round(x + Math.cos(angle) * length)));
    const y2 = Math.min(height - 1, Math.max(0, Math.round(y + Math.sin(angle) * length)));
    paths.push([[x, y], [x2, y2]]);
  }
  return paths;
}

export function marchingSegments(mask, width, height) {
  const stride = width + 2;
  const padded = new Uint8Array(stride * (height + 2));
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      padded[(y + 1) * stride + x + 1] = mask[y * width + x] ? 1 : 0;
    }
  }
  const lookup = {
    1: [["L", "T"]],
    2: [["T", "R"]],
    3: [["L", "R"]],
    4: [["R", "B"]],
    5: [["L", "T"], ["R", "B"]],
    6: [["T", "B"]],
    7: [["L", "B"]],
    8: [["B", "L"]],
    9: [["T", "B"]],
    10: [["T", "R"], ["B", "L"]],
    11: [["R", "B"]],
    12: [["L", "R"]],
    13: [["T", "R"]],
    14: [["L", "T"]],
  };
  const segments = [];
  for (let y = 0; y <= height; y += 1) {
    for (let x = 0; x <= width; x += 1) {
      const topLeft = padded[y * stride + x];
      const topRight = padded[y * stride + x + 1];
      const bottomRight = padded[(y + 1) * stride + x + 1];
      const bottomLeft = padded[(y + 1) * stride + x];
      const caseIndex = topLeft | (topRight << 1) | (bottomRight << 2) | (bottomLeft << 3);
      if (caseIndex === 0 || caseIndex === 15) {
        continue;
      }
      const points = {
        T: [x + 0.5, y],
        R: [x + 1, y + 0.5],
        B: [x + 0.5, y + 1],
        L: [x, y + 0.5],
      };
      for (const [start, end] of lookup[caseIndex]) {
        segments.push([points[start], points[end]]);
      }
    }
  }
  return segments;
}

function pointKey(point) {
  return `${point[0]},${point[1]}`;
}

export function joinSegments(segments) {
  const adjacency = new Map();
  for (let index = 0; index < segments.length; index += 1) {
    const [start, end] = segments[index];
    const startKey = pointKey(start);
    const endKey = pointKey(end);
    if (!adjacency.has(startKey)) adjacency.set(startKey, []);
    if (!adjacency.has(endKey)) adjacency.set(endKey, []);
    adjacency.get(startKey).push(index);
    adjacency.get(endKey).push(index);
  }
  const used = new Array(segments.length).fill(false);
  const paths = [];
  for (let index = 0; index < segments.length; index += 1) {
    if (used[index]) continue;
    used[index] = true;
    const [start, end] = segments[index];
    const path = [start, end];
    let current = end;
    while (pointKey(current) !== pointKey(start)) {
      const candidates = (adjacency.get(pointKey(current)) || []).filter((item) => !used[item]);
      if (candidates.length === 0) break;
      const nextIndex = candidates[0];
      used[nextIndex] = true;
      const [nextStart, nextEnd] = segments[nextIndex];
      const nextPoint = pointKey(nextStart) === pointKey(current) ? nextEnd : nextStart;
      path.push(nextPoint);
      current = nextPoint;
    }
    if (path.length >= 2) paths.push(path);
  }
  return paths;
}

export function traceContours(mask, width, height) {
  return joinSegments(marchingSegments(mask, width, height));
}

export function smoothClosedPath(points, iterations = 2) {
  if (iterations <= 0 || points.length < 4) return points;
  const first = points[0];
  const last = points[points.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) return points;
  let current = points.slice(0, -1);
  if (current.length < 3) return points;
  for (let iteration = 0; iteration < iterations; iteration += 1) {
    const next = [];
    for (let index = 0; index < current.length; index += 1) {
      const start = current[index];
      const end = current[(index + 1) % current.length];
      next.push([
        0.75 * start[0] + 0.25 * end[0],
        0.75 * start[1] + 0.25 * end[1],
      ]);
      next.push([
        0.25 * start[0] + 0.75 * end[0],
        0.25 * start[1] + 0.75 * end[1],
      ]);
    }
    current = next;
  }
  current.push(current[0]);
  return current;
}

export function fitPaths(paths, plotWidth = 220, plotHeight = 220, margin = 5, flipY = true) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  let pointCount = 0;
  for (const path of paths) {
    for (const [x, y] of path) {
      pointCount += 1;
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
  }
  if (pointCount === 0) {
    throw new Error("Keine Stiftwege zum Skalieren vorhanden.");
  }
  const sourceWidth = maxX - minX;
  const sourceHeight = maxY - minY;
  const maxDrawWidth = plotWidth - 2 * margin;
  const maxDrawHeight = plotHeight - 2 * margin;
  const scales = [];
  if (sourceWidth > 0) scales.push(maxDrawWidth / sourceWidth);
  if (sourceHeight > 0) scales.push(maxDrawHeight / sourceHeight);
  if (scales.length === 0) {
    throw new Error("Die Stiftwege haben keine Ausdehnung.");
  }
  const scale = Math.min(...scales);
  const drawWidth = sourceWidth * scale;
  const drawHeight = sourceHeight * scale;
  const offsetX = (plotWidth - drawWidth) / 2;
  const offsetY = (plotHeight - drawHeight) / 2;
  return paths.map((path) => path.map(([x, y]) => {
    const newX = offsetX + (x - minX) * scale;
    const newY = flipY ? offsetY + drawHeight - (y - minY) * scale : offsetY + (y - minY) * scale;
    return [newX, newY];
  }));
}

export function fitPathGroups(pathGroups, plotWidth = 220, plotHeight = 220, margin = 5, flipY = true) {
  const allPaths = pathGroups.flat();
  const fittedPaths = fitPaths(allPaths, plotWidth, plotHeight, margin, flipY);
  let index = 0;
  return pathGroups.map((group) => group.map(() => fittedPaths[index++]));
}

export function formatNumber(value) {
  const text = value.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");
  return text === "" || text === "-0" ? "0" : text;
}

export function generateGcode(pathGroups, settings) {
  const { penUp, penDown, feed, travelFeed } = settings;
  const lines = ["G21", "G90", "G94", `G0 Z${formatNumber(penUp)} F${formatNumber(travelFeed)}`];
  for (const paths of pathGroups) {
    for (const path of paths) {
      const [firstX, firstY] = path[0];
      lines.push(`G0 X${formatNumber(firstX)} Y${formatNumber(firstY)} F${formatNumber(travelFeed)}`);
      lines.push(`G0 Z${formatNumber(penDown)} F${formatNumber(travelFeed)}`);
      for (const [x, y] of path.slice(1)) {
        lines.push(`G1 X${formatNumber(x)} Y${formatNumber(y)} F${formatNumber(feed)}`);
      }
      lines.push(`G0 Z${formatNumber(penUp)} F${formatNumber(travelFeed)}`);
    }
  }
  lines.push("M2");
  return `${lines.join("\n")}\n`;
}

export function validateSettings(settings) {
  const { plotWidth, plotHeight, margin, penUp, penDown, feed, travelFeed } = settings;
  if (!(plotWidth > 0 && plotWidth <= 220 && plotHeight > 0 && plotHeight <= 220)) {
    throw new Error("Plotfläche muss zwischen 0 und 220 mm liegen.");
  }
  if (margin < 0 || 2 * margin >= Math.min(plotWidth, plotHeight)) {
    throw new Error("Der Rand ist für die Plotfläche zu groß.");
  }
  if (!(penDown >= 0 && penDown < penUp && penUp <= 250)) {
    throw new Error("Es muss 0 ≤ Stift-runter < Stift-hoch ≤ 250 gelten.");
  }
  if (penUp - penDown < 0.5) {
    throw new Error("Der Unterschied zwischen Stift hoch und runter muss mindestens 0,5 mm betragen.");
  }
  if (feed <= 0 || travelFeed <= 0) {
    throw new Error("Vorschübe müssen größer als 0 sein.");
  }
  return true;
}
