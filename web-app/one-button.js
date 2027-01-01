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
      generateButton.disabled = false;
      setStatus("Bild geladen. Klicke auf 'Automatisch G-code erstellen'.");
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
  context.lineWidth = 1.4;
  context.lineCap = "round";
  context.lineJoin = "round";
  pathGroups.forEach((paths, passIndex) => {
    const alpha = Math.min(0.95, 0.28 + passIndex * 0.12);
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

function buildPaths(settings) {
  let toneGray = state.gray;
  if (settings.autocontrast) toneGray = autoContrast(toneGray);
  const masks = buildPassMasks(
    toneGray,
    settings.whiteLevel,
    settings.blackLevel,
    settings.maxPasses,
    settings.strength,
  );
  const spacingPx = hatchSpacingPixels(settings);
  const pathGroups = masks.map((mask) => hatchMask(mask, state.width, state.height, spacingPx));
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

function checkPreviewQuality(pathGroups) {
  let totalPaths = 0;
  let totalPoints = 0;
  for (const paths of pathGroups) {
    totalPaths += paths.length;
    for (const path of paths) {
      totalPoints += path.length;
    }
  }
  if (totalPaths < 10) return { ok: false, reason: "Zu wenige Stiftwege" };
  if (totalPaths > 100000) return { ok: false, reason: "Zu viele Stiftwege (zu komplex)" };
  if (totalPoints / totalPaths < 2) return { ok: false, reason: "Stiftwege zu kurz" };
  return { ok: true, paths: totalPaths, points: totalPoints };
}

function autoAdjustSettings(settings, qualityCheck) {
  const adjusted = { ...settings };
  if (qualityCheck.reason === "Zu wenige Stiftwege") {
    adjusted.maxPasses = Math.min(20, adjusted.maxPasses + 4);
    adjusted.whiteLevel = Math.max(200, adjusted.whiteLevel - 20);
    adjusted.threshold = Math.min(200, adjusted.threshold + 20);
  } else if (qualityCheck.reason === "Zu viele Stiftwege (zu komplex)") {
    adjusted.hatchSpacing = Math.min(2.0, adjusted.hatchSpacing * 1.5);
    adjusted.maxPasses = Math.max(4, adjusted.maxPasses - 4);
    adjusted.includeContours = false;
  } else if (qualityCheck.reason === "Stiftwege zu kurz") {
    adjusted.smoothContours = true;
  }
  return adjusted;
}

async function generate() {
  if (!state.gray || !state.currentFile) {
    setStatus("Bitte zuerst ein Bild auswählen.", true);
    return;
  }
  generateButton.disabled = true;
  setStatus("Bild wird verarbeitet …");
  try {
    const file = state.currentFile;
    let settings = fallbackSettings(state.gray);
    let aiUsed = false;
    let assessmentInfo = null;

    // 1. Versuch: Assessment vom Backend (Bild-Bewertung + empfohlene Einstellungen)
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

    // 2. Versuch: KI-Einstellungen vom Backend (Mistral Vision)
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

    // 3. Generiere Pfade mit Qualitaetscheck und automatischer Nachbesserung
    let pathGroups = buildPaths(settings);
    const maxChecks = 3;
    let checkCount = 0;
    while (checkCount < maxChecks) {
      const quality = checkPreviewQuality(pathGroups);
      if (quality.ok) break;
      checkCount += 1;
      setStatus(`Qualitaetscheck ${checkCount}/${maxChecks}: ${quality.reason} – passe an …`);
      settings = autoAdjustSettings(settings, quality);
      pathGroups = buildPaths(settings);
    }

    drawPreview(pathGroups, settings);
    const gcode = generateGcode(pathGroups, {
      penUp: settings.penUp,
      penDown: settings.penDown,
      feed: settings.feed,
      travelFeed: settings.travelFeed,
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
      ? "G-code mit KI-Einstellungen erstellt. Download gestartet."
      : "G-code mit Standardwerten erstellt. Download gestartet.";
    setStatus(message, !aiUsed);
  } catch (error) {
    setStatus(`Fehler: ${error.message}`, true);
  } finally {
    generateButton.disabled = false;
  }
}

imageInput.addEventListener("change", () => loadFile(imageInput.files[0]));
generateButton.addEventListener("click", generate);
