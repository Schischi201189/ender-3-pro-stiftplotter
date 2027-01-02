import {
  autoContrast,
  buildPassMasks,
  fallbackSettings,
  fitPathGroups,
  generateGcode,
  hatchMask,
  sobelEnhance,
  smoothClosedPath,
  thresholdImage,
  toGrayscale,
  traceContours,
  validateSettings,
} from "./plotter.js";

const aiApiUrl = (window.STIFTPLOTTER_CONFIG && window.STIFTPLOTTER_CONFIG.aiApiUrl) || "http://localhost:8001";

const imageInput = document.getElementById("imageInput");
const originalPreview = document.getElementById("originalPreview");
const processedPreview = document.getElementById("processedPreview");
const styleSelect = document.getElementById("styleSelect");
const previewButton = document.getElementById("previewButton");
const generateButton = document.getElementById("generateButton");
const downloadButton = document.getElementById("downloadButton");
const status = document.getElementById("status");

const state = {
  gray: null,
  width: 0,
  height: 0,
  fileName: "",
  downloadUrl: null,
  currentFile: null,
};

function setStatus(message, isError = false) {
  status.textContent = message;
  status.classList.toggle("error", isError);
}

function loadFile(file) {
  if (!file) return;
  state.currentFile = file;
  setStatus("Bild wird geladen …");
  const reader = new FileReader();
  reader.onerror = () => setStatus("Datei konnte nicht gelesen werden.", true);
  reader.onload = () => {
    const image = new Image();
    image.onerror = () => setStatus("Bildformat wird nicht unterstützt.", true);
    image.onload = () => {
      const scale = Math.min(1, 700 / Math.max(image.width, image.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(image.width * scale));
      canvas.height = Math.max(1, Math.round(image.height * scale));
      const context = canvas.getContext("2d");
      context.drawImage(image, 0, 0, canvas.width, canvas.height);
      try {
        const imageData = context.getImageData(0, 0, canvas.width, canvas.height);
        state.gray = toGrayscale(imageData);
      } catch {
        setStatus("Bild konnte nicht verarbeitet werden.", true);
        return;
      }
      state.width = canvas.width;
      state.height = canvas.height;
      state.fileName = file.name;
      originalPreview.width = canvas.width;
      originalPreview.height = canvas.height;
      originalPreview.getContext("2d").drawImage(canvas, 0, 0);
      if (state.downloadUrl) {
        URL.revokeObjectURL(state.downloadUrl);
        state.downloadUrl = null;
      }
      downloadButton.hidden = true;
      previewButton.disabled = false;
      generateButton.disabled = false;
      setStatus("Bild geladen. Klicke auf 'Vorschau generieren' oder 'G-code erstellen'.");
    };
    image.src = reader.result;
  };
  reader.readAsDataURL(file);
}

function hatchSpacingPixels(settings) {
  const maxDrawWidth = settings.plotWidth - 2 * settings.margin;
  const maxDrawHeight = settings.plotHeight - 2 * settings.margin;
  const scale = Math.min(maxDrawWidth / state.width, maxDrawHeight / state.height);
  return Math.max(1, Math.round(settings.hatchSpacing / scale));
}

function drawPreview(pathGroups, settings) {
  const context = processedPreview.getContext("2d");
  const size = processedPreview.width;
  const scale = Math.min(size / settings.plotWidth, size / settings.plotHeight);
  const offsetX = (size - settings.plotWidth * scale) / 2;
  const offsetY = (size - settings.plotHeight * scale) / 2;
  context.fillStyle = "white";
  context.fillRect(0, 0, size, size);
  context.lineWidth = 0.8;
  context.lineCap = "round";
  context.lineJoin = "round";
  pathGroups.forEach((paths, passIndex) => {
    const alpha = Math.min(0.7, 0.15 + passIndex * 0.08);
    context.strokeStyle = `rgba(0, 0, 0, ${alpha})`;
    for (const path of paths) {
      context.beginPath();
      path.forEach(([x, y], index) => {
        const px = offsetX + x * scale;
        const py = size - (offsetY + y * scale);
        if (index === 0) context.moveTo(px, py);
        else context.lineTo(px, py);
      });
      context.stroke();
    }
  });
}

function analyzePreviewCanvas() {
  const context = processedPreview.getContext("2d");
  const size = processedPreview.width;
  const imageData = context.getImageData(0, 0, size, size);
  const data = imageData.data;
  let totalBrightness = 0;
  let darkPixels = 0;
  let pixelCount = 0;

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const brightness = (r + g + b) / 3;
    totalBrightness += brightness;
    if (brightness < 128) darkPixels += 1;
    pixelCount += 1;
  }

  const avgBrightness = totalBrightness / pixelCount;
  const darkRatio = darkPixels / pixelCount;

  return { avgBrightness, darkRatio };
}

