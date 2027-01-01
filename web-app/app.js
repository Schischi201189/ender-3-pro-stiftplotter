import {
  autoContrast,
  buildPassMasks,
  clamp,
  fitPaths,
  generateGcode as createGcode,
  sobelEnhance,
  toGrayscale,
  traceContours,
  validateSettings,
} from "./plotter.js";

const MAX_PASSES = 5;
const PREFERENCES_KEY = "stiftplotter.preferences.v1";
const PLOT_SIZE = 220;

const imageInput = document.getElementById("imageInput");
const thresholdInput = document.getElementById("threshold");
const thresholdValue = document.getElementById("thresholdValue");
const autocontrastInput = document.getElementById("autocontrast");
const edgeInput = document.getElementById("edge");
const edgeValue = document.getElementById("edgeValue");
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

function updateValueLabels() {
  thresholdValue.textContent = thresholdInput.value;
  edgeValue.textContent = edgeInput.value;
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
    threshold: Number(thresholdInput.value),
    edge: Number(edgeInput.value),
    autocontrast: autocontrastInput.checked,
  };
  try {
    localStorage.setItem(PREFERENCES_KEY, JSON.stringify(preferences));
  } catch {
    return;
  }
}

function applyPreferences() {
  const preferences = readPreferences();
  if (Number.isFinite(preferences.threshold)) thresholdInput.value = preferences.threshold;
  if (Number.isFinite(preferences.edge)) edgeInput.value = preferences.edge;
  if (typeof preferences.autocontrast === "boolean") autocontrastInput.checked = preferences.autocontrast;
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
  context.fillStyle = "white";
  context.fillRect(0, 0, size, size);
  context.lineWidth = 1.4;
  context.lineCap = "round";
  context.lineJoin = "round";
  pathGroups.forEach((paths, passIndex) => {
    context.strokeStyle = `rgba(0, 0, 0, ${0.28 + passIndex * 0.12})`;
    for (const path of paths) {
      context.beginPath();
      path.forEach(([x, y], index) => {
        const px = x / PLOT_SIZE * size;
        const py = size - y / PLOT_SIZE * size;
        if (index === 0) context.moveTo(px, py);
        else context.lineTo(px, py);
      });
      context.stroke();
    }
  });
}

function updatePreview() {
  if (!state.gray) return;
  state.pathGroups = [];
  invalidateGcode();
  try {
    let working = state.gray;
    if (autocontrastInput.checked) working = autoContrast(working);
    const edgeAmount = Number(edgeInput.value) / 100;
    if (edgeAmount > 0) working = sobelEnhance(working, state.width, state.height, edgeAmount);
    const masks = buildPassMasks(working, Number(thresholdInput.value), MAX_PASSES);
    const pathGroups = masks.map((mask) => {
      const paths = traceContours(mask, state.width, state.height);
      if (paths.length === 0) return [];
      return fitPaths(paths, PLOT_SIZE, PLOT_SIZE, Number(marginInput.value), true);
    });
    if (pathGroups.every((paths) => paths.length === 0)) {
      throw new Error("Keine Stiftwege erzeugt. Bild oder Einstellungen prüfen.");
    }
    state.pathGroups = pathGroups;
    drawPathPreview(pathGroups);
    setControlsEnabled(true);
    setStatus("Vorschau aktualisiert. Bitte die Stiftwege prüfen.");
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
  if (type === "contours") {
    newEdge = clamp(newEdge + 15, 0, 100);
    newThreshold = clamp(newThreshold + 10, 1, 255);
  } else if (type === "dark") {
    newThreshold = clamp(newThreshold - 15, 1, 255);
  } else if (type === "light") {
    newThreshold = clamp(newThreshold + 15, 1, 255);
  }
  thresholdInput.value = newThreshold;
  edgeInput.value = newEdge;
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
    const settings = {
      plotWidth: PLOT_SIZE,
      plotHeight: PLOT_SIZE,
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

imageInput.addEventListener("change", () => loadFile(imageInput.files[0]));
for (const input of [thresholdInput, edgeInput]) {
  input.addEventListener("input", () => {
    updateValueLabels();
    schedulePreview();
  });
}
autocontrastInput.addEventListener("change", schedulePreview);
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

applyPreferences();
updateValueLabels();
