---
title: Vom Umstieg aus anderer Tiefbau-Software
summary: Wie vertraute Tiefbau-Arbeitsabläufe auf CivilCraft abgebildet werden und welche Unterschiede erfahrene Anwender in der ersten Stunde stolpern lassen.
keywords: Umstieg, migrieren, vertraut, Unterschiede, Arbeitsablauf, Befehle, Zuordnung, Cogo, Korridor, Geländemodellierung, Leitungsnetz, Stile, Befehlszeile
from: 90bbcab0
---

Wenn Sie Civil 3D verwendet haben, kennen Sie die Ideen von CivilCraft bereits: Punkte und Punktgruppen, TIN-Geländemodelle mit Bruchkanten und Begrenzungen, Trassen über PIs, Längsschnitte über PVIs, Regelquerschnitte, die zu Korridoren überstrichen werden, Modellierung bis zur Böschung, Freispiegel-Leitungsnetze, LandXML. Anders ist fast alles drumherum: Es gibt keine Zeichnungsdatei, keine Befehlszeile (außer Sie wählen die Menüart {{ui:Klassisches Zeichnen}}), keine Stile, keinen Prospector und keine Einstellungsdialoge. CivilCraft ist ein kleines, fokussiertes Werkzeug im Browser, und in dieser Version leistet es nur einen Bruchteil dessen, was ein vollständiges Tiefbaupaket kann. Diese Seite ordnet Ihr Wissen dem zu, was hier vorhanden ist.

:::tip
Wenn Ihnen das Menüband von Civil 3D gefällt, wählen Sie die Menüart {{ui:Tiefbau-Menüband}} unter {{ui:Einstellungen}} › {{ui:CivilCraft}} › {{ui:Menüs, Tasten und Maus}}: die Registerkarten Start, Geometrie, Geländemodelle, Grundstück, Korridore, Entwässerung und Versorgung, Ändern, Geolokalisierung, Ansicht und Ausgabe (Geländewerkzeuge unter Geländemodelle, Plateaus und Bruchkanten unter Grundstück, Korridore sowie Straßen- und Schienenwerkzeuge unter Korridore, Rohre, Becken und Leitungsabschnitte unter Entwässerung und Versorgung). Die mittlere Taste verschiebt, und {{key:Shift}} mit der mittleren Taste umkreist die 3D-Ansicht. Wenn Sie Befehle tippen, fügt {{ui:Klassisches Zeichnen}} eine Befehlszeile hinzu (ALIGNMENT, PAD, PROFILE, ZOOM …). Siehe [Menüs, Tasten und Maus](topic:menus-keys-and-mouse).
:::

## Arbeitsablauf-Zuordnung

