import base64
import json
import os
import re
import tempfile
from typing import Any

import httpx
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware

from backend.image_assessment import assess_image

app = FastAPI(title="Stiftplotter KI-Backend")
cors_origins = os.getenv(
    "AI_CORS_ORIGINS",
    "http://localhost:8000,http://127.0.0.1:8000",
).split(",")
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_methods=["POST", "OPTIONS"],
    allow_headers=["*"],
)


def clamp_number(value: Any, minimum: float, maximum: float, default: float) -> float:
    try:
        number = float(value)
    except (TypeError, ValueError):
        return default
    return min(maximum, max(minimum, number))


def as_bool(value: Any, default: bool) -> bool:
    if isinstance(value, bool):
        return value
    if isinstance(value, str):
        return value.strip().lower() in {"true", "1", "yes", "ja"}
    return default


def parse_settings(raw: str) -> dict:
    match = re.search(r"\{.*\}", raw, re.DOTALL)
    if not match:
        raise ValueError("Die KI-Antwort enthielt kein JSON.")
    data = json.loads(match.group(0))
    white_level = int(clamp_number(data.get("whiteLevel"), 1, 255, 255))
    black_level = int(clamp_number(data.get("blackLevel"), 0, 254, 0))
    if black_level >= white_level:
        black_level = white_level - 1
    plot_width = int(clamp_number(data.get("plotWidth"), 20, 220, 220))
    plot_height = int(clamp_number(data.get("plotHeight"), 20, 220, 220))
    pen_up = clamp_number(data.get("penUp"), 0.5, 250, 10)
    pen_down = clamp_number(data.get("penDown"), 0, 249.5, 0)
    if pen_down >= pen_up:
        pen_down = max(0, pen_up - 0.5)
    max_margin = max(0, min(plot_width, plot_height) / 2 - 0.1)
    margin = min(clamp_number(data.get("margin"), 0, 100, 5), max_margin)
    return {
        "maxPasses": int(clamp_number(data.get("maxPasses"), 2, 20, 16)),
        "whiteLevel": white_level,
        "blackLevel": black_level,
        "strength": clamp_number(data.get("strength"), 0.5, 2.0, 1.0),
        "hatchSpacing": clamp_number(data.get("hatchSpacing"), 0.3, 3.0, 1.0),
        "plotWidth": plot_width,
        "plotHeight": plot_height,
        "threshold": int(clamp_number(data.get("threshold"), 1, 255, 128)),
        "edge": int(clamp_number(data.get("edge"), 0, 100, 25)),
        "autocontrast": as_bool(data.get("autocontrast"), True),
        "includeContours": as_bool(data.get("includeContours"), True),
        "smoothContours": as_bool(data.get("smoothContours"), True),
        "penUp": pen_up,
        "penDown": pen_down,
        "feed": clamp_number(data.get("feed"), 1, 10000, 1500),
        "travelFeed": clamp_number(data.get("travelFeed"), 1, 20000, 3000),
        "margin": margin,
        "reason": str(data.get("reason", "")),
    }


def build_prompt(instruction: str) -> str:
    return (
        "Analysiere dieses Stiftplotter-Bild und schlage Einstellungen für eine Browser-Web-App vor. "
        "Berücksichtige die optionale Anweisung des Benutzers. Antworte ausschließlich mit einem JSON-Objekt mit den Feldern "
        "maxPasses (2-20), whiteLevel (1-255), blackLevel (0-254), strength (0.5-2.0), hatchSpacing (0.3-3.0), "
        "plotWidth (20-220), plotHeight (20-220), threshold (1-255), edge (0-100), autocontrast (boolean), "
        "includeContours (boolean), smoothContours (boolean), penUp (0.5-250), penDown (0-249.5), "
        "feed (1-10000), travelFeed (1-20000), margin (0-100) und reason (kurzer deutscher Text). "
        "Komplett weiße Pixel sollen keine Linie erhalten; alle anderen Pixel mindestens eine Grund-Schraffur. "
        f"Benutzeranweisung: {instruction or 'keine'}"
    )