function buildPaths(settings) {
  let toneGray = state.gray;
  if (settings.autocontrast) toneGray = autoContrast(toneGray);
  const style = styleSelect.value;

  // Outline-Stil: nur Konturen, keine Schraffur
  if (style === "outline") {
    let contourGray = toneGray;
    if (settings.edge > 0) {
      contourGray = sobelEnhance(contourGray, state.width, state.height, settings.edge / 100);
    }
    const contourMask = thresholdImage(contourGray, settings.threshold);
    const contourPaths = traceContours(contourMask, state.width, state.height).map((path) => {
      if (!settings.smoothContours) return path;
      const first = path[0];
      const last = path[path.length - 1];
      const closed = first[0] === last[0] && first[1] === last[1];
      return closed ? smoothClosedPath(path, 2) : path;
    });
    if (contourPaths.length === 0) {
      throw new Error("Keine Konturen erzeugt. Bild oder Einstellungen prüfen.");
    }
    return fitPathGroups([contourPaths], settings.plotWidth, settings.plotHeight, settings.margin, true);
  }

  const masks = buildPassMasks(
    toneGray,
    settings.whiteLevel,
    settings.blackLevel,
    settings.maxPasses,
    settings.strength,
  );
  const spacingPx = hatchSpacingPixels(settings);
  const pathGroups = masks.map((mask, passIndex) =>
    hatchMask(mask, state.width, state.height, spacingPx, passIndex, masks.length, style)
  );
  if (settings.includeContours) {
    let contourGray = toneGray;
    if (settings.edge > 0) {
      contourGray = sobelEnhance(contourGray, state.width, state.height, settings.edge / 100);
    }
    const contourMask = thresholdImage(contourGray, settings.threshold);
    const contourPaths = traceContours(contourMask, state.width, state.height).map((path) => {
      if (!settings.smoothContours) return path;
      const first = path[0];
      const last = path[path.length - 1];
      const closed = first[0] === last[0] && first[1] === last[1];
      return closed ? smoothClosedPath(path, 2) : path;
    });
    if (contourPaths.length > 0) pathGroups.push(contourPaths);
  }
  if (pathGroups.every((paths) => paths.length === 0)) {
    throw new Error("Keine Stiftwege erzeugt. Bild oder Einstellungen prüfen.");
  }
  return fitPathGroups(pathGroups, settings.plotWidth, settings.plotHeight, settings.margin, true);
}

async function requestAISettings(file) {
  if (!/\.(png|jpe?g)$/i.test(file.name)) return null;
  const formData = new FormData();
  formData.append("image", file);
  formData.append("instruction", "");
  const response = await fetch(`${aiApiUrl}/api/ai-settings`, {
    method: "POST",
    body: formData,
  });
  if (!response.ok) return null;
  return response.json();
}

async function requestAssessment(file) {
  if (!/\.(png|jpe?g)$/i.test(file.name)) return null;
  const formData = new FormData();
  formData.append("image", file);
  const response = await fetch(`${aiApiUrl}/api/assess`, {
    method: "POST",
    body: formData,
  });
  if (!response.ok) return null;
  return response.json();
}

function autoAdjustSettings(settings, previewStats) {
  const adjusted = { ...settings };
  const { avgBrightness, darkRatio } = previewStats;

  // Ziel: Durchschnittliche Helligkeit zwischen 100-180, dunkler Anteil 20-60%
  if (avgBrightness < 80 || darkRatio > 0.7) {
    // Zu dunkel – reduziere Passes oder erhöhe Hatch-Spacing
    adjusted.maxPasses = Math.max(3, adjusted.maxPasses - 2);
    adjusted.hatchSpacing = Math.min(1.5, adjusted.hatchSpacing * 1.3);
  } else if (avgBrightness > 200 || darkRatio < 0.1) {
    // Zu hell – erhöhe Passes oder reduziere Hatch-Spacing
    adjusted.maxPasses = Math.min(12, adjusted.maxPasses + 2);
    adjusted.hatchSpacing = Math.max(0.15, adjusted.hatchSpacing * 0.8);
  }

  return adjusted;
}

function isPreviewGood(previewStats) {
  const { avgBrightness, darkRatio } = previewStats;
  // Gut: Helligkeit 100-200, dunkler Anteil 15-65%
  return avgBrightness >= 100 && avgBrightness <= 200 && darkRatio >= 0.15 && darkRatio <= 0.65;
}

async function prepareSettings() {
  const file = state.currentFile;
  let settings = fallbackSettings(state.gray);
  let aiUsed = false;
  let assessmentInfo = null;

  // 1. Assessment vom Backend (Bild-Bewertung)
  try {
    const assessment = await requestAssessment(file);
    if (assessment && assessment.settings) {
      settings = { ...settings, ...assessment.settings };
      aiUsed = true;
      assessmentInfo = assessment;
    }
  } catch {
    // Assessment nicht verfuegbar
  }

  // 2. KI-Einstellungen als Fallback
  if (!aiUsed) {
    try {
      const suggestions = await requestAISettings(file);
      if (suggestions) {
        settings = { ...settings, ...suggestions };
        aiUsed = true;
      }
    } catch {
      aiUsed = false;
    }
  }

  return { settings, aiUsed, assessmentInfo };
}

