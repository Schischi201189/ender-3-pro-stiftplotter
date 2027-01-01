import {
  autoContrast,
  buildPassMasks,
  clamp,
  fitPathGroups,
  generateGcode as createGcode,
  hatchMask,
  sobelEnhance,
  smoothClosedPath,
  thresholdImage,
  toGrayscale,
  traceContours,
  validateSettings,
} from "./plotter.js";

const PREFERENCES_KEY = "stiftplotter.preferences.v2";

const imageInput = document.getElementById("imageInput");
const maxPassesInput = document.getElementById("maxPasses");
const maxPassesValue = document.getElementById("maxPassesValue");
const whiteLevelInput = document.getElementById("whiteLevel");
const whiteLevelValue = document.getElementById("whiteLevelValue");
const blackLevelInput = document.getElementById("blackLevel");
const blackLevelValue = document.getElementById("blackLevelValue");
const strengthInput = document.getElementById("strength");
const strengthValue = document.getElementById("strengthValue");
const hatchSpacingInput = document.getElementById("hatchSpacing");
const hatchSpacingValue = document.getElementById("hatchSpacingValue");
const plotWidthInput = document.getElementById("plotWidth");
const plotHeightInput = document.getElementById("plotHeight");
const thresholdInput = document.getElementById("threshold");
const autocontrastInput = document.getElementById("autocontrast");
const edgeInput = document.getElementById("edge");
const includeContoursInput = document.getElementById("includeContours");
const smoothContoursInput = document.getElementById("smoothContours");
const penUpInput = document.getElementById("penUp");
const penDownInput = document.getElementById("penDown");
const feedInput = document.getElementById("feed");
const travelFeedInput = document.getElementById("travelFeed");
const marginInput = document.getElementById("margin");
const originalPreview = document.getElementById("originalPreview");
const processedPreview = document.getElementById("processedPreview");
const generateButton = document.getElementById("generateButton");
const feedbackContours = document.getElementById("feedbackContours");
const feedbackDark = document.getElementById("feedbackDark");
const feedbackLight = document.getElementById("feedbackLight");
const downloadButton = document.getElementById("downloadButton");
const gcodeOutput = document.getElementById("gcodeOutput");
const status = document.getElementById("status");
const manualModeButton = document.getElementById("manualModeButton");
const aiModeButton = document.getElementById("aiModeButton");
const aiPanel = document.getElementById("aiPanel");
const aiInstructionInput = document.getElementById("aiInstruction");
const aiSuggestButton = document.getElementById("aiSuggestButton");
const aiReason = document.getElementById("aiReason");
const aiApiUrl = (window.STIFTPLOTTER_CONFIG && window.STIFTPLOTTER_CONFIG.aiApiUrl) || "http://localhost:8001";

const state = {
  gray: null,
  width: 0,
  height: 0,
  fileName: "",
  pathGroups: [],
  downloadUrl: null,
  previewTimer: null,
};

function setStatus(message, isError = false) {
  status.textContent = message;
  status.classList.toggle("error", isError);
}

function plotDimensions() {
  return {
    width: Number(plotWidthInput.value),
    height: Number(plotHeightInput.value),
  };
}

function updateValueLabels() {
  maxPassesValue.textContent = maxPassesInput.value;
  whiteLevelValue.textContent = whiteLevelInput.value;
  blackLevelValue.textContent = blackLevelInput.value;
  strengthValue.textContent = Number(strengthInput.value).toFixed(1);
  hatchSpacingValue.textContent = Number(hatchSpacingInput.value).toFixed(1);
}

function readPreferences() {
  try {
    return JSON.parse(localStorage.getItem(PREFERENCES_KEY) || "{}");
  } catch {
    return {};
  }
}

function savePreferences() {
  const preferences = {
    maxPasses: Number(maxPassesInput.value),
    whiteLevel: Number(whiteLevelInput.value),
    blackLevel: Number(blackLevelInput.value),
    strength: Number(strengthInput.value),
    hatchSpacing: Number(hatchSpacingInput.value),
    plotWidth: Number(plotWidthInput.value),
    plotHeight: Number(plotHeightInput.value),
    threshold: Number(thresholdInput.value),
    edge: Number(edgeInput.value),
    autocontrast: autocontrastInput.checked,
    includeContours: includeContoursInput.checked,
    smoothContours: smoothContoursInput.checked,
  };
  try {
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify(preferences));
  } catch {
    return;
  }
}