def call_mistral(image_base64: str, content_type: str, instruction: str) -> str:
    api_key = os.environ.get("MISTRAL_API_KEY")
    if not api_key:
        raise RuntimeError("MISTRAL_API_KEY ist nicht gesetzt.")
    model = os.environ.get("MISTRAL_MODEL", "mistral-small-latest")
    api_url = os.environ.get("MISTRAL_API_URL", "https://api.mistral.ai/v1/chat/completions")
    prompt = build_prompt(instruction)
    payload = {
        "model": model,
        "messages": [
            {
                "role": "user",
                "content": [
                    {"type": "text", "text": prompt},
                    {
                        "type": "image_url",
                        "image_url": {"url": f"data:{content_type};base64,{image_base64}"},
                    },
                ],
            }
        ],
        "temperature": 0,
    }
    response = httpx.post(
        api_url,
        headers={"Authorization": f"Bearer {api_key}", "Content-Type": "application/json"},
        json=payload,
        timeout=60,
    )
    response.raise_for_status()
    body = response.json()
    content = body["choices"][0]["message"]["content"]
    if isinstance(content, list):
        content = " ".join(part.get("text", "") for part in content)
    return str(content)


def call_ollama(image_base64: str, content_type: str, instruction: str) -> str:
    model = os.environ.get("OLLAMA_MODEL", "moondream")
    api_url = os.environ.get("OLLAMA_API_URL", "http://localhost:11434/api/chat")
    payload = {
        "model": model,
        "messages": [{"role": "user", "content": build_prompt(instruction)}],
        "images": [image_base64],
        "stream": False,
    }
    response = httpx.post(api_url, json=payload, timeout=120)
    response.raise_for_status()
    body = response.json()
    return str(body["message"]["content"])


def call_ai(image_base64: str, content_type: str, instruction: str) -> str:
    provider = os.environ.get("AI_PROVIDER", "mistral").strip().lower()
    if provider == "ollama":
        return call_ollama(image_base64, content_type, instruction)
    if provider == "mistral":
        return call_mistral(image_base64, content_type, instruction)
    raise RuntimeError(f"Unbekannter AI_PROVIDER: {provider}")


@app.get("/api/health")
def health() -> dict:
    return {"status": "ok"}


@app.post("/api/ai-settings")
async def ai_settings(image: UploadFile = File(...), instruction: str = Form("")) -> dict:
    if image.content_type not in {"image/png", "image/jpeg"}:
        raise HTTPException(status_code=415, detail="Für die KI werden PNG oder JPG benötigt.")
    data = await image.read()
    if not data:
        raise HTTPException(status_code=400, detail="Die Bilddatei ist leer.")
    if len(data) > 10 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Das Bild ist größer als 10 MB.")
    try:
        raw = call_ai(
            base64.b64encode(data).decode("ascii"),
            image.content_type,
            instruction,
        )
        return parse_settings(raw)
    except RuntimeError as exc:
        raise HTTPException(status_code=503, detail=str(exc))
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"KI-Analyse fehlgeschlagen: {exc}")


@app.post("/api/assess")
async def assess(image: UploadFile = File(...)) -> dict:
    """Bewertet ein Bild fuer Stiftplotter-Eignung (1-5 Sterne)."""
    if image.content_type not in {"image/png", "image/jpeg"}:
        raise HTTPException(status_code=415, detail="PNG oder JPG benoetigt.")
    data = await image.read()
    if not data:
        raise HTTPException(status_code=400, detail="Bilddatei ist leer.")
    if len(data) > 10 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Bild zu gross (max 10 MB).")
    try:
        with tempfile.NamedTemporaryFile(suffix=".img", delete=False) as tmp:
            tmp.write(data)
            tmp_path = tmp.name
        result = assess_image(tmp_path)
        os.unlink(tmp_path)
        return result
    except Exception as exc:
        raise HTTPException(status_code=502, detail=f"Assessment fehlgeschlagen: {exc}")