| Was Sie tun wollen | Vertraute Vorgehensweise | In CivilCraft |
|---|---|---|
| Vermessungspunkte einlesen | Punkte mit einem Punktdateiformat importieren | {{ui:Öffnen}}, danach die Spaltenreihenfolge unter **Punkte importieren** prüfen ([Vermessungspunkte importieren](topic:import-points)) |
| Punkte sortieren | Punktgruppen, Beschreibungsschlüssel | Automatische Gruppen nach dem ersten Wort der Beschreibung; keine Beschreibungsschlüssel |
| Einen Punkt bearbeiten | Punkteditor, Griffe | Anklicken und in den Eigenschaften eingeben oder ziehen ([Einen Vermessungspunkt bearbeiten](topic:edit-points)) |
| Bestandsgelände aufbauen | Geländemodell erstellen, Punktgruppen als Daten hinzufügen | Automatisch: Das Geländemodell wird neu gebaut, wann immer sich seine Eingaben ändern |
| Bruchkanten hinzufügen | Bruchkanten aus Polylinien oder Feature-Linien hinzufügen | Eine Punktgruppe auf {{ui:Bruchkante}} setzen oder Punkte mit dem Werkzeug {{ui:Bruchkante}} anklicken ({{key:B}}) |
| Das Geländemodell begrenzen | Äußere Begrenzung, Begrenzung ausblenden, maximale Dreieckslänge | {{ui:Grenze}} ({{key:O}}, nur außen) und **Längste äußere Kante** |
| Höhenlinien anzeigen | Geländemodellstil | **Anzeige** im linken Feld: Intervall, Haupthöhenlinien, Beschriftungen, Bänder, Gefällepfeile |
| Eine Achse anlegen | Werkzeuge zur Trassierung, Einstellungen für Bögen und Übergangsbögen | {{ui:Trasse}} ({{key:A}}): PIs anklicken, {{key:Enter}}; Radien und Übergangslängen in der PI-Tabelle |
| Eine Längsschnittansicht erstellen | Assistent für Längsschnittansichten, Bänder | {{ui:Längsschnitt}} ({{key:R}}): eine Längsschnittansicht unter dem Plan, immer eingepasst |
| Das Gefälle planen | Werkzeuge für das Längsprofil | {{ui:Vom Gelände aus beginnen}}, {{ui:PVIs hinzufügen}} ({{key:I}}), PVIs ziehen, **Ausrundung L** eintippen |
| Eine Straße bauen | Regelquerschnitt, Teilquerschnitte, Korridor, Ziele, Bereiche | Unter der Trasse **Regelquerschnitt entlang des Entwurfslängsschnitts überstreichen** ankreuzen; ein Fahrstreifen, Bankett und Böschung je Seite oder jede Seite aus Teilen (Rinne, Bordstein, Gehweg …) |
| Ein Plateau modellieren | Feature-Linien, Modellierungsgruppen, Modellierungskriterien | {{ui:Plateau}} ({{key:G}}): ein ebenes Plateau mit Abtrags- und Auftragsböschungen bis zur Böschungsschnittlinie |
| Erdmassen berechnen | Volumen-Geländemodelle, Volumen-Dashboard | **Erdarbeiten** im rechten Feld, Rastermethode, aktualisiert sich live |
| Regen- oder Schmutzwasserkanal anlegen | Leitungsnetz mit Teileliste und Regeln | {{ui:Rohre}} ({{key:P}}): Bauwerke flussabwärts anklicken; drei Regeln, die Sie festlegen; automatische Sohlen |
| Austausch mit anderen | LandXML-Import und -Export | {{ui:Öffnen}} einer LandXML-Datei; {{ui:LandXML}} zum Exportieren ([LandXML austauschen](topic:landxml)) |
| Linienwerk an CAD senden | Export nach DWG | {{ui:DWG}} (Format 2000 bis 2018) oder {{ui:DXF}} (R12) |
| Plotten | Layouts, Ansichtsfenster, Blattsätze | {{ui:PDF}}: ein Querformat-Blatt des Plans in einem gewählten Maßstab; Lage- und Längsschnittblätter sowie Querprofilblätter als PDF |
| Arbeit zwischen Dateien teilen | Datenverknüpfungen, Referenzen | Nicht verfügbar: ein Projekt pro Datei |
| Rückgängig | Rückgängig | {{key:Mod+Z}} und {{key:Mod+Y}}, 200 Schritte; Anzeigeeinstellungen sind keine Rückgängig-Schritte |

## Unterschiede, über die Menschen stolpern

**Es gibt keine Befehlszeile**, außer Sie wählen die Menüart {{ui:Klassisches Zeichnen}}. Werkzeuge sind Symbolleisten-Schaltflächen und einzelne Buchstaben: {{key:A}} Trasse, {{key:G}} Plateau, {{key:P}} Rohre, {{key:B}} Bruchkante, {{key:O}} Grenze, {{key:R}} Längsschnitt, {{key:I}} PVIs hinzufügen, {{key:V}} Wählen, {{key:F}} Einpassen. In den anderen Menüarten bewirkt das Tippen eines Befehlsnamens nichts. Siehe [Tasten und Maus](topic:keyboard).

**Enter beendet; Doppelklick ist riskant.** Klicken Sie den letzten Punkt einmal an und drücken Sie danach {{key:Enter}}. In dieser Version beendet ein Doppelklick ebenfalls, verwirft aber den Punkt, auf den Sie doppelt geklickt haben. Ein Rechtsklick beendet oder wiederholt nichts; er verschiebt nur, wenn Sie damit ziehen.

