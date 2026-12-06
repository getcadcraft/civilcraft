---
title: Neu in 0.9 (früher)
summary: Korridor- und Geländevorlagen, Einrasten und Auswahl-Schaltflächen beim Zeichnen, GIS-Analyse mit Attributtabelle, Schatten, Solarertrag, Komfort- und Windstudien für ein Gelände, eine 3D-Rendering-Ansicht sowie die Add-ons Punktwolken und WaterWorks.
keywords: Neu in 0.9, früherer Stand, Neu, 0.9, Versionshinweise, Korridorvorlagen, Geländevorlagen, Vorlageneditor, typischer Querschnitt, mehrere Korridore, Einrasten, Fang, auswählen, verschieben, kopieren, drehen, Tangente, Rendern, 3D-Rendering, GIS-Analyse, Puffer, Überlagerung, räumliche Verknüpfung, Attributtabelle, nach Attribut gestalten, Schattenstudie, Solarertrag, UTCI, Außenkomfort, Windstudie, OpenFOAM, Punktwolken, las, laz, WaterWorks, Löschwasser, Hydrant, Wasseralter, Chlor, Bedarf, QuickInfos, Layout, Versionshinweise, Änderungsprotokoll, Änderungen, 0.8, 0.8.1, Version, neue Funktionen, Regen, Regenwasser, Überflutung, Überlauf, Erdarbeiten, Ausgleich, Abtrag und Auftrag, Transportweite, beste Route, geringste Kosten, Trasse, Rückhaltebecken, Auslauf, Absenkung, Freibord, Fortschritt, Vermessung, Drohne, Haufwerk, Adresse zum Grundstück, Parzelle, Boden, Hochwasser, Böschungsstabilität, Bishop, Setzung, Knotenpunkt, Markierung, Schilder, Sichtweite, kleinste Quadrate, Ausgleich, Polygonzug, Tagebau, Blockmodell, Funkstrecke, Fresnel, Weiche, Kreuzungsweiche, Sprachen, Probleme, Live, DWG
from: e3cdb109
---

Dies hat sich in CivilCraft 0.9 gegenüber 0.8.1 geändert. CivilCraft 0.9 ist Teil von CadCraft Studio 0.9 und seinen acht Apps. Die großen Teile sind Korridor- und Geländevorlagen, Einrasten beim Zeichnen, GIS-Analyse, Studien zur Sonne, zum Solarertrag, zu Komfort und Wind auf einem Gelände sowie zwei Add-ons: Punktwolken und WaterWorks.

## Neu

### Korridor- und Geländevorlagen

- **Korridorvorlagen.** Öffnen Sie {{ui:Geländemodell}} › {{ui:Mehr}} › {{ui:Korridorvorlagen…}} (oder geben Sie {{cmd:TEMPLATES}} ein). Eine Vorlage ist ein kleiner Querschnitt mit Komponenten, Versätzen, Neigungen, Materialien und Punktcodes. Bewahren Sie sie im Projekt, in {{ui:Meine Bibliothek}} oder als Datei `.cctemplates.json` auf. Der Vorlageneditor zeigt eine maßstabsgetreue Zeichnung und listet Probleme auf, während Sie tippen.
- **Aus Vorlagen nach Station bauen.** Wählen Sie eine Trasse und schalten Sie in ihren Eigenschaften {{ui:Aus Vorlagen nach Station erstellen}} ein. Jede Seite jedes Bereichs hat ihre eigene Fahrbahnliste und ihren eigenen Abschluss. {{ui:Korridor hinzufügen}} unter {{ui:Korridore auf dieser Trasse}} setzt mehrere Korridore auf eine Trasse.
- **Geländevorlagen.** {{ui:Geländemodell}} › {{ui:Mehr}} › {{ui:Geländevorlagen…}} (oder geben Sie {{cmd:TERRAINTEMPLATES}} ein) legt geschichtete Materialien wie Oberboden oder Befestigung und Unterbau auf ein Gelände, mit Fläche und Volumen je Schicht. Siehe [Korridorvorlagen und Geländevorlagen](topic:corridor-templates).

### Zeichnen

