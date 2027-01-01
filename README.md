# Ender 3 Pro Stiftplotter

## Struktur

- `web-app/`: Browser-Web-App mit `index.html`, `app.js`, `plotter.js`, `styles.css`, Tests und `PROMPT.md`.
- `pydroid/`: Python-Skript `image_to_gcode.py`, Abhängigkeiten und Tests für Pydroid oder Desktop.

## Web-App

Die Web-App bietet:

- Bild-Upload von PNG-, JPG- und SVG-Dateien direkt über das Gerät.
- Automatische Umwandlung von Farbbildern in Schwarz-Weiß.
- Einstellbaren Schwellwert, automatischen Kontrast und Konturverstärkung.
- Vorschau der tatsächlich geplanten Stiftwege.
- Automatische Schraffurebenen: komplett weiße Pixel bleiben ohne Linie; alle anderen Pixel erhalten eine Grund-Schraffur.
- Dunklere Bereiche werden in weiteren Durchgängen über dieselben Linien gezeichnet und werden dadurch dunkler.
- Einstellbare Abstufungen (2–20, Standard 16), Weiß-/Schwarz-Grenzen, Stärke und Linienabstand.
- Einstellbare Bildbreite und Bildhöhe in der Web-App, maximal 220 × 220 mm.
- Optionales Mitplotten der Konturen.
- Geschlossene Konturen werden standardmäßig geglättet, damit runde Formen nicht eckig aussehen.
- Rückmeldungen „Passt so“, „Zu wenig Konturen“, „Zu dunkel“ und „Zu hell“.
- Lokales Lernen der Vorlieben im Browser für spätere Bilder.
- G-code-Erstellung erst nach positiver Vorschau und Download als `.gcode`-Datei.
- Zwei Modi: **Manuell** und **KI-automatisch** mit Mistral Vision und optionaler Benutzeranweisung.

Die Mehrfachzüge simulieren einen stärkeren Strich durch wiederholtes Zeichnen. Sie verändern nicht die tatsächliche Stiftdruckkraft.

### Lokal starten

```bash
cd web-app
python -m http.server 8000
```

Danach die App im Browser unter `http://localhost:8000` öffnen. Ein lokaler Server ist wegen der JavaScript-Module nötig; ein doppelter Klick auf `index.html` funktioniert nicht zuverlässig.

### KI-Modus

Der KI-Modus verwendet dasselbe Backend wie die lokale Entwicklung:

```bash
pip install -r backend/requirements.txt
uvicorn backend.main:app --host 127.0.0.1 --port 8001
```

Setze `MISTRAL_API_KEY` als Umgebungsvariable. Passe `aiApiUrl` in `web-app/config.js` an die Backend-Adresse an. Das Bild wird nur im KI-Modus an Mistral Vision gesendet; der Manual-Modus bleibt lokal.

Für ein Open-Source-Model kann stattdessen Ollama verwendet werden: `AI_PROVIDER=ollama` und `OLLAMA_MODEL=moondream`. Details stehen in `backend/README.md`.

### ZIP-Datei

Auf GitHub über **Code → Download ZIP** eine ZIP-Datei herunterladen, entzippen und danach im Ordner `web-app` den lokalen Server starten. Die ZIP-Datei öffnet die App nicht automatisch.

### Hosting

Nach dem Merge kann die App über GitHub Pages aus dem Branch `main` und dem Ordner `/ (root)` gehostet werden. Die Adresse würde dann unter `/web-app/` liegen. GitHub Pages wird nicht automatisch aktiviert.

Eine direkte OneDrive-Integration über Microsoft Graph ist nicht enthalten. Je nach Gerät kann die Datei-Auswahl des Systems auch OneDrive-Dateien anbieten.

### Lernverhalten

Die App speichert Schraffur-Ebenen, Weiß-/Schwarz-Grenzen, Stärke, Linienabstand und Kontur-Einstellungen im `localStorage` des Browsers. Negative Rückmeldungen passen diese Startwerte an; „Passt so“ speichert die aktuelle Einstellung. Es gibt keine Cloud-KI und keine Bildübertragung.

## Pydroid 3 auf Android

1. Installiere Pydroid 3 auf deinem Android-Tablet.
2. Wechsle in den Ordner `pydroid` und installiere die Abhängigkeiten:

   ```bash
   cd pydroid
   pip install -r requirements.txt
   ```

3. Starte das Skript mit den Pfaden deiner Dateien.

### Verwendung

Schwarz-Weiß-Linien:

```bash
python image_to_gcode.py /sdcard/Download/bild.png /sdcard/Download/bild.gcode --mode lines
```

Graustufen/Schattierung:

```bash
python image_to_gcode.py /sdcard/Download/bild.jpg /sdcard/Download/bild.gcode --mode gray --hatch-spacing 1
```

SVG mit Vorschau:

```bash
python image_to_gcode.py /sdcard/Download/bild.svg /sdcard/Download/bild.gcode --preview /sdcard/Download/vorschau.png
```

## Sicherheit

- Teste den ersten G-code mit gehobenem Stift und ausgeschalteter Heizung.
- Homing und Nullpunkt müssen vor dem Plot manuell und sicher eingestellt werden.
- Prüfe Vorschau, Stiftpositionen und Vorschübe vor dem ersten Plot.
- Halte Hände und lose Gegenstände aus dem Bewegungbereich.

## Tests

Web-App:

```bash
cd web-app
npm test
```

Python-Skript:

```bash
cd pydroid
python -m unittest discover -s tests -v
```

KI-Backend:

```bash
python -m unittest backend.test_main -v
```