function applyPreferences() {
  const preferences = readPreferences();
  if (Number.isFinite(preferences.maxPasses)) maxPassesInput.value = preferences.maxPasses;
  if (Number.isFinite(preferences.whiteLevel)) whiteLevelInput.value = preferences.whiteLevel;
  if (Number.isFinite(preferences.blackLevel)) blackLevelInput.value = preferences.blackLevel;
  if (Number.isFinite(preferences.strength)) strengthInput.value = preferences.strength;
  if (Number.isFinite(preferences.hatchSpacing)) hatchSpacingInput.value = preferences.hatchSpacing;
  if (Number.isFinite(preferences.plotWidth)) plotWidthInput.value = preferences.plotWidth;
  if (Number.isFinite(preferences.plotHeight)) plotHeightInput.value = preferences.plotHeight;
  if (Number.isFinite(preferences.threshold)) thresholdInput.value = preferences.threshold;
  if (Number.isFinite(preferences.edge)) edgeInput.value = preferences.edge;
  if (typeof preferences.autocontrast === "boolean") autocontrastInput.checked = preferences.autocontrast;
  if (typeof preferences.includeContours === "boolean") includeContoursInput.checked = preferences.includeContours;
  if (typeof preferences.smoothContours === "boolean") smoothContoursInput.checked = preferences.smoothContours;
}

function setControlsEnabled(enabled) {
  generateButton.disabled = !enabled;
  feedbackContours.disabled = !enabled;
  feedbackDark.disabled = !enabled;
  feedbackLight.disabled = !enabled;
}

function invalidateGcode() {
  gcodeOutput.hidden = true;
  gcodeOutput.value = "";
  downloadButton.hidden = true;
  if (state.downloadUrl) {
    URL.revokeObjectURL(state.downloadUrl);
    state.downloadUrl = null;
  }
}