- **Einrasten.** Die Werkzeuge Trasse, Plateau, Parzelle, Baukörper, Feature-Linie, Messen, Grenze und Einzugsgebiet rasten auf Vermessungspunkte, PIs, Ecken, Scheitelpunkte und Bauwerke ein, mit einer Beschriftung neben der Markierung. Halten Sie {{key:Alt}} für einen freien Punkt.
- **Auswahl-Schaltflächen, Tangente sowie Verschieben, Kopieren und Drehen.** Die Ecken von Plateaus, Parzellen und Feature-Linien haben eingetippte Felder für Rechtswert und Hochwert und eine Auswahl-Schaltfläche mit Fadenkreuz. Die Eigenschaften enthalten außerdem {{ui:Tangente aus zwei Punkten}} für Trassen und {{ui:Verschieben, kopieren und drehen}} für Trassen, Plateaus, Parzellen und Feature-Linien. Siehe [Mit Einrasten und ausgewählten Ecken zeichnen, verschieben, kopieren, drehen](topic:draft-with-snaps).
- **Rendering-Ansicht in 3D.** Die Schaltfläche {{ui:Rendern}} in der Leiste der 3D-Ansicht zeichnet das Gelände mit natürlichen Farben, Himmel, Dunst und weichen Schatten. Das Modell ändert sich dabei nicht. Das Menü {{ui:Sonne}} hat jetzt die Schaltflächen {{ui:Übernehmen}} und {{ui:Schließen}}. Siehe [Das Gelände in 3D anzeigen](topic:site-3d).
- **Bereiche öffnen jeweils einen Abschnitt.** Der linke Bereich und der Bereich Eigenschaften öffnen einen Abschnitt und schließen die anderen; die Schaltflächen des Menübands Landschaft, die mehrere Werkzeuge enthalten, sind geteilte Schaltflächen.

### GIS-Analyse

- **Analysieren.** {{ui:Geländemodell}} › {{ui:Mehr}} › {{ui:Analysieren}} bietet Puffer, Überlagerung, räumliche Verknüpfung, Auswahl nach Attribut oder Form und Messen. Jedes Werkzeug erstellt eine neue Ebene in einem Rückgängig-Schritt.
- **Attributtabelle.** Das Menü mit den drei Punkten einer Ebene enthält {{ui:Attributtabelle…}} und {{ui:Nach Attribut gestalten…}}. Siehe [GIS-Ebenen analysieren](topic:gis-analysis) und [Mit der Attributtabelle einer Ebene arbeiten](topic:gis-table).

### Das Gelände: Sonne, Solar, Komfort und Wind

- **Abschnitt Umwelt.** Wählen Sie einen Baukörper: Der Abschnitt {{ui:Umwelt}} liegt unter {{ui:Sonnenstunden}} in seinen Eigenschaften. Er enthält eine Schattenstudie (Karte, Tabelle, Animation, CSV), den Solarertrag aus einer Wetterdatei für ein typisches Jahr (.epw) und den Außenkomfort (UTCI).
- **Wind, nur zur Vorprüfung.** {{ui:Windstudie ausführen}} färbt das Gelände von „sitzen“ bis „unbehaglich“ für jede Windrichtung der Wetterdatei. Sie ist nicht validiert, und das Fenster sagt es.
- **Add-on Fußgängerwind (OpenFOAM).** Aus, bis Sie es unter {{ui:Einstellungen}} › {{ui:Add-ons}} einschalten. OpenFOAM ist eine Software, die Sie selbst installieren. Siehe [Schatten, Solarertrag und Außenkomfort](topic:environment).

### Punktwolken (Add-on)

- Schalten Sie {{ui:Punktwolken}} unter {{ui:Einstellungen}} › {{ui:Add-ons}} ein; in der rechten Seitenleiste erscheint eine Registerkarte Punktwolken. Öffnen Sie eine LAS- oder LAZ-Datei, bereinigen Sie sie, sortieren Sie sie in Gelände, Vegetation und Gebäude, bauen Sie Gelände, Höhenlinien und Volumen auf und exportieren Sie LAS oder LAZ. Siehe [Punktwolken von Drohne oder Scanner](topic:point-clouds).

### WaterWorks (Add-on)

- Schalten Sie {{ui:WaterWorks}} unter {{ui:Einstellungen}} › {{ui:Add-ons}} ein; eine Registerkarte WaterWorks erscheint. Sie enthält den Bedarf der Kunden, den Löschwasserdurchfluss an jedem Hydranten, welche Hauptleitungsstörung am meisten zählt, sowie Wasseralter und Chlor, jeweils als CSV gespeichert. Siehe [WaterWorks: Bedarf, Löschwasser, Störungen und Wasseralter](topic:waterworks).

### Gemeinsam arbeiten

