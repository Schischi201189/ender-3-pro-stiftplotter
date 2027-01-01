# Prompt für die Ein-Knopf-Stiftplotter-Web-App

Erstelle eine Browser-Web-App mit dem Namen **Ender 3 Pro Stiftplotter**. Die App hat bewusst keine Einstellungen-Anzeige und keine Modus-Umschaltung.

## Ablauf

1. Der Benutzer wählt ein PNG-, JPG- oder SVG-Bild aus.
2. Der Benutzer drückt genau einen Button: **Automatisch G-code erstellen**.
3. Die App zeigt Original und Vorschau.
4. Die App erzeugt G-code und startet den Download.

## KI und Fallback

- Die App verwendet ein konfiguriertes KI-Backend nur, wenn es erreichbar ist.
- Das Backend akzeptiert PNG oder JPG und gibt empirische Einstellungen als JSON zurück.
- Die KI kann Schraffur, Bildgröße, Konturen, Stiftpositionen, Vorschübe und Rand vorschlagen.
- Der Benutzer kann optional eine Anweisung mitgeben; in der Ein-Knopf-Version ist sie leer.
- Wenn das Backend nicht erreichbar ist oder die Datei kein PNG/JPG ist, verwendet die App sichere, bildabhängige Standardwerte. Bei komplexen Fotos werden weniger Durchgänge, ein größerer Linienabstand und keine zusätzlichen Konturen verwendet.
- Es wird kein lokales KI-Modell heruntergeladen oder gestartet.
- `MISTRAL_API_KEY` wird ausschließlich serverseitig verwendet und nicht im Browser oder Repository gespeichert.

## G-code-Regeln

- `G21`, `G90`, `G94`.
- Travel nur mit gehobenem Stift.
- Keine Heizungs-, Extruder- oder Homing-Befehle.
- XY innerhalb der konfigurierten Plotfläche, maximal 220 × 220 mm.
- Stift-runter-Z kleiner als Stift-hoch-Z, Unterschied mindestens 0,5 mm.
- Z-Werte innerhalb 0 bis 250 mm.

## Akzeptanzkriterien

- Ein Button erzeugt Vorschau und G-code.
- Keine Einstellungen-Anzeige und keine Modus-Umschaltung.
- Bei nicht erreichendem Backend wird mit sicheren Standardwerten fortgefahren.
- Der Download enthält gültigen G-code ohne Heizungs- oder Extruderbefehle.