function drawPathPreview(pathGroups) {
  const context = processedPreview.getContext("2d");
  const size = processedPreview.width;
  const { width: plotWidth, height: plotHeight } = plotDimensions();
  const scale = Math.min(size / plotWidth, size / plotHeight);
  const offsetX = (size - plotWidth * scale) / 2;
  const offsetY = (size - plotHeight * scale) / 2;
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

function hatchSpacingPixels() {
  const margin = Number(marginInput.value);
  const { width: plotWidth, height: plotHeight } = plotDimensions();
  const maxDrawWidth = plotWidth - 2 * margin;
  const maxDrawHeight = plotHeight - 2 * margin;
  const scale = Math.min(maxDrawWidth / state.width, maxDrawHeight / state.height);
  return Math.max(1, Math.round(Number(hatchSpacingInput.value) / scale));
}

function updatePreview() {
  if (!state.gray) return;
  state.pathGroups = [];
  invalidateGcode();
  try {
    const { width: plotWidth, height: plotHeight } = plotDimensions();
    if (!(plotWidth > 0 && plotWidth <= 220 && plotHeight > 0 && plotHeight <= 220)) {
      throw new Error("Bildgröße muss zwischen 0 und 220 mm liegen.");
    }
    let toneGray = state.gray;
    if (autocontrastInput.checked) toneGray = autoContrast(toneGray);
    const passes = Number(maxPassesInput.value);
    const masks = buildPassMasks(
      toneGray,
      Number(whiteLevelInput.value),
      Number(blackLevelInput.value),
      passes,
      Number(strengthInput.value),
    );
    const spacingPx = hatchSpacingPixels();
    const pathGroups = masks.map((mask) => hatchMask(mask, state.width, state.height, spacingPx));
    if (includeContoursInput.checked) {
      let contourGray = toneGray;
      const edgeAmount = Number(edgeInput.value) / 100;
      if (edgeAmount > 0) contourGray = sobelEnhance(contourGray, state.width, state.height, edgeAmount);
      const contourMask = thresholdImage(contourGray, Number(thresholdInput.value));
      const contourPaths = traceContours(contourMask, state.width, state.height).map((path) => {
        if (!smoothContoursInput.checked) return path;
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
    const fittedGroups = fitPathGroups(pathGroups, plotWidth, plotHeight, Number(marginInput.value), true);
    state.pathGroups = fittedGroups;
    drawPathPreview(fittedGroups);
    setControlsEnabled(true);
    setStatus("Vorschau aktualisiert. Bitte die Schraffur prüfen.");
  } catch (error) {
    state.pathGroups = [];
    setControlsEnabled(false);
    setStatus(error.message, true);
  }
}

function schedulePreview() {
  clearTimeout(state.previewTimer);
  state.previewTimer = setTimeout(updatePreview, 150);
}

function loadFile(file) {
  if (!file) return;
  setStatus("Bild wird geladen …");
  const reader = new FileReader();
  reader.onerror = () => setStatus("Datei konnte nicht gelesen werden.", true);
  reader.onload = () => {
    const image = new Image();
    image.onerror = () => setStatus("Bildformat wird nicht unterstützt. Bitte PNG oder JPG verwenden.", true);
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
        setStatus("Bild konnte nicht verarbeitet werden. Bitte PNG oder JPG verwenden.", true);
        return;
      }
      state.width = canvas.width;
      state.height = canvas.height;
      state.fileName = file.name;
      originalPreview.width = canvas.width;
      originalPreview.height = canvas.height;
      originalPreview.getContext("2d").drawImage(canvas, 0, 0);
      updatePreview();
    };
    image.src = reader.result;
  };
  reader.readAsDataURL(file);
}

function learn(type) {
  let newThreshold = Number(thresholdInput.value);
  let newEdge = Number(edgeInput.value);
  let newStrength = Number(strengthInput.value);
  if (type === "contours") {
    newEdge = clamp(newEdge + 15, 0, 100);
    newThreshold = clamp(newThreshold + 10, 1, 255);
  } else if (type === "dark") {
    newStrength = clamp(newStrength + 0.1, 0.5, 2);
  } else if (type === "light") {
    newStrength = clamp(newStrength - 0.1, 0.5, 2);
  }
  thresholdInput.value = newThreshold;
  edgeInput.value = newEdge;
  strengthInput.value = newStrength.toFixed(1);
  updateValueLabels();
  savePreferences();
  updatePreview();
  setStatus("Rückmeldung gespeichert. Ich habe die Vorschau angepasst.");
}

function generate() {
  if (state.pathGroups.length === 0) {
    setStatus("Bitte zuerst eine passende Vorschau erzeugen.", true);
    return;
  }
  try {
    const { width: plotWidth, height: plotHeight } = plotDimensions();
    const settings = {
      plotWidth,
      plotHeight,
      margin: Number(marginInput.value),
      penUp: Number(penUpInput.value),
      penDown: Number(penDownInput.value),
      feed: Number(feedInput.value),
      travelFeed: Number(travelFeedInput.value),
    };
    validateSettings(settings);
    const gcode = createGcode(state.pathGroups, settings);
    gcodeOutput.value = gcode;
    gcodeOutput.hidden = false;
    const blob = new Blob([gcode], { type: "text/plain" });
    if (state.downloadUrl) URL.revokeObjectURL(state.downloadUrl);
    state.downloadUrl = URL.createObjectURL(blob);
    downloadButton.href = state.downloadUrl;
    downloadButton.download = `${(state.fileName || "bild").replace(/\.[^.]+$/, "")}.gcode`;
    downloadButton.hidden = false;
    setStatus("G-code erstellt. Bitte heruntergeladene Datei und Plotter-Einstellungen prüfen.");
  } catch (error) {
    setStatus(error.message, true);
  }
}

function setNumericInput(input, value) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) return;
  const min = input.min === "" ? -Infinity : Number(input.min);
  const max = input.max === "" ? Infinity : Number(input.max);
  input.value = String(Math.min(max, Math.max(min, numeric)));
}