- In einer Live-Sitzung sehen Sie die Zeiger und Namen der anderen im Plan. Bibliothekspflanzen: CivilCraft Landschaft startet aus seiner Standardsammlung der Bibliothek, {{ui:CivilCraft Landschaft}}.

## In jeder App

- Hinweise erscheinen als Bootstrap-QuickInfos, und der Starttipp lässt sich schließen.
- Eine Registerkartenleiste eines Bereichs, die nicht passt, scrollt, statt abgeschnitten zu werden.
- Die Titel der Browser-Registerkarten lauten `<Dokument> - CivilCraft | CadCraft`.
- {{ui:Einstellungen}} hat einen Abschnitt Layout, in dem die Layouts eine Auswahlliste mit zweizeiligen Angaben sind.
- Gewichts- und Temperatureinheiten stehen unter {{ui:Einstellungen}} › {{ui:Global}} › {{ui:Einheiten}}.
- Die Sprachliste zeigt die Sprachen, für die der Build Dateien hat. Andere Sprachen als Englisch sind maschinelle Entwürfe.

## Behoben

- Die Add-ons Adresssuche und EnergyPlus-Prüfung ließen sich nicht einschalten; jetzt geht es.
- Die Hilfe sagt nun, dass das Add-on Punktwolken eine bereinigte Wolke als LAS 1.4 oder LAZ schreibt.
- Ein Klick auf den eigenen Griff des ausgewählten Objekts startet nicht mehr einen Griffziehvorgang, der einen wartenden Auswahlvorgang beendete.

## Ehrliche Grenzen

- Die Beispiel-Korridorvorlagen sind Platzhalter ohne Norm; eine Fachperson muss sie prüfen. Geländevorlagen fügen keine Oberfläche hinzu und werden nicht in 3D oder in der Querprofilansicht gezeichnet. Der zweite Korridor auf einer Trasse ist nicht im IFC-Export enthalten. Es gibt keinen Übergang zwischen zwei Vorlagen nach Station.
- Punktwolken wurden an erfundenen Dateien getestet, nicht an einer echten Drohnenvermessung. Nur LAS und LAZ werden gelesen.
- Die GIS-Analyse wurde an erfundenen Ebenen getestet.
- Schatten, Solar und Komfort sind Planungsschätzungen; der Wind ist eine nicht validierte Vorprüfung. Nichts davon ist ein Entwurfswert.
- WaterWorks ist eine Rechenhilfe, geprüft an erfundenen Netzen. Eine Wasserfachperson entscheidet, was die Zahlen wert sind.
- Andere Sprachen als Englisch sind maschinelle Entwürfe.
- Windows-Installationsprogramme sind nicht code-signiert, und das macOS-Abbild ist nicht notarisiert.

## Früher: 0.8 und 0.8.1

Dies hat sich in CivilCraft 0.8 (2026-11-01) und 0.8.1 (2026-11-02) gegenüber 0.7 geändert. Die großen neuen Teile sind Werkzeuge, die Ihre Modellierung und Ihr Gelände prüfen (Regen, Erdarbeiten, Routen, Teiche, Fortschritt), und sechs Berechnungsfenster für Gelände, Straßen, Vermessung, Bergbau, Verbindungen und Schiene.

### Neu

**Ihre Modellierung prüfen**

- **Regen simulieren.** {{ui:Regen simulieren…}} (unter {{ui:Geländemodell}}) lässt einen Sturm auf das modellierte Gelände fallen. Sie sehen, wie das Wasser von den Plateaus abläuft, in den tiefen Ecken staut und die zu kleinen Teiche überläuft. Der Lauf ist animiert und liefert die Volumen, den Spitzenabfluss und eine CSV jedes Teichs. Die Standardzelle ist grob, damit ein erster Blick schnell geht; eine feinere Zelle ist langsamer. Überlaufende Teiche erscheinen auch im Bereich Probleme.
- **Erdmassenausgleich.** {{ui:Erdmassenausgleich…}} hebt oder senkt ein Plateau, bis Abtrag gleich Auftrag ist, und zeigt die Transporttabelle zwischen ihnen.
- **Beste Route.** {{ui:Beste Route…}}: Wählen Sie einen Anfang und ein Ende, und CivilCraft findet den günstigsten Weg über das Gelände, der Ihre Gefälle- und Kurvengrenzen einhält, und erstellt daraus eine Trasse.
- **Rückhaltebecken.** {{ui:Rückhaltebecken…}} berechnet Stufe und Speicherraum aus Ihrem Gelände, nimmt Auslaufbauwerke auf (Blende, Wehr, V-Wehr, Überlauf), leitet einen Sturm durch das Becken und prüft den zurückgehaltenen Spitzenabfluss, die Absenkzeit und den Freibord.
- **Fortschritt aus Vermessungen.** {{ui:Fortschritt aus Vermessungen…}} vergleicht Drohnen- oder Scanoberflächen aus verschiedenen Terminen mit dem Gelände, wie es war, und mit dem Entwurf: prozentualer Fortschritt nach Volumen, zu tief und zu hoch ausgehobene Flächen, Haufwerke und wann die Arbeit bei diesem Tempo fertig wird (als Schätzung gekennzeichnet).

