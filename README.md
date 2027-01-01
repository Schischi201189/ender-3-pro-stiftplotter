# Ender 3 Pro Stiftplotter

## Web-App: Ein Knopf

Die Web-App hat keine Einstellungen-Anzeige und keine Modus-Umschaltung:

1. Bild auswählen.
2. **Automatisch G-code erstellen** drücken.
3. Vorschau prüfen und G-code herunterladen.

Die App verwendet ein KI-Backend nur, wenn es erreichbar ist. Andernfalls werden sichere Standardwerte verwendet. Der Fallback verwendet für alle Bilder denselben Linienabstand von **0,8 mm**. Bei komplexen Fotos werden zusätzliche Konturen deaktiviert; die Anzahl der Schichten bleibt bildabhängig. Es wird kein lokales KI-Modell heruntergeladen oder gestartet.

### Lokal starten

```bash
cd web-app
python -m http.server 8000
```

Danach `http://localhost:8000` im Browser öffnen.

### KI-Backend

Für echte KI-Einstellungen wird ein erreichbares Backend benötigt:

```bash
pip install -r backend/requirements.txt
uvicorn backend.main:app --host 127.0.0.1 --port 8001
```

`MISTRAL_API_KEY` muss serverseitig als Secret oder Umgebungsvariable gesetzt sein. Die Backend-URL wird in `web-app/config.js` unter `aiApiUrl` eingetragen. Ein kostenloser öffentlicher KI-Server wird nicht garantiert; ohne Backend verwendet die App Standardwerte.

Für Open-Source über Ollama siehe `backend/README.md`.

## Pydroid 3 auf Android

Das eigenständige Python-Skript liegt in `pydroid/`:

```bash
cd pydroid
pip install -r requirements.txt
python image_to_gcode.py /sdcard/Download/bild.png /sdcard/Download/bild.gcode --mode lines
```

## Sicherheit

- Ersten G-code mit gehobenem Stift und ausgeschalteter Heizung testen.
- Homing und Nullpunkt manuell und sicher einstellen.
- Vorschau, Stiftpositionen und Vorschübe vor dem Plot prüfen.

## Tests

```bash
python -m unittest backend.test_main -v
cd web-app && npm test
cd ../pydroid && python -m unittest discover -s tests -v
```
