# KI-Backend

Das Backend stellt `/api/ai-settings` bereit. Es empfängt ein PNG- oder JPG-Bild und eine optionale Anweisung und ruft Mistral Vision serverseitig auf.

## Lokal starten

```bash
python -m venv .venv
. .venv/bin/activate
pip install -r backend/requirements.txt
```

Setze `MISTRAL_API_KEY` in deiner lokalen Umgebung als Umgebungsvariable. Optional kannst du `MISTRAL_MODEL` und `AI_CORS_ORIGINS` setzen.

```bash
uvicorn backend.main:app --host 127.0.0.1 --port 8001
```

Danach ist der Endpunkt unter `http://127.0.0.1:8001/api/ai-settings` erreichbar.

## Tests

```bash
python -m unittest backend.test_main -v
```

Die Tests verwenden eine gemockte Mistral-Antwort und benötigen keinen API-Schlüssel.

## Deployment

Für den KI-Modus wird ein Backend mit Zugriff auf `MISTRAL_API_KEY` benötigt. Die statische GitHub-Pages-Webseite allein kann den Schlüssel nicht sicher speichern. Für ein Managed Deployment werden ein geeigneter Tarif und ein Workspace-Secret benötigt.
