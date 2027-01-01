"""Bild-Bewertung fuer Stiftplotter-Eignung.

Metriken:
- Kontrast: StdAbw der Grauwert
- Helligkeit: Mittlerer Grauwert  
- Kanten-Klarheit: Verhaeltnis starker/schwacher Kanten
- Komplexitaet: Varianz der Kantenmagnitude (hoch = viele verschiedene Details)

Gibt 1-5 Sterne und empfohlene Einstellungen zurueck.
"""

import numpy as np
from PIL import Image, ImageOps


def assess_image(image_path: str) -> dict:
    with Image.open(image_path) as img:
        img = ImageOps.exif_transpose(img)
        gray = img.convert("L")
        gray.thumbnail((400, 400), Image.Resampling.LANCZOS)
        arr = np.array(gray, dtype=float)

    height, width = arr.shape

    # Kontrast
    contrast = np.std(arr)
    contrast_score = min(100, contrast * 1.2)

    # Helligkeit
    brightness = np.mean(arr)

    # Kanten mit Sobel
    sobel_x = np.array([[-1, 0, 1], [-2, 0, 2], [-1, 0, 1]])
    sobel_y = np.array([[-1, -2, -1], [0, 0, 0], [1, 2, 1]])
    padded = np.pad(arr, 1, mode="edge")
    edges_x = np.zeros_like(arr)
    edges_y = np.zeros_like(arr)
    for i in range(3):
        for j in range(3):
            edges_x += sobel_x[i, j] * padded[i:i+height, j:j+width]
            edges_y += sobel_y[i, j] * padded[i:i+height, j:j+width]
    edge_mag = np.sqrt(edges_x**2 + edges_y**2)

    # Kanten-Klarheit: starke Kanten / alle Kanten
    strong = np.sum(edge_mag > 100)
    weak = np.sum((edge_mag > 30) & (edge_mag <= 100))
    total = strong + weak
    edge_clarity = (strong / total * 100) if total > 0 else 50

    # Komplexitaet: Standardabweichung der Kantenmagnitude
    # Hoch = viele verschiedene Kantenstärken = komplexes Bild
    complexity = np.std(edge_mag)
    complexity_score = min(100, complexity * 0.5)

    # Bewertung: Start bei 5, ziehe ab bei Problemen
    rating = 5
    issues = []

    if contrast_score < 40:
        rating -= 1
        issues.append("zu wenig Kontrast")
    if brightness < 60:
        rating -= 1
        issues.append("zu dunkel")
    if brightness > 200:
        rating -= 1
        issues.append("zu hell")
    if edge_clarity < 40:
        rating -= 1
        issues.append("unklare Kanten")
    if complexity_score > 60:
        rating -= 1
        issues.append("zu komplex (viele Details)")

    rating = max(1, rating)

    recommendations = {
        5: "Perfekt fuer Stiftplotter!",
        4: "Ausgezeichnet fuer Stiftplotter!",
        3: "Geht so, einige Details gehen verloren.",
        2: "Schwer plotbar.",
        1: "Nicht empfehlenswert.",
    }

    if rating >= 4:
        settings = {"hatchSpacing": 0.2, "maxPasses": 12, "includeContours": True, "threshold": 128}
    elif rating == 3:
        settings = {"hatchSpacing": 0.3, "maxPasses": 10, "includeContours": False, "threshold": 140}
    else:
        settings = {"hatchSpacing": 0.5, "maxPasses": 8, "includeContours": False, "threshold": 160}

    return {
        "rating": rating,
        "contrast": round(contrast_score, 1),
        "brightness": round(brightness, 1),
        "edge_clarity": round(edge_clarity, 1),
        "complexity": round(complexity_score, 1),
        "recommendation": recommendations[rating],
        "issues": issues,
        "settings": settings,
    }


def assess_batch(image_paths: list[str]) -> list[dict]:
    results = []
    for path in image_paths:
        try:
            r = assess_image(path)
            r["path"] = path
            results.append(r)
        except Exception as e:
            results.append({"path": path, "error": str(e), "rating": 0})
    results.sort(key=lambda x: x.get("rating", 0), reverse=True)
    return results
