# Ender 3 Pro Stiftplotter

Dieses Projekt enthält drei Deliverables:

- `index.html`, `app.js`, `plotter.js` und `styles.css`: Browser-Web-App ohne Backend.
- `PROMPT.md`: wiederverwendbarer Prompt für den Aufbau der App.
- `image_to_gcode.py`: eigenständiges Python-Skript für Pydroid oder Desktop.

## Web-App

Die Web-App bietet:

- Bild-Upload von PNG-, JPG- und SVG-Dateien direkt über das Gerät.
- Automatische Umwandlung von Farbbildern in Schwarz-Weiß.
- Einstellbaren Schwellwert, automatischen Kontrast und Konturverstärkung.
- Vorschau der tatsächlich geplanten Stiftwege.
- Automatische Mehrfachzüge: helle Bereiche werden weniger oft, dunklere Bereiche öfter gezeichnet.
- Rückmeldungen „Passt so“, „Zu wenig Konturen“, „Zu dunkel“ und „Zu hell“.
- Lokales Lernen der Vorlieben im Browser für spätere Bilder.
- G-code-Erstellung erst nach positiver Vorschau und Download als `.gcode`-Datei.

Die Mehrfachzüge simulieren einen stärkeren Strich durch wiederholtes Zeichnen. Sie verändern nicht die tatsächliche Stiftdruckkraft.

### Lokal starten

Im Repository-Verzeichnis:

```bash
python -m http.server 8000
```

Danach die App im Browser unter `http://localhost:8000` öffnen. Ein lokaler Server ist wegen der JavaScript-Module nötig.

### Hosting

Nach dem Merge kann die App über GitHub Pages aus dem Branch `main` und dem Ordner `/ (root)` gehostet werden. GitHub Pages wird durch dieses Projekt nicht automatisch aktiviert.

Eine direkte OneDrive-Integration über Microsoft Graph ist nicht enthalten. Je nach Gerät kann die Datei-Auswahl des Systems auch OneDrive-Dateien anbieten.

### Lernverhalten

Die App speichert Schwellwert, automatischen Kontrast und Konturverstärkung im `localStorage` des Browsers. Negative Rückmeldungen passen diese Startwerte an; „Passt so“ speichert die aktuelle Einstellung. Es gibt keine Cloud-KI und keine Übertragung der Bilder.

## Pydroid 3 auf Android

1. Installiere Pydroid 3 auf deinem Android-Tablet.
2. Installiere die Abhängigkeiten:

   ```bash
   pip install Pillow numpy svgpathtools
   ```

3. Kopiere `image_to_gcode.py` auf das Tablet.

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
npm test
```

Python-Skript:

```bash
python -m unittest discover -s tests -v
```
