---
title: Eigenes Layout anordnen und Setups speichern
summary: Wählen Sie, welcher Bereich den Projektbrowser, die Eigenschaften oder den eigenen Inhalt zeigt, wo die Werkzeugpalette steht und was die Leisten enthalten. Speichern Sie es als eigenes Layout und bewahren Sie ganze Setups unter einem Namen auf, zwischen denen Sie wechseln können.
keywords: Layout, Arbeitsbereich, anordnen, anpassen, mein Layout, eigenes Layout, Bereiche, Editoren, Projektbrowser, Eigenschaften, Werkzeugpalette, Schnellleiste, Infofeld, Arbeitsumgebung, Setup, Profil, Setup speichern, Setup wechseln, Setup exportieren, Setup importieren, ccenv
from: 53e820be
---

Neben den drei eingebauten Layouts können Sie sich ein eigenes anordnen und Ihr gesamtes Setup unter einem Namen speichern, damit Sie mit einem Schritt dorthin zurückwechseln können.

## Eigenes Layout anordnen

1. Öffnen Sie {{ui:Einstellungen}} (das Zahnrad oder {{key:Mod+,}}), wählen Sie {{ui:Global}} und dann {{ui:Layout}}.
2. Wählen Sie {{ui:Eigenes Layout anordnen…}}. Der Dialog beginnt mit dem Layout, das Sie gerade verwenden.
3. Geben Sie ihm einen Namen und wählen Sie dann:
   - **Über der Zeichnung:** die Symbolleiste der App, ein Menüband oder keines von beiden; eine Titelleiste; ein Infofeld und welche Bedienelemente es enthält.
   - **Neben der Zeichnung:** die Werkzeugpalette links, rechts oder gar nicht, mit oder ohne {{ui:Eigene Werkzeuge}}; welcher Bereich die Paletten enthält, welcher oben liegt (zum Beispiel der Projektbrowser oder die Eigenschaften) und welche darunter als Registerkarten erscheinen.
   - **Der Zeichenbereich:** Ansichtsregisterkarten, eine Schnellleiste und eine Ansichtsleiste mit den Bedienelementen, die Sie ankreuzen, die Bearbeitungspalette, eine Statusleiste.
   - **Aussehen:** Größe, Schaltflächenrahmen und Registerkartenstil.
4. Wählen Sie {{ui:Dieses Layout verwenden}}. Die App wechselt sofort dorthin, und jede App mit Layouts verwendet es ebenfalls.

Es wird nur angeboten, was diese App hat. Ihr Layout steht unter {{ui:Aus Add-ons und Dateien}}. {{ui:Dieses Layout exportieren}} speichert es als Datei, die Sie einem Kollegen geben können, und die Schaltfläche zum Entfernen nimmt es weg. Die Bereiche, die es füllt, lassen sich weiterhin andocken, schweben lassen und in eigene Fenster verschieben, wie unter [Bereiche anordnen](common:arrange-panels) beschrieben.

## Die Befehlszeile nur unter der Zeichnung

Eine angedockte Befehlszeile läuft normalerweise über die volle Breite des Fensters. Eine Layoutdatei (`.ccworkspace.json`) kann mit `span` am Befehlszeilenblock festlegen, wie weit sie reicht:

```json
{ "block": "commandline", "place": "bottom", "span": "drawing" }
```

- `"drawing"` legt die angedockte Zeile (Eingabe und Verlauf) in einen Streifen nur unter der Zeichnung. Die seitlichen Bereiche, etwa Layer und Eigenschaften, laufen daneben bis zur Statusleiste hinunter.
- `"window"` ist die Voreinstellung: Die Zeile läuft über die volle Fensterbreite.

Der Wert gehört zum Layout und bleibt daher beim Neustart der App, beim Öffnen einer anderen Datei oder bei einem Update erhalten; er folgt Bereichen, die Sie in der Größe ändern, ausblenden oder gruppieren. Eine schwebende oder ausgeblendete Befehlszeile ist davon nicht betroffen. In CadCraft hat eine Befehlszeilenbreite, die Sie unter Einstellungen wählen, Vorrang vor der Breite, die das Layout vorgibt. Die übrigen Werte der Befehlszeile in der Layoutdatei (`history`, `log`, `width`, `mode`) stehen im Leitfaden zur Layoutdatei.

## Ihr Setup als Arbeitsumgebung speichern

Eine Arbeitsumgebung ist Ihr gesamtes Setup für jede App in diesem Browser: das Layout, den Menüstil und Ihre Tastenbelegung, den Stil der Symbolleiste, die Bereiche und ihre Größen sowie {{ui:Eigene Werkzeuge}}. Design und Sprache gehören nicht dazu.

- **Speichern:** Geben Sie unter {{ui:Arbeitsumgebungen}} einen Namen ein und wählen Sie {{ui:Mein Setup speichern}}. Wenn Sie unter einem vorhandenen Namen speichern, wird dieses Setup ersetzt.
- **Wechseln:** Wählen Sie in der Liste ein Setup und klicken Sie auf {{ui:Dorthin wechseln}}. Die App lädt sich mit diesem Setup neu; haben Sie nicht gespeicherte Arbeit, fragt die App zuerst, wie bei jedem Neuladen. Im Labor (Vorschau) wechselt ein Setup, das sich von Ihrem nur in den Layouts unterscheidet, sofort und ohne Neuladen. Außerdem behält ein Setup den eigenen Stil jeder App bei.
- **Teilen:** {{ui:Exportieren}} speichert das gewählte Setup als Datei `.ccenv.json`; {{ui:Setup importieren…}} fügt eines aus einer Datei hinzu. Eine Datei legt nur diese Einstellungen fest, sonst nichts.
- **Entfernen:** Wählen Sie ein Setup und klicken Sie auf {{ui:Entfernen}}.

Sie können bis zu zwölf Setups behalten.

Um ein Layout zu ändern, ohne den Dialog zu öffnen (einen Block ziehen, mit der rechten Maustaste auf ein Werkzeug klicken), siehe [Layout am Bildschirm ändern](common:layout-edit). Um zuerst die eingebauten Anordnungen auszuprobieren, siehe [das Layout mit Werkzeugpalette und Infofeld](common:layout-toolbox), [das Layout mit Menüband und Projektbrowser](common:layout-ribbon) und [das Drafting-Layout](common:layout-drafting).