async function runPreviewLoop(settings) {
  const maxIterations = 4;
  let iteration = 0;
  let pathGroups;
  let previewStats;

  while (iteration < maxIterations) {
    iteration += 1;
    pathGroups = buildPaths(settings);
    drawPreview(pathGroups, settings);
    previewStats = analyzePreviewCanvas();

    if (isPreviewGood(previewStats)) {
      setStatus(`Vorschau OK (Iteration ${iteration}): Helligkeit=${previewStats.avgBrightness.toFixed(0)}, Dunkel=${(previewStats.darkRatio * 100).toFixed(0)}%`);
      break;
    }

    if (iteration < maxIterations) {
      setStatus(`Iteration ${iteration}: Helligkeit=${previewStats.avgBrightness.toFixed(0)}, Dunkel=${(previewStats.darkRatio * 100).toFixed(0)}% – passe an …`);
      settings = autoAdjustSettings(settings, previewStats);
    }
  }

  drawPreview(pathGroups, settings);
  return { pathGroups, settings, iterations: iteration };
}

async function preview() {
  if (!state.gray || !state.currentFile) {
    setStatus("Bitte zuerst ein Bild auswählen.", true);
    return;
  }
  previewButton.disabled = true;
  generateButton.disabled = true;
  setStatus("Vorschau wird generiert …");
  try {
    const { settings, aiUsed, assessmentInfo } = await prepareSettings();

    if (!aiUsed) {
      setStatus("KI nicht verfügbar – sichere Standardwerte werden verwendet.", true);
    } else if (assessmentInfo) {
      setStatus(`Bild bewertet: ${assessmentInfo.rating}/5 Sterne – ${assessmentInfo.recommendation}`);
    }

    validateSettings({
      plotWidth: settings.plotWidth,
      plotHeight: settings.plotHeight,
      margin: settings.margin,
      penUp: settings.penUp,
      penDown: settings.penDown,
      feed: settings.feed,
      travelFeed: settings.travelFeed,
    });

    await runPreviewLoop(settings);
  } catch (error) {
    setStatus(`Fehler: ${error.message}`, true);
  } finally {
    previewButton.disabled = false;
    generateButton.disabled = false;
  }
}

async function generate() {
  if (!state.gray || !state.currentFile) {
    setStatus("Bitte zuerst ein Bild auswählen.", true);
    return;
  }
  previewButton.disabled = true;
  generateButton.disabled = true;
  setStatus("G-code wird erstellt …");
  try {
    const { settings, aiUsed, assessmentInfo } = await prepareSettings();

    if (!aiUsed) {
      setStatus("KI nicht verfügbar – sichere Standardwerte werden verwendet.", true);
    } else if (assessmentInfo) {
      setStatus(`Bild bewertet: ${assessmentInfo.rating}/5 Sterne – ${assessmentInfo.recommendation}`);
    }

    validateSettings({
      plotWidth: settings.plotWidth,
      plotHeight: settings.plotHeight,
      margin: settings.margin,
      penUp: settings.penUp,
      penDown: settings.penDown,
      feed: settings.feed,
      travelFeed: settings.travelFeed,
    });

    const { pathGroups, settings: finalSettings, iterations } = await runPreviewLoop(settings);

    const gcode = generateGcode(pathGroups, {
      penUp: finalSettings.penUp,
      penDown: finalSettings.penDown,
      feed: finalSettings.feed,
      travelFeed: finalSettings.travelFeed,
    });
    const blob = new Blob([gcode], { type: "text/plain" });
    if (state.downloadUrl) URL.revokeObjectURL(state.downloadUrl);
    state.downloadUrl = URL.createObjectURL(blob);
    downloadButton.href = state.downloadUrl;
    downloadButton.download = `${(state.fileName || "bild").replace(/\.[^.]+$/, "")}.gcode`;
    downloadButton.hidden = false;

    const link = document.createElement("a");
    link.href = state.downloadUrl;
    link.download = downloadButton.download;
    document.body.appendChild(link);
    link.click();
    link.remove();

    const message = aiUsed
      ? `G-code erstellt nach ${iterations} Iteration(en). Download gestartet.`
      : `G-code mit Standardwerten erstellt nach ${iterations} Iteration(en). Download gestartet.`;
    setStatus(message, !aiUsed);
  } catch (error) {
    setStatus(`Fehler: ${error.message}`, true);
  } finally {
    previewButton.disabled = false;
    generateButton.disabled = false;
  }
}

imageInput.addEventListener("change", () => loadFile(imageInput.files[0]));
previewButton.addEventListener("click", preview);
generateButton.addEventListener("click", generate);