**Alles ist dynamisch, immer.** Ändern Sie eine Punktgruppe, einen Radius, einen PVI oder ein Plateau-Gefälle, und Geländemodell, Höhenlinien, Korridor, Böschungsschnittlinien und Volumen aktualisieren sich sofort. Es gibt nichts neu zu erstellen, und nichts veraltet.

**Nichts ist ein Zeichnungsobjekt.** Der Plan ist eine Ansicht des Entwurfs, keine Zeichnung, die Sie mit CAD-Befehlen bearbeiten können. Sie können keine eigenen Linien oder Texte hinzufügen, keine Layerfarbe ändern und nichts zerlegen. Exportieren Sie nach DXF und vollenden Sie die Zeichnung in einem CAD-Programm.

**Keine Stile.** Farben, Linienstärken, Beschriftungsgrößen und Layernamen sind festgelegt (siehe [Plan-Layer](topic:plan-layers)). Papier und Modell in der App-Leiste wechseln zwischen einer hellen und einer dunklen Oberfläche.

**Je eins.** Ein bestehendes Geländemodell, ein modelliertes Ergebnis, ein Leitungsnetz pro Projekt. Viele Trassen und Plateaus sind in Ordnung.

**Einheiten sind Beschriftungen.** Die Wahl von {{ui:US Feet}} oder {{ui:Meter}} rechnet nichts um. Es gibt keinen Zeichnungsmaßstab. Ein Koordinatensystem ist optional: Stellen Sie es unter {{ui:Koordinaten}} ein, dann verschiebt sich nichts; es sagt nur, was die Zahlen bedeuten (siehe [Koordinatensystem des Projekts festlegen](topic:coordinate-systems)). Fuß werden beim Schreiben nach LandXML als US-Vermessungsfuß behandelt.

**Bruchkantengruppen werden in Punktnummernfolge verbunden.** Eine Gruppe auf {{ui:Bruchkante}} wird zu einer Linie durch alle ihre Punkte, in Nummernfolge. Gemeinsame Codes (zwei Fließlinien mit dem Code „FL“) ergeben eine Zickzacklinie; zeichnen Sie diese von Hand.

**Stationen sehen gleich aus, Meter unterscheiden sich.** Fuß nutzen 100-ft-Stationen (12+34.56); Meter nutzen 1000-m-Stationen (1+234.567).

**Löschen auf dem Mac.** Die Taste mit der Beschriftung delete wirkt im Browser wie {{key:Backspace}}. Verwenden Sie Fn und Delete oder die Schaltfläche {{ui:Löschen}}, um eine Auswahl zu löschen.

**Dateien sind Downloads.** {{ui:Speichern}} lädt jedes Mal eine `.civilcraft`-Datei herunter; es gibt kein „über die geöffnete Datei speichern“. Eine Wiederherstellungskopie nicht gespeicherter Arbeit wird in diesem Browser aufbewahrt ([Nicht gespeicherte Arbeit wiederherstellen](common:recover)). Das Öffnen einer Punktdatei ersetzt die Punkte ohne Rückfrage. Siehe [Dateien öffnen, speichern und exportieren](topic:files).

**Regeln gehören Ihnen.** Die Regeln für Leitungsnetze und der Regelquerschnitt des Korridors beginnen mit Platzhaltern, die keine Norm sind. Legen Sie Ihre eigenen fest, bevor Sie einer Prüfung vertrauen.

**Volumen sind rasterbasiert.** Abtrag und Auftrag stammen aus einem feinen Raster zwischen den beiden Geländemodellen, innerhalb der Böschungsschnittlinien, ohne Auflockerung oder Verdichtung. Sie liegen nahe bei, aber nicht gleich einem TIN-zu-TIN-Volumen.

## Was fehlt

Andere Übergangsbögen als Klothoiden, Trassen, die sich entlang der Straße ändern, Plateaus mit Gefälle, Einlaufkapazität und Rückhaltung, Bauteilkataloge, Rohre im Längsschnitt, Parzellenlayouts und Grundstücksgrößen, Ausgleichung nach kleinsten Quadraten und Vermessungsdatenbanken, DWG-Import und mehr. Die vollständige Liste mit dem, was Sie heute stattdessen tun können, steht unter [Noch nicht umgesetzt](topic:not-built-yet).
