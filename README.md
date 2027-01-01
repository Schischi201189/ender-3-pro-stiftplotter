# Ender 3 Pro Stiftplotter

Dieses Projekt enthält zwei Deliverables:

- `PROMPT.md`: wiederverwendbarer Prompt für den Aufbau einer Mistral-Studio-App.
- `image_to_gcode.py`: eigenständiges Python-Skript für die Umwandlung von PNG-, JPG- und SVG-Bildern in G-code für einen Ender 3 Pro v1 mit Stiftplotter.

## Pydroid 3 auf Android

1. Installiere Pydroid 3 auf deinem Android-Tablet.
2. Installiere die Abhängigkeiten in Pydroid:

   ```bash
   pip install Pillow numpy svgpathtools
   ```

   Alternativ kannst du `requirements.txt` hochladen und ausführen:

   ```bash
   pip install -r requirements.txt
   ```

3. Kopiere `image_to_gcode.py` auf das Tablet.

## Verwendung

Schwarz-Weiß-Linien aus einem PNG-Bild:

```bash
python image_to_gcode.py /sdcard/Download/bild.png /sdcard/Download/bild.gcode --mode lines
```

Graustufen/Schattierung aus einem JPG-Bild:

```bash
python image_to_gcode.py /sdcard/Download/bild.jpg /sdcard/Download/bild.gcode --mode gray --hatch-spacing 1
```

SVG-Bild mit Vorschau:

```bash
python image_to_gcode.py /sdcard/Download/bild.svg /sdcard/Download/bild.gcode --preview /sdcard/Download/vorschau.png
```

Die erzeugte `.gcode`-Datei kann über die übliche Drucker- oder SD-Karten-Schnittstelle auf den Ender 3 Pro v1 übertragen werden. Das Skript sendet sie nicht selbst an den Drucker.

## Wichtige Einstellungen

| Einstellung | Standard | Bedeutung |
| --- | --- | --- |
| `--width`, `--height` | 220, 220 | Maximale Plotfläche in mm |
| `--margin` | 5 | Rand um das Bild in mm |
| `--origin-x`, `--origin-y` | 0, 0 | Ursprung der Plotfläche in Maschinekoordinaten |
| `--pen-up` | 10 | Z-Position mit gehobenem Stift |
| `--pen-down` | 0 | Z-Position mit abgesenktem Stift |
| `--feed` | 1500 | Zeichenvorschub in mm/min |
| `--travel-feed` | 3000 | Travel-Vorschub in mm/min |
| `--threshold` | 128 | Schwellwert für den Linienmodus |
| `--hatch-spacing` | 1 | Abstand der Schraffurlinien in mm |
| `--no-flip-y` | aus | Deaktiviert die vertikale Spiegelung |

Miss die tatsächlichen Z-Positionen deines Stiftplotters und passe `--pen-up` und `--pen-down` an. Die Standardwerte sind nur Ausgangspunkt.

## Sicherheit

- Teste den ersten G-code mit gehobenem Stift und ausgeschalteter Heizung.
- Homing und Nullpunkt müssen vor dem Plot manuell und sicher eingestellt werden.
- Halte Hände und lose Gegenstände aus dem Bewegungbereich.
- Prüfe die Vorschau und die erzeugten Koordinaten vor dem ersten Plot.

## Tests

```bash
python -m unittest discover -s tests -v
```
