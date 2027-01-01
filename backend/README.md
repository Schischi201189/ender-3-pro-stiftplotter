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

## Open-Source-Model über Ollama

1. Installiere Ollama und lade ein Vision-Modell, zum Beispiel:

   ```bash
   ollama pull moondream
   ```

2. Starte das Backend mit:

   ```bash
   export AI_PROVIDER=ollama
   export OLLAMA_MODEL=moondream
   export OLLAMA_API_URL=http://localhost:11434/api/chat
   uvicorn backend.main:app --host 127.0.0.1 --port 8001
   ```

3. `AI_PROVIDER=mistral` bleibt der Standard. `OLLAMA_MODEL` und `OLLAMA_API_URL` sind frei wählbar.

`moondream` ist mit etwa 1,8 Mrd. Parametern und 1,7 GB eine kleine Option für Edge-Geräte. Ollama auf Android/Termux ist inoffiziell; für einen zuverlässigen Betrieb ist ein Laptop oder Server besser. Das Modell muss lokal installiert und geladen werden.

## Tests

```bash
python -m unittest backend.test_main -v
```

Die Tests verwenden eine gemockte Mistral-Antwort und benötigen keinen API-Schlüssel.

## Deployment

Für den KI-Modus wird ein Backend mit Zugriff auf `MISTRAL_API_KEY` benötigt. Die statische GitHub-Pages-Webseite allein kann den Schlüssel nicht sicher speichern. Für ein Managed Deployment werden ein geeigneter Tarif und ein Workspace-Secret benötigt.