**Das Gelände kennen**

- **Adresse zum Grundstück.** {{ui:Adresse zum Grundstück…}} bringt offene Daten zu Parzelle, Gebäude, Bauordnung, Boden, Hochwasser und Gelände auf einem Grundstück zusammen. Sie können das Grundstück in der Projektdatei behalten: die eingegebene Adresse, jede Quelle mit dem Tag des Abrufs und ihrer Lizenz sowie das Ergebnis. Öffnen oder teilen Sie das Projekt erneut, und das Grundstück ist noch da, ohne dass etwas erneut abgerufen wird. Sie können es auch als Grundstücksdatei speichern oder an BimCraft senden. Siehe [Adresse zum Grundstück](topic:address-to-site).

**Gelände, Straßen, Vermessung, Bergbau, Verbindungen und Schiene**

- **Böden und Böschungen.** {{ui:Böden und Böschungen…}} zeichnet das Bodenprofil zwischen Bohrungen, die Sie eintippen. Bishops Verfahren sucht dann den kritischen Kreis auf Ihrem Gelände, mit einem Grundwasserspiegel, einer Zusatzlast und einem Erdbebenbeiwert; die Setzung eines Fundaments berücksichtigt Konsolidierung, Sofortsetzung und Zeit.
- **Knotenpunkte und Markierungen.** {{ui:Knotenpunkte und Markierungen…}} setzt Schenkel mit Bordsteinausrundungen zusammen (ein Radius je Schenkel oder Ausrundungen mit drei Mittelpunkten), die Sichtweite für die Entwurfsgeschwindigkeit, eine Prüfung der Sichtdreiecke, Fußgängerüberwege, Haltelinien, Markierungen und Schilder mit einem Schilderverzeichnis. Sie werden im Plan gezeichnet und als .dxf mit benannten Layern gespeichert.
- **Vermessungsausgleich.** {{ui:Vermessungsausgleich…}} führt einen Ausgleich nach kleinsten Quadraten für einen Polygonzug oder ein Netz durch: ausgeglichene Koordinaten, Fehlerellipsen, den Chi-Quadrat-Test und eine Markierung der Messung, die nicht passt. Freie Netze, das Schließen eines Polygonzugs nach der Kompassregel und Felddateien RW5, GSI, JobXML oder CSV sind enthalten; die ausgeglichenen Punkte speichern Sie als CSV.
- **Tagebaue.** {{ui:Tagebaue…}} verwandelt Bohrproben in ein Blockmodell und die endgültige Grube innerhalb Ihres Böschungswinkels, mit dem Abraumverhältnis, einer Tabelle je Stufe und einer Gehalts- und Tonnagekurve. Verschachtelte Gruben nach dem Erlösfaktor und ein Förderplan mit abgezinstem Cashflow sind ebenfalls enthalten.
- **Funkstrecken.** {{ui:Funkstrecken…}} prüft die Sichtverbindung über Ihr Gelände mit der Erdkrümmung, der ersten Fresnel-Zone, dem Linkbudget, der Schwundreserve und dem Ausfall durch Mehrwegeausbreitung und gibt die Masthöhe an, die die Strecke freimachen würde. Außerdem enthält es Dämpfungsbudgets für Glasfaser, Mengen für Trassen und den Wind auf einem Turm.
- **Eisenbahnweichen.** {{ui:Weichen…}} erstellt eine Weiche aus ihrer Herzstückzahl, Kreuzungsweichen zwischen parallelen Gleisen und ein Lichtraumprofil, das durch Überhöhung geneigt und in einer Kurve verbreitert wird. Eine Weiche kann an einer Station einer Trasse liegen.

Siehe [Böden, Knotenpunkte, Vermessungsausgleich, Tagebaue, Funkstrecken und Weichen](topic:soils-roads-survey-mines-links).

