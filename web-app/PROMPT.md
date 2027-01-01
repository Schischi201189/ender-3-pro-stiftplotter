# Prompt für die Stiftplotter-Web-App

Erstelle eine Browser-Web-App mit dem Namen **Ender 3 Pro Stiftplotter**. Die App wandelt Farbbilder in G-code für einen Ender 3 Pro v1 mit Stiftplotter um.

## Ziel

Eine Person lädt ein Bild hoch, prüft die automatisch erzeugte Schraffur und bewertet sie. Erst nach positiver Rückmeldung wird G-code erstellt und zum Download angeboten. Die App steuert den Drucker nicht direkt.

## Automatische Schraffur

- Upload von PNG-, JPG- und SVG-Bildern direkt über das Gerät.
- Automatische Umwandlung von Farbbildern in Graustufen.
- Komplett weiße Pixel bleiben ohne Linie. Alle anderen Pixel erhalten mindestens einen Grund-Schraffurdurchgang.
- `whiteLevel` bestimmt, ab welchem Grauwert eine Pixel als weiß gilt. Standard: `255`.
- `blackLevel` bestimmt, ab welchem Grauwert die maximale Anzahl von Durchgängen erreicht ist. Standard: `0`.
- Zwischen diesen Grenzen wird die Dunkelheit in `maxPasses` Abstufungen umgewandelt.
- `maxPasses` ist von 2 bis 20 einstellbar; Standard: `16`.
- `strength` verändert die Dunklungskurve von 0,5 bis 2,0; Standard: `1,0`.
- Für jeden Grauwert gilt:
  - Grauwert ≥ `whiteLevel`: 0 Durchgänge.
  - Grauwert ≤ `blackLevel`: `maxPasses` Durchgänge.
  - Dazwischen: mindestens 1 Durchgang, höchstens `maxPasses`; die Zahl steigt mit zunehmender Dunkelheit.
- Jede Ebene erzeugt horizontale Schraffurlinien innerhalb ihrer Maske.
- Höhere Ebenen sind Teilmengen der niedrigeren Ebenen. Dunklere Bereiche werden daher in weiteren Durchgängen über dieselben Linien gezeichnet und werden dunkler.
- `hatchSpacing` steuert den Linienabstand in mm.
- Bildbreite und Bildhöhe sind in der Web-App einstellbar, maximal 220 × 220 mm.
- Alle Schraffurebenen und optionalen Konturen werden mit einer gemeinsamen Skalierung und Zentrierung transformiert, damit sich die Durchgänge exakt überlagern.
- Konturen können optional mitgeplotet werden und besitzen separate Einstellungen für Schwellwert und Konturverstärkung.
- Geschlossene Konturen werden standardmäßig mit einer Rundungsglättung versehen, damit runde Formen nicht eckig aussehen. Die Glättung kann in der Web-App deaktiviert werden.

## Vorschau und Feedback

- Die Vorschau zeigt die tatsächlich geplanten Schraffurlinien einschließlich der weiteren Dunklungsdurchgänge und optional der Konturen.
- Rückmeldungsbuttons:
  - „Passt so – G-code erstellen“.
  - „Zu wenig Konturen“.
  - „Zu dunkel“.
  - „Zu hell“.
- Einfaches lokales Lernen:
  - Bewertungen und Einstellungen werden im `localStorage` des Browsers gespeichert.
  - Negative Rückmeldungen passen die Startwerte für die nächste Vorschau an.
  - Die gespeicherten Werte werden für spätere Bilder wiederverwendet.
  - Keine Cloud-KI und keine Bildübertragung.
- G-code-Erstellung erst nach positiver Vorschau.
- Download der erzeugten `.gcode`-Datei.

## KI-Modus

- Die App besitzt zwei Modi: **Manuell** und **KI-automatisch**.
- Der Manual-Modus bleibt vollständig lokal und unverändert nutzbar.
- Der KI-Modus sendet ein PNG- oder JPG-Bild an ein Python-Backend.
- Das Backend ruft Mistral Vision serverseitig auf und erhält ein JSON-Objekt mit empfohlenen Einstellungen.
- Das Backend unterstützt zusätzlich Ollama/Open-Source-Vision-Modelle über `AI_PROVIDER=ollama`.
- Die KI kann Schraffur-Ebenen, Weiß-/Schwarz-Grenzen, Stärke, Linienabstand, Bildgröße, Kontur-Einstellungen, Stiftpositionen, Vorschübe und Rand vorschlagen.
- Die Person kann eine optionale Anweisung mitgeben, die Vorschläge übernehmen oder anschließend manuell anpassen.
- `MISTRAL_API_KEY` wird ausschließlich serverseitig als Secret/Umgebungsvariable verwendet und niemals im Browser oder Repository gespeichert.
- Externe Bildübertragung erfolgt nur im KI-Modus; der Manual-Modus bleibt lokal.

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
- Hinweis, dass wiederholte Durchgänge die tatsächliche Stiftdruckkraft nicht verändern, sondern den Strich durch mehr Linien optisch abdunkeln.

## Akzeptanzkriterien

- Komplett weiße Bildbereiche bleiben ohne Stiftlinie.
- Alle anderen Bildbereiche erhalten mindestens eine Grund-Schraffur.
- Dunklere Bereiche werden automatisch in weiteren Durchgängen abgedunkelt.
- Anzahl der Abstufungen, Weiß-/Schwarz-Grenzen, Stärke und Linienabstand sind einstellbar.
- Die Vorschau zeigt die tatsächlichen Schraffurlinien.
- Die App speichert Bewertungen und Einstellungen lokal und nutzt sie für spätere Bilder.
- G-code wird erst nach positiver Rückmeldung erstellt.
- Der Download enthält gültigen G-code ohne Heizungs- oder Extruderbefehle.
- Ungültige Dateien und unsichere Einstellungen werden mit verständlichen Fehlermeldungen abgelehnt.
