---
title: Strecken, Flächen und Neigungen messen
summary: Punkte im Plan anklicken, um die Länge und Richtung jeder Seite, die laufende Summe, die Länge entlang des Geländes, die Neigung sowie Fläche und Umfang einer geschlossenen Form zu messen – und zwischen zwei Punkten im Längsschnitt einer Freileitung.
keywords: messen, Messung, Strecke, Länge, Fläche, Umfang, Richtung, Neigung, Gefälle, Maßband, entlang des Geländes, Längsschnitt, Höhenunterschied
from: 6735cff5
---

{{ui:Messen}} liegt in der Hauptwerkzeugleiste in der Gruppe {{ui:Ansicht}} (außerdem {{ui:Geländemodell}} › {{ui:Mehr}} › {{ui:Messen}}, das Menü {{ui:Mehr}} des Arbeitsbereichs Freileitungen, oder drücken Sie {{key:M}}). Es misst, ohne dem Projekt etwas hinzuzufügen. Das Menü {{ui:Mehr}} der Gruppe {{ui:Ansicht}} enthält die [3D-Messung](topic:measure#3d-measure-between-two-points), [Station und Versatz](topic:measure#station-offset-and-elevation) und die [Beschriftungen im Plan](topic:measure#labels-on-the-plan). In den Menüband-Layouts stehen sie unter {{ui:Start}} › {{ui:Messen}}.

## Im Plan

1. Wählen Sie {{ui:Messen}} und klicken Sie dann Punkte an. Ein Klick nahe einem Vermessungspunkt übernimmt dessen Lage und Höhe.
2. Die Statusleiste zeigt die Anzahl der Punkte und die Gesamtlänge, die Länge und Richtung der letzten Seite, deren Neigung, wo das Gelände unter beiden Enden bekannt ist, und die Länge entlang des Geländes. Neben dem Zeiger stehen die Seite, die gerade gezeichnet wird, und die laufende Summe.
3. Klicken Sie den ersten Punkt noch einmal an, um die Form zu schließen: Die Statusleiste ergänzt ihre **Fläche** und ihren **Umfang**. Der nächste Klick beginnt eine neue Messung.
4. {{key:Enter}} beendet die Messung und behält ihre Werte in der Statusleiste; {{key:Backspace}} nimmt den letzten Punkt zurück; {{key:Esc}} löscht die Messung, und ein weiteres {{key:Esc}} geht zurück zu {{ui:Wählen}}.

Längen sind in der Einheit des Projekts und Flächen in der zugehörigen Flächeneinheit angegeben. Neigung und Länge entlang des Geländes beziehen sich auf das geplante Geländemodell, wo es eines gibt, sonst auf das Bestandsgelände; außerhalb des Geländemodells entfallen sie.

## Im Längsschnitt einer Freileitung

Im [Längsschnitt der Leitung](topic:overhead-line#the-line-profile) nimmt {{ui:Messen}} in der Leiste des Längsschnitts zwei Klicks und liest den Abstand in der Breite, den Höhenunterschied, die Luftlinie und die Neigung zwischen ihnen ab. Ein Klick nahe am Gelände, am Leiter oder an der Oberkante eines Trägers rastet darauf ein. Klicken Sie erneut auf {{ui:Messen}}, um aufzuhören.

## 3D-Messung zwischen zwei Punkten

1. Wählen Sie {{ui:Ansicht}} › {{ui:Mehr}} › {{ui:3D measure}} und klicken Sie dann den ersten und den zweiten Punkt an. Jeder Klick rastet ein (auf einen Vermessungspunkt, eine Ecke, einen Scheitelpunkt oder eine Linie); {{key:Alt}} schaltet das Einrasten aus, und {{key:Esc}} bricht ab.
2. Neben dem Plan öffnet sich ein kleines Fenster mit der **horizontalen Strecke**, der **Schrägstrecke**, der **Neigung** als H:1 (waagerecht je eine Einheit senkrecht), dem **Gefälle** in %, dem **Höhenunterschied** (zweiter Punkt minus erster), der Richtung sowie Hoch- und Rechtswert und Höhe beider Enden.
3. {{ui:Copy as text}} legt jeden Wert, einen pro Zeile, in die Zwischenablage, bereit zum Einfügen in einen Texteditor. {{ui:Measure again}} beginnt die nächste Messung; {{ui:Add a slope label}} behält die Neigung als Beschriftung im Plan.

Eine Höhe stammt von dem Punkt, auf den eingerastet wurde, wenn er eine hat (ein Vermessungspunkt, eine Feature-Linie); sonst aus dem geplanten Geländemodell, wo es eines gibt, sonst aus dem Bestandsgelände. Hat ein Ende keine Höhe, werden nur die waagerechten Werte angezeigt.

## Station, Versatz und Höhe

1. Wählen Sie {{ui:Ansicht}} › {{ui:Mehr}} › {{ui:Station and offset}} und klicken Sie dann die Linie an, entlang der gemessen werden soll: eine Trasse, eine Feature-Linie, eine Bruchkante, ein Plateau, eine Parzelle, einen Baukörper oder eine gespeicherte Schnittlinie.
2. Klicken Sie Punkte an. Für jeden zeigt das Fenster die Station, den Versatz (links oder rechts von der Richtung der Linie) und die Höhe, mit Hoch- und Rechtswert. Klicken Sie weiter; {{key:Esc}} beendet.
3. Eine Trasse behält ihre eigenen Stationen; jede andere Linie beginnt bei Station 0 an ihrem ersten Scheitelpunkt. {{ui:Add a label here}} behält den letzten Punkt als Beschriftung; {{ui:Pick another line}} wechselt die Linie.

## Beschriftungen im Plan

Beschriftungen sind Text im Plan. Sie werden in der Projektdatei gespeichert, lassen sich rückgängig machen und gehen in PDF-, DXF- und DWG-Exporte auf dem Layer C-ANNO-LABL.

- {{ui:Label station and offset}}: Klicken Sie eine Linie an, dann Punkte. Jede Beschriftung nennt die Station, den Versatz und, wenn angehakt, die Höhe. Bewegt sich die Linie, folgt die Beschriftung ihr; wird die Linie gelöscht, behält die Beschriftung, was sie sagte.
- {{ui:Label a point}}: Klicken Sie Punkte an. Jede Beschriftung nennt Hochwert, Rechtswert und Höhe; entfernen Sie vorher unter {{ui:Beschriftungen}} den Haken bei allem, was Sie nicht wollen (zum Beispiel nur Höhen anzeigen).
- {{ui:Label a slope}}: Klicken Sie zwei Punkte an. Die Beschriftung zeigt das Gefälle und die Neigung H:1 mit einem Pfeil bergab.

Jedes Werkzeug setzt Beschriftungen, bis Sie {{key:Esc}} drücken. Alle Klicks rasten wie bei den Zeichenwerkzeugen ein. {{ui:Ansicht}} › {{ui:Mehr}} › {{ui:Beschriftungen}} öffnet die Liste: was neue Beschriftungen zeigen, die Nachkommastellen, die Textgröße auf dem Papier und jede Beschriftung mit ihren Werten, um sie auszuschalten, einen Link, um sie anzuzeigen, und eine Schaltfläche zum Löschen.
