# Prompt für die Stiftplotter-App

Erstelle eine Mistral-Studio-App mit dem Namen **Ender 3 Pro Stiftplotter**. Die App wandelt Bilder in G-code für einen Ender 3 Pro v1 mit Stiftplotter um.

## Ziel

Eine Person soll ein Bild hochladen, die Plot-Einstellungen prüfen, eine Vorschau ansehen und eine `.gcode`-Datei herunterladen. Die App steuert den Drucker nicht direkt.

## Funktionen

- Upload von PNG-, JPG- und SVG-Bildern.
- Zwei Konvertierungsmodi:
  - Schwarz-Weiß-Linien über einen einstellbaren Schwellwert.
  - Graustufen/Schattierung über ditherte Schraffurlinien.
- SVG-Unterstützung für Pfade, Rechtecke, Kreise, Ellipsen, Linien, Polylines und Polygone.
- Einstellbare Plotfläche mit Standard 220 × 220 mm und maximal 220 × 220 mm.
- Einstellbare Ränder, Ursprungsposition, Stift-hoch-Z, Stift-runter-Z, Zeichenvorschub und Travel-Vorschub.
- Automatische Skalierung und Zentrierung des Bildes innerhalb der Plotfläche.
- Vertikale Spiegelung kann deaktiviert werden.
- Vorschau der Stiftwege vor dem Download.
- Download der erzeugten `.gcode`-Datei.

## G-code-Regeln

- Einheiten: `G21`, absolute Positionierung: `G90`, Vorschub pro Minute: `G94`.
- Travel-Bewegungen erfolgen ausschließlich mit gehobenem Stift.
- Der Stift wird nur während der Zeichnungsbewegungen abgesenkt.
- Keine Heizungsbefehle, keine Extruderbefehle und kein automatisches Homing.
- Alle XY-Koordinaten müssen innerhalb der konfigurierten Plotfläche bleiben.
- Stift-runter-Z muss kleiner als Stift-hoch-Z sein; der Unterschied muss mindestens 0,5 mm betragen.
- Z-Werte müssen innerhalb von 0 bis 250 mm liegen.

## Technik

- Frontend mit TanStack Start.
- Backend mit Python und FastAPI.
- Deterministische Bildverarbeitung ohne KI-Agent.
- Keine Connector, keine Secrets, keine Schedules und keine Trigger.

## Sicherheit

- Validierung aller Einstellungen und erzeugten Koordinaten.
- SVG nur als Geometrie verarbeiten; keine Skripte oder externen Ressourcen laden.
- Hinweise im Backend, dass der erste Test mit gehobenem Stift und ausgeschalteter Heizung durchgeführt werden muss.

## Akzeptanzkriterien

- PNG, JPG und SVG können verarbeitet werden.
- Beide Konvertierungsmodi sind verfügbar.
- Die Vorschau zeigt die erzeugten Stiftwege.
- Der Download enthält gültigen G-code ohne Heizungs- oder Extruderbefehle.
- Ungültige Dateien und unsichere Einstellungen werden mit verständlichen Fehlermeldungen abgelehnt.