function applyAISuggestions(suggestions) {
  setNumericInput(maxPassesInput, suggestions.maxPasses);
  setNumericInput(whiteLevelInput, suggestions.whiteLevel);
  setNumericInput(blackLevelInput, suggestions.blackLevel);
  setNumericInput(strengthInput, suggestions.strength);
  setNumericInput(hatchSpacingInput, suggestions.hatchSpacing);
  setNumericInput(plotWidthInput, suggestions.plotWidth);
  setNumericInput(plotHeightInput, suggestions.plotHeight);
  setNumericInput(thresholdInput, suggestions.threshold);
  setNumericInput(edgeInput, suggestions.edge);
  if (typeof suggestions.autocontrast === "boolean") autocontrastInput.checked = suggestions.autocontrast;
  if (typeof suggestions.includeContours === "boolean") includeContoursInput.checked = suggestions.includeContours;
  if (typeof suggestions.smoothContours === "boolean") smoothContoursInput.checked = suggestions.smoothContours;
  setNumericInput(penUpInput, suggestions.penUp);
  setNumericInput(penDownInput, suggestions.penDown);
  setNumericInput(feedInput, suggestions.feed);
  setNumericInput(travelFeedInput, suggestions.travelFeed);
  setNumericInput(marginInput, suggestions.margin);
  updateValueLabels();
  savePreferences();
  updatePreview();
  aiReason.textContent = suggestions.reason || "";
}

function setMode(mode) {
  const aiMode = mode === "ai";
  aiPanel.hidden = !aiMode;
  manualModeButton.classList.toggle("active", !aiMode);
  aiModeButton.classList.toggle("active", aiMode);
  setStatus(aiMode ? "KI-Modus: Bild auswählen und Einstellungen vorschlagen." : "Manueller Modus.");
}

async function requestAISettings() {
  const file = imageInput.files[0];
  if (!file || !state.gray) {
    setStatus("Bitte zuerst ein Bild auswählen.", true);
    return;
  }
  if (!/\.(png|jpe?g)$/i.test(file.name)) {
    setStatus("Für die KI werden PNG oder JPG benötigt.", true);
    return;
  }
  aiSuggestButton.disabled = true;
  setStatus("KI analysiert das Bild …");
  try {
    const formData = new FormData();
    formData.append("image", file);
    formData.append("instruction", aiInstructionInput.value);
    const response = await fetch(`${aiApiUrl}/api/ai-settings`, {
      method: "POST",
      body: formData,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.detail || `Backend-Fehler ${response.status}`);
    applyAISuggestions(data);
    setStatus("KI-Einstellungen übernommen. Bitte Vorschau prüfen.");
  } catch (error) {
    setStatus(`KI-Fehler: ${error.message}`, true);
  } finally {
    aiSuggestButton.disabled = false;
  }
}

imageInput.addEventListener("change", () => loadFile(imageInput.files[0]));
for (const input of [
  maxPassesInput,
  whiteLevelInput,
  blackLevelInput,
  strengthInput,
  hatchSpacingInput,
  plotWidthInput,
  plotHeightInput,
  thresholdInput,
  edgeInput,
]) {
  input.addEventListener("input", () => {
    updateValueLabels();
    schedulePreview();
  });
}
for (const input of [autocontrastInput, includeContoursInput, smoothContoursInput]) {
  input.addEventListener("change", schedulePreview);
}
marginInput.addEventListener("input", schedulePreview);
for (const input of [penUpInput, penDownInput, feedInput, travelFeedInput]) {
  input.addEventListener("input", () => {
    invalidateGcode();
    setStatus("Einstellungen geändert. Bitte G-code neu erstellen.");
  });
}
generateButton.addEventListener("click", () => {
  savePreferences();
  generate();
});
feedbackContours.addEventListener("click", () => learn("contours"));
feedbackDark.addEventListener("click", () => learn("dark"));
feedbackLight.addEventListener("click", () => learn("light"));

manualModeButton.addEventListener("click", () => setMode("manual"));
aiModeButton.addEventListener("click", () => setMode("ai"));
aiSuggestButton.addEventListener("click", requestAISettings);

applyPreferences();
updateValueLabels();
