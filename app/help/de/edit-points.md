---
title: Einen Vermessungspunkt bearbeiten
summary: Ändern Sie die Nummer, die Koordinaten, die Höhe oder die Beschreibung eines Punktes oder ziehen Sie ihn an eine neue Stelle im Plan.
keywords: Punkt bearbeiten, Punkt verschieben, Höhe ändern, umnummerieren, Punktnummer, Beschreibung, ziehen, Hochwert, Rechtswert, Punkt festlegen, Fehlmessung
from: 235d8727
---

Eine fehlerhafte Messung, eine falsche Lattenhöhe, eine falsch getippte Beschreibung: Korrigieren Sie den einen Punkt, und das Geländemodell folgt.

## Die Werte eines Punktes ändern

1. Klicken Sie mit {{ui:Wählen}} den Punkt im Plan an. **Eigenschaften** zeigt seine Nummer, seinen Rechtswert, seinen Hochwert, seine Höhe und seine Beschreibung in Feldern.
2. Geben Sie den neuen Wert ein und drücken Sie {{key:Enter}} (oder klicken Sie woanders hin). Lassen Sie **Höhe** leer für einen Punkt ohne Höhe.
3. Das Geländemodell, die Höhenlinien und alles, was darauf aufbaut, aktualisieren sich sofort.

Jede Änderung ist ein Schritt: {{key:Mod+Z}} macht sie rückgängig und {{key:Mod+Y}} stellt sie wieder her. Ein Wert, den CivilCraft nicht verwenden kann (eine Zahl, die ein anderer Punkt schon hat, Buchstaben in einer Koordinate), wird abgelehnt: Das Feld wird umrandet, und die Statusleiste sagt, warum.

**Zweiter Messwert** ist eine optionale Zahl für den Punkt (nur von der Kontur-Methode Kokriging verwendet, siehe [Höhenlinien](topic:contours)). Tippen Sie eine ein oder lassen Sie das Feld leer. Ein Punkt, der aus einem Block entstanden oder aus einer Spalte gelesen wurde, kann ebenfalls einen tragen.

Ein neuer Beschreibungscode erzeugt eine neue Punktgruppe, wie ein Import es tut (siehe [Geländemodell aufbauen](topic:build-surface)).

## Einen Punkt im Plan verschieben

1. Wählen Sie den Punkt aus (er erhält einen Ring).
2. Ziehen Sie den Ring. Die Statusleiste zeigt den Rechtswert und den Hochwert, wohin er kommt.
3. Lassen Sie los, um ihn zu verschieben; seine Höhe bleibt. Drücken Sie {{key:Esc}}, bevor Sie loslassen, um ihn zurückzusetzen.

## Bruchkanten folgen dem Punkt

Eine mit dem Werkzeug {{ui:Bruchkante}} gezeichnete Bruchkante kopiert die Punkte, durch die sie verläuft. Wenn Sie einen Punkt verschieben oder seine Höhe ändern, bewegen sich die Eckpunkte der Bruchkante auf ihm mit, im selben Schritt. Aus Beschreibungen erzeugte Bruchkantengruppen werden immer aus den Punkten neu aufgebaut.

:::note
Ein aus einer LandXML-Datei gelesenes Geländemodell behält seine eigenen Dreiecke: Punktänderungen wirken darauf erst nach {{ui:Geländemodell aus den Punkten neu erstellen}}.
:::

## Entwurfspunkte

Ein Entwurfspunkt ist ein Punkt, den Sie selbst setzen, nicht einer aus einer Vermessungsdatei. Öffnen Sie die Registerkarte **Geometrie** (im Werkzeugleisten-Layout: **Geländemodell**, **Mehr**), wählen Sie **Entwurfspunkt** und klicken Sie in den Plan: Der Klick rastet auf Vermessungs- und Entwurfspunkte, Stützpunkte und Kanten von Feature-Linien sowie Ecken von Plateaus oder Trassen ein (halten Sie {{key:Alt}} für keinen Fang). Seine Höhe ist die, die Sie in der Leiste eintippen, sonst die des Fangs (die Höhe der Feature-Linie dort oder die eigene des Punktes), sonst die des Bestandsgeländes. Die Nummer ist die nächste freie oder die nächste innerhalb des Entwurfsbereichs, den Sie in der Leiste eingeben (etwa 5000 bis 5099). Jeder Klick ist ein Rückgängig-Schritt.