### In jeder App

- **Sprachen.** 54 Sprachen, davon zehn neu. Andere Sprachen als Englisch sind maschinelle Entwürfe, bis eine Muttersprachlerin oder ein Muttersprachler sie liest. Die Hilfethemen sind noch überwiegend Englisch.
- **Symbolleistenzeilen.** {{ui:Einstellungen}} › {{ui:Allgemein}} › {{ui:Symbolleistenzeilen}}: Umbrechen (wie bisher), 2 Zeilen oder 1 Zeile. Das Menüband von CivilCraft zeigt das meistgenutzte Werkzeug groß, die nächsten klein, und die übrigen hinter dem Pfeil am Gruppennamen.
- **Eingabegeräte.** Trackpad, Stift, 3D-Maus, Controller und MIDI können die Apps steuern.
- **Probleme.** Ein Bereich Probleme warnt in jeder App, mit Prüfungen, die Regelpakete lesen.
- **Live.** Eine Ansicht, wer wo in einer Live-Sitzung ist.
- **Add-ons.** Eine Liste der Add-ons, mit Beleuchtungs-Add-ons.
- **Ihre KI verbinden.** Jeder Assistent, den Sie verbinden, kann die Werkzeuge von CivilCraft bedienen. Er wird mit dem Hinweis ausgeliefert, dass das Verbinden mit einem Klick in CadCraft Studio und der gehostete Connector noch nicht fertig sind. Siehe [Einen KI-Assistenten mit Ihrem Gelände arbeiten lassen](topic:assistants).

### Behoben in 0.8.1

- **Abschnitt DWG-Klassen.** Er wurde als falscher Typ gelesen (GitHub cadcraft#5). In CivilCraft zusammen mit CadCraft, BimCraft, ModelCraft und TakeoffCraft behoben.
- **Sprache während des Betriebs wechseln.** CadCraft Studio und die gepackten Ausgaben können die Sprache zur Laufzeit wechseln. Vorher gab es sie nur auf Englisch. Noch nicht auf jeder Plattform getestet: Sagen Sie uns Bescheid, wenn sich die Sprache nicht ändert.

### Noch nicht in dieser Version

- **Dies sind Rechenhilfen.** Jedes Ergebnis in den neuen Fenstern braucht die Prüfung durch eine Fachperson. Die Festigkeiten des Bodens beginnen mit typischen Werten für die Bodengruppe, und das Fenster sagt es.
- **Regen simulieren.** Ein Lauf auf dem Beispielgelände kann im Browser bei feiner Zelle über zwei Minuten dauern. Er wurde an Handrechnungen und einem V-förmigen Einzugsgebiet geprüft, noch nicht an einem echten modellierten Gelände.
- **Adresse zum Grundstück.** Es liest offene Datendateien, die Sie mitbringen, und wurde nur an unseren eigenen Dateien getestet. Bäume sind keine Quelle. Das Abrufen von Quellen für Sie wartet auf den Datenschutzhinweis.
- **Fortschritt aus Vermessungen.** Nur an erfundenen Vermessungen getestet. Der Fortschritt auf Plänen und Markierungen (MarkupCraft) sowie der Vergleich von Scan und Modell (BimCraft) sind nicht umgesetzt.
- **Böden und Böschungen.** Nur kreisförmige Flächen: keine Keil- oder Blocksuche und kein Zugriss.
- **Knotenpunkte.** Ein Radius je Schenkel, keine Schleppkurven für Lastwagen, und sie gehen noch nicht in den Korridor ein.
- **Felddateien.** Die Leser wurden anhand öffentlicher Formatbeschreibungen geschrieben und an Dateien getestet, die wir erstellt haben. Echte Dateien von Messinstrumenten werden gebraucht.
- **Verbindungen und Schiene.** Funkstrecken: nur Freiraumdämpfung und Mehrwegeausbreitung (kein Regenschwund und keine Antennendiagramme), und keine Eisenbahnnorm: Jeder Grenzwert für die Schiene ist ein Platzhalter mit Entwurfszahlen, die keine Eisenbahnfachperson geprüft hat.
- **Windows und macOS.** 0.8 ist nicht code-signiert. Windows kann warnen, und macOS verlangt einen Rechtsklick und dann Öffnen.

Alles Übrige steht unter [Noch nicht umgesetzt](topic:not-built-yet). Zur früheren Version siehe [Neu in 0.7](topic:whats-new-0-7).
