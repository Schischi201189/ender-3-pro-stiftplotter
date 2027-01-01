# Prompt für die Stiftplotter-Web-App

Erstelle eine Browser-Web-App mit dem Namen **Ender 3 Pro Stiftplotter**. Die App wandelt Farbbilder in G-code für einen Ender 3 Pro v1 mit Stiftplotter um.

## Ziel

Eine Person lädt ein Bild hoch, prüft die automatisch erzeugte Vorschau der Stiftwege und bewertet sie. Erst nach positiver Rückmeldung wird G-code erstellt und zum Download angeboten. Die App steuert den Drucker nicht direkt.

## Funktionen

- Upload von PNG-, JPG- und SVG-Bildern direkt über das Gerät.
- Automatische Umwandlung von Farbbildern in Schwarz-Weiß.
- Einstellbarer Schwellwert, automatischer Kontrast und Konturverstärkung.
- Vorschau der tatsächlich geplanten Stiftwege statt nur der Rohbild-Konvertierung.
- Automatische Mehrfachzüge ohne manuellen Regler:
  - Helle Bereiche werden einmal gezeichnet.
  - Dunklere Bereiche werden entsprechend ihrer Dunkelheit öfter gezeichnet.
  - Die Mehrfachzüge simulieren einen stärkeren Strich, ohne die tatsächliche Stiftdruckkraft zu verändern.
- Rückmeldungsbuttons:
  - „Passt so – G-code erstellen“.
  - „Zu wenig Konturen“.
  - „Zu dunkel“.
  - „Zu hell“.
- Einfaches lokales Lernen:
  - Bewertungen werden im `localStorage` des Browsers gespeichert.
  - Negative Rückmeldungen passen Schwellwert und Konturverstärkung für die nächste Vorschau an.
  - Die gespeicherten Werte werden für spätere Bilder als Startwerte verwendet.
  - Keine Cloud-KI und keine Bildübertragung.
- G-code-Erstellung erst nach positiver Vorschau.
- Download der erzeugten `.gcode`-Datei.

## G-code-Regeln

- Einheiten: `G21`, absolute Positionierung: `G90`, Vorschub pro Minute: `G94`.
- Travel-Bewegungen erfolgen ausschließlich mit gehobenem Stift.
- Der Stift wird nur während der Zeichnungsbewegungen abgesenkt.
- Keine Heizungsbefehle, keine Extruderbefehle und kein automatisches Homing.
- Alle XY-Koordinaten müssen innerhalb der Plotfläche von maximal 220 × 220 mm bleiben.
- Stift-runter-Z muss kleiner als Stift-hoch-Z sein.
- Der Unterschied zwischen Stift hoch und runter muss mindestens 0,5 mm betragen.
- Z-Werte müssen innerhalb von 0 bis 250 mm liegen.

## Technik

- Browser-Web-App mit HTML, CSS und JavaScript.
- Kein Backend und keine Build-Abhängigkeiten erforderlich.
- Deterministische Bildverarbeitung und regelbasiertes lokales Lernen.
- Keine Connector, keine Secrets, keine Schedules und keine Trigger.

## Sicherheit

- Validierung aller Einstellungen und erzeugten Koordinaten.
- SVG nur als Geometrie verarbeiten; keine Skripte oder externen Ressourcen laden.
- Hinweise, dass der erste Test mit gehobenem Stift und ausgeschalteter Heizung durchgeführt werden muss.
- Hinweis, dass Mehrfachzüge die tatsächliche Stiftdruckkraft nicht verändern.

## Akzeptanzkriterien

- Farbbilder aus PNG und JPG werden automatisch in Schwarz-Weiß umgewandelt.
- Die Vorschau zeigt die geplanten Stiftwege einschließlich automatischer Mehrfachzüge.
- Der Benutzer kann die Vorschau mit vier klaren Rückmeldungen bewerten.
- Die App speichert die Bewertungen lokal und nutzt sie für spätere Bilder als Startwerte.
- G-code wird erst nach positiver Rückmeldung erstellt.
- Der Download enthält gültigen G-code ohne Heizungs- oder Extruderbefehle.
- Ungültige Dateien und unsichere Einstellungen werden mit verständlichen Fehlermeldungen abgelehnt.