Entwurfspunkte werden als rote Rauten mit ihrer Nummer, Höhe und Beschreibung gezeichnet. Sie werden bearbeitet, verschoben, gelöscht, ausgewählt, zu einem Gelände hinzugefügt, eingefangen, abgesteckt und exportiert genau wie Vermessungspunkte, und sie werden in der Projektdatei gespeichert (ein älterer Build liest sie als Vermessungspunkte). Sie werden nie zum Aufbau des Bestandsgeländes verwendet.

## Punktgruppen

**Geländemodell**, **Mehr**, **Punktgruppen...** hält benannte Gruppen von Punkten für Berichte, Exporte und Massenänderungen. Eine Gruppe entsteht über Regeln (der Beschreibungscode mit `*` und `?`, die ganze Beschreibung, Punktnummern wie `1-100, 205`, Vermessung oder Entwurf, ein Höhenbereich) sowie Listen von Punkten, die aufgenommen oder ausgeschlossen werden. Gruppen folgen den Punkten bei Änderungen. Aus einer Gruppe können Sie ihre Punkte im Plan ein- oder ausblenden, ihre Mitglieder auswählen, sie gemeinsam bearbeiten (in der Beschreibung setzen, anhängen oder Text ersetzen, die Höhe anheben oder absenken), eine Berichtstabelle öffnen, sie als CSV herunterladen, die Punkte als PNEZD exportieren oder sie einem Gelände hinzufügen. Die automatischen Gruppen nach Beschreibungscode funktionieren wie zuvor.

## Registerkarte Geometrie, Pick-Schaltflächen und die Punktschaltflächen

Auf dem Menüband hält die Registerkarte **Geometrie** die Werkzeuge, mit denen jede Fachrichtung beginnt: **Punkte** (Entwurfspunkt, Punktgruppen), **Trassen**, **Längsschnitte**, **Querprofile** und **Import und Export** (LandXML, GIS-Daten importieren, GIS-Daten exportieren). Punkte sind nicht immer Teil eines Geländemodells: Grenzpunkte, Grenzsteine, Vermessungsfestpunkte, Bestandspunkte, Hochwassermarken und temporäre Entwurfspunkte liegen alle hier.

Wählen Sie einen Punkt aus, zeigen seine Eigenschaften neben **Rechtswert**, **Hochwert** und **Höhe** eine Schaltfläche **Pick**. Drücken Sie sie und klicken Sie dann in den Plan. Der Klick rastet ein (halten Sie {{key:Alt}} für keinen Fang). Rechtswert und Hochwert übernehmen beide die eingerastete Stelle. Die Höhe übernimmt die Höhe dessen, worauf Sie eingerastet haben (ein Vermessungspunkt, ein Eckpunkt oder eine Linie an dieser Stelle), sonst das Gelände dort; die Statuszeile sagt, welches. Jeder Pick ist ein Rückgängig-Schritt.

Beim Ziehen eines Punktes im Plan rastet er ebenfalls ein, auf Punkte, Eckpunkte, Ecken und Linien, aber nie auf den Punkt selbst.

Unter den Feldern liegt eine Reihe von Schaltflächen für die Punkt-Kurzbefehle: Punkte zur Auswahl hinzufügen, Punkte aus ihr entfernen, ein Rechteck auswählen, kopieren, duplizieren, löschen und Auswahl aufheben. Hinzufügen, Entfernen und Rechteckauswahl bleiben aktiv, bis Sie die Schaltfläche erneut drücken oder {{key:Esc}} drücken; solange eine aktiv ist, tut ein einfacher Klick (oder ein einfaches Ziehen für das Rechteck) dasselbe wie {{key:Shift}}+Klick und {{key:Shift}}+Ziehen. Die Kurzbefehle funktionieren weiterhin, sobald Sie in den Plan geklickt haben: {{key:Shift}}+Klick, {{key:Shift}}+Ziehen für ein Rechteck, {{key:Mod+C}}, {{key:Mod+D}} (die Kopien folgen dem Zeiger, bis Sie klicken, um sie zu setzen), {{key:Delete}} und {{key:Esc}}.
