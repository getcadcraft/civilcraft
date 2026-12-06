---
title: Noch nicht umgesetzt
summary: Was diese Version von CivilCraft noch nicht kann und was Sie stattdessen heute tun können.
keywords: fehlend, Einschränkungen, Fahrplan, nicht verfügbar, Spiralen, Verbreiterung, DWG, DXF, Einläufe, Rückhaltung, Querprofile, kommt später, Grenzen
from: cebb4395
---

CivilCraft steht noch am Anfang. Diese Seite listet auf, was die aktuelle Version nicht kann, damit Sie nicht danach suchen. Für nichts hier wird ein Termin zugesagt.

## Punkte

| Noch nicht umgesetzt | Stattdessen, heute |
|---|---|
| Eine zweite Punktdatei zur ersten hinzufügen | Die Dateien vorher in einem Texteditor oder einer Tabellenkalkulation zusammenführen |
| Eine Punkt-Textdatei exportieren | LandXML exportieren (Punkte gehen als CgPoints hinaus), den GIS-{{ui:Exportieren}} verwenden (Punkte mit den Feldern P, N, E, Z und D) oder die Punkte mit {{ui:Kopieren}} in eine Tabellenkalkulation übertragen |
| Stile für Punktbeschriftungen, Symbole je Beschreibungsschlüssel, Bögen aus Linienschlüsseln, eine Beschreibungsschlüsseldatei zum Teilen zwischen Projekten | Beschriftungen zeigen die Nummer, die Höhe und die Beschreibung oder weniger ([CivilCraft-Einstellungen](topic:settings)); die Schlüssel werden in der Projektdatei gehalten |
| Einheitenumrechnung | Die Datei vor dem Import umrechnen; **Einheiten** beschriftet nur neu |

## Geländemodelle

| Noch nicht umgesetzt | Stattdessen, heute |
|---|---|
| Mehr als ein Geländemodell aus Punkten | Ein Projekt je Geländemodell |
| Innere Begrenzungen ausblenden | **Längste äußere Kante** oder eine äußere Begrenzung verwenden |
| Eine einzelne gezeichnete Bruchkante auswählen oder bearbeiten | {{key:Mod+Z}}, oder {{ui:Gezeichnete Bruchkanten entfernen}} und neu zeichnen |
| Ein aus LandXML gelesenes Geländemodell bearbeiten (Bruchkanten, Begrenzung) | {{ui:Geländemodell aus den Punkten neu erstellen}} |
| Ein aus einem Höhenraster erstelltes Geländemodell bearbeiten | Das Raster mit anderen Einstellungen erneut importieren |
| Ein aus LandXML gelesenes Geländemodell umrechnen, wenn sich das Koordinatensystem ändert | Zuerst {{ui:Geländemodell aus den Punkten neu erstellen}} |
| Beschriftete Geländehöhen und Neigungswerte | In der Statusleiste ablesen oder das Geländemodell mit der **Neigungsanalyse** im Arbeitsbereich Landschaft nach Neigung färben ([Modellierung für die Landschaft](topic:landscape-grading#grading-checks)) |

## Trassen und Längsschnitte

| Noch nicht umgesetzt | Stattdessen, heute |
|---|---|
| Andere Übergangsbögen als Klothoiden; ein Übergangsbogen zwischen zwei Bögen (zusammengesetzte Übergänge) | Klothoiden-Übergangsbögen an den Enden eines Bogens sind verfügbar; die anderen werden beim LandXML-Import genannt und übersprungen |
| Eine PI zwischen zwei anderen einfügen | Die Trasse neu zeichnen oder die PI-Koordinaten neu eintippen |
| Trassen aus Objekten, Versätzen, Verbreiterungen | Mit PIs zeichnen |
| Ein K für eine Ausrundung eintippen | L eintippen (K wird angezeigt) |
| Kreisförmige und unsymmetrische Ausrundungen | Nur symmetrische Parabeln |
| Mehr als ein Entwurfslängsschnitt je Trasse | Eine Trasse je Variante |
| Die Längsschnittansicht zoomen; Bänder unter dem Längsschnitt | Die Längsschnittansicht passt die ganze Trasse ein; drucken Sie sie auf [Lage- und Längsschnittblättern](topic:plan-profile-sheets) |
| Querprofile in DWG oder LandXML | Querprofilblätter als PDF; {{ui:CSV}} der Flächen und Volumen |
| Probenlinien in einem Winkel oder mit unterschiedlichen Breiten entlang der Straße | Eine Breite je Seite für die ganze Trasse |

## Korridore

| Noch nicht umgesetzt | Stattdessen, heute |
|---|---|
| Mittelstreifen, Leitplanken und eine Überhöhung, die Vorlagen dreht | Als Vorlagen zeichnen ([Korridorvorlagen](topic:corridor-templates)); Vorlagen nach Station nehmen noch keine Überhöhung |
| Ein allmählicher Übergang zwischen den Vorlagen zweier Bereiche (Übergänge, Verjüngungen) | Die Vorlage an einer Station wechseln oder einem Punkt ein Breitenziel auf eine als Verjüngung gezeichnete Linie geben |
| Drehung um einen Rand, Überhöhung in LandXML | Die Überhöhung dreht sich in Kreisbögen um die Achse; eine Fahrbahn mit einem Breitenziel auf eine Feature-Linie verbreitern |
| Ziele für die Böschungen (Abtrag bis zu einer Linie oder Oberfläche), eigene Korridoroberflächen | Ziele verschieben die Fahrbahnkanten und Banketten ([Korridore](topic:corridor)); der Korridor wird in das geplante Geländemodell modelliert |
| Eckausrundungen, Abbiegespuren und Inseln, die in eine Kreuzung modelliert werden; das Ende einer Nebenstraße, das schräg an den Rand der Hauptstraße angeschnitten wird; ein Weg, der im Plan, in Länge und Fläche mit einer Straße verbunden wird | Straßen, die aufeinandertreffen, werden rechtwinklig verbunden: Der Rand der Hauptstraße wird geöffnet und die Nebenstraße an ihn angeglichen ([Wo Straßen zusammentreffen](topic:corridor#where-roads-meet-roads-pads-and-paths)); ein Weg endet im geplanten Geländemodell und in 3D am Straßenrand |
| Korridore als LandXML-Fahrbahnen; ein zweiter Korridor auf einer Trasse im IFC-Export | Das geplante Geländemodell wird exportiert |
| Geländevorlagen, die das geplante Geländemodell ändern | Sie liefern Flächen und Volumen jeder Schicht und werden in Querschnitten und in 3D gezeichnet ([Geländevorlagen](topic:corridor-templates#terrain-templates), [Einen Schnitt durch das Modell legen](topic:model-cut)) |
| Schleppkurven mit Geschwindigkeit, Reifenschlupf, Lenkzeit, Lenkanhänger oder Fahrzeugfreiraum; eine Bibliothek genormter Bemessungsfahrzeuge; eine Schleppkurve, die durch Ziehen des Fahrzeugs gezeichnet wird | Schleppkurven mit niedriger Geschwindigkeit entlang einer Feature-Linie oder Trasse, mit eigenen Fahrzeugmaßen ([Fahrzeugschleppkurven](topic:swept-paths)) |

## Erdarbeiten und Volumen

| Noch nicht umgesetzt | Stattdessen, heute |
|---|---|
| Bermen, offene Feature-Linien, die in den Entwurf modelliert werden, Modellierung zu einer Feature-Linie aus anderem Zusammenhang | Die Feature-Linie schließen ([Feature-Linien](topic:feature-lines)) oder als Bruchkante des Bestandsgeländes verwenden |
| Eine Ecke einer Feature-Linie hinzufügen oder entfernen | Die Linie neu zeichnen oder einen gestuften Versatz davon erstellen |
| Bögen in gezeichneten Bruchkanten (durch Vermessungspunkte), Spiralen in Feature-Linien | Eine Feature-Linie mit Bögen zeichnen und als Bruchkante des Bestandsgeländes verwenden |
| Modellierung auf eine Entfernung, Höhe oder eine andere Oberfläche | Nur Auslauf zum Bestandsgelände |
| Eine Plateauecke hinzufügen oder entfernen | Das Plateau löschen und neu zeichnen |
| TIN-zu-TIN-Volumen (Prisma), Wahl der Rasterzellengröße | Rastermethode; die Zellengröße wird für Sie gewählt |
| Auflockerung und Verdichtung, Oberboden, Fahrbahn- und Planumstiefen | Faktoren auf die gemeldeten Zahlen selbst anwenden |
| Kosten für Mehr- und Minderförderung, Transport zwischen verschiedenen Trassen, Entnahmestellen und Deponien auf dem Plan | Das Massenlinien-Diagramm mit Ausgleichspunkten, bewegten Volumen und mittleren Förderweiten |

## Leitungsnetze

| Noch nicht umgesetzt | Stattdessen, heute |
|---|---|
| Mehr als ein Netz je Projekt | Eigene Projekte für Regen- und Schmutzwasser |
| Wasserleitungen: Wasserqualität und Alter, regelbasierte Steuerungen, andere Ventilarten (Durchflussregelung, Drossel, Halte), Pumpen mit Leistungsangabe, Bedarf, der vom Druck abhängt, eine Darcy-Weisbach-Option, ein Rohrkatalog mit Wandstärken und Druckklassen. Der Rest der Druckleitungsnetze liegt im Labor: [Wasserleitungen](topic:water-mains) | Diese in einer Wasserverteilungssoftware prüfen; Schmutzwasser-Bemessungsabflüsse stehen in [Schmutzwasser-Bemessungsabflüsse](topic:sanitary-design) |
| Abwasserströme über die Zeit (Ganglinien, dynamische Wegführung, Speicher, Pumpen, Überläufe) | [Schmutzwasser-Bemessungsabflüsse](topic:sanitary-design) gibt den stationären Spitzenabfluss, den ein Bemessungsblatt verwendet |
| Einlaufleistung, Rinnenbreite, Wegführung im Rückhalt, Ganglinien, andere Energieverluste als ein Verlustbeiwert eines Knotens | In anderer Software prüfen; Abflüsse, Abmessungen und Gefällelinien stehen in [Regenentwässerung](topic:storm-drainage) |
| Einzugsgebiete im PDF-Plot, in DWG, DXF oder LandXML; Einzugsgebiete aus dem Geländemodell (Wasserscheiden) | Einzugsgebiete von Hand zeichnen; sie werden in der Projektdatei gespeichert |
| Rohrkataloge, nicht runde Rohre, Bauwerke, die keine aufrechten Kästen oder Zylinder sind (Kegel, Stufen, Abstufungen), eine Entwässerungskategorie in der Bibliothek | Bauwerkstypen aus Parametern ([Leitungsnetz](topic:pipe-network)); Rohre mit einem Durchmesser |
| Rohre im Längsschnitt, gekrümmte Rohre | Überdeckung und Sohlen im rechten Bereich ablesen |

## Parzellen

| Noch nicht umgesetzt | Stattdessen, heute |
|---|---|
| Parzellen nach Fläche oder Frontlänge anlegen, Parzellen aus den Linien um sie herum, Verkehrsflächen | Jede Parzelle über ihre Ecken zeichnen oder ihre Richtungen eintippen |
| Bogentabellen und Linientabellen im Plan; von Hand verschobene Beschriftungen | Jeder Abschnitt ist entlang seiner selbst beschriftet |
| Parzellen in LandXML | Parzellen werden in der Projektdatei gespeichert und gehen in PDF, DWG und DXF |

## Polygonzüge

| Noch nicht umgesetzt | Stattdessen, heute |
|---|---|
| Ausgleichung nach kleinsten Quadraten, Transitregel, Gewichtung von Winkeln gegen Strecken | Die Kompassregel |
| Ablenkungswinkel, Zenitwinkel und Schrägstrecken, Höhen durch trigonometrisches Nivellement | Auf waagerechte Strecken und Winkel oder Richtungen reduzieren |
| Seitliche Messpunkte, Rohdatendateien von Datenerfassungsgeräten | Die Punkte als Punktdatei importieren |

## Absteckung

| Noch nicht umgesetzt | Stattdessen, heute |
|---|---|
| Versatzpfähle (Bezugspunkte hinter dem Pfahl), Böschungspfähle am Anschlagpunkt | An den Versätzen abstecken, die Sie brauchen, auch jenseits der Bankette |
| Absteckwerte direkt im eigenen Format eines Datenerfassungsgeräts übergeben | Die CSV öffnet sich in der Büro-Software der meisten Datenerfassungsgeräte |
| Leitungen, Plateaus und Parzellen abstecken | Vermessungspunkte nahe einer Trasse verwenden oder die Lagen der Parzelle |

## Dateien und Ausgabe

| Noch nicht umgesetzt | Stattdessen, heute |
|---|---|
| Text, Schraffuren und Bemaßungen aus DWG oder DXF; Papierbereich; verknüpfte Zeichnungen (Xrefs); binäres DXF | Linienwerk aus dem Modellbereich öffnet sich ([DWG- oder DXF-Zeichnung als Linienwerk öffnen](topic:open-dwg-dxf)); verknüpfte Zeichnungen einzeln öffnen |
| Mehrere Punkte gleichzeitig durch Ziehen verschieben | Ausschneiden und einfügen oder einzeln bearbeiten |
| Hochformat-Blätter, eigene Schriftfelder, Ansichtsfenster, die Sie anordnen, Lage- und Längsschnittblätter in DWG | Ein Querformat-Lageblatt je PDF oder Lage- und Längsschnittblätter entlang einer Trasse (PDF) |
| Höhenstufen und Längsschnitte plotten | Stufen nur auf dem Bildschirm; machen Sie einen Bildschirmabzug, wenn Sie sie brauchen |
| Layernamen, Farben oder Beschriftungsstile ändern | Nach dem DXF-Export im CAD-Programm ändern |
| Cloud-Speicherung und Versionsverlauf | `.civilcraft`-Dateien speichern und sichern; für gemeinsame Arbeit an einem Projekt eine Live-Sitzung in CadCraft Studio verwenden ([Ein Gelände gemeinsam live bearbeiten](topic:work-live)) |
| CadCraft Studio für iPad und iPhone sowie aus Google Play | CivilCraft im Browser des Geräts verwenden; unter Android wird CadCraft Studio aus seiner APK auf getcadcraft.com/download installiert |
| Mehrere Punkt- oder Projektdateien gleichzeitig öffnen | Eine Datei je Öffnen (GIS-Dateien, die zusammengehören, wie die Teile einer Shapefile, öffnen sich gemeinsam) |

## Landschaft

| Noch nicht umgesetzt | Stattdessen, heute |
|---|---|
| Sprinkler und Düsen der Hersteller | Allgemeine Sprinkler oder eigene aus einer Datei; Herstellerdaten kommen, sobald die Hersteller die Erlaubnis geben |
| Maximale Seitenlängen für Tropfleitungen, Durchflüsse über die Zeit, Pumpen, vermaschte Leitungsnetze | Tropfleitungsläufe bei der veröffentlichten Länge des Herstellers halten; die Prüfung braucht ein verzweigtes Netz |
| Der genaue Umriss eines konkaven Freiformobjekts; sein Volumen unter der Erde genau gemessen | Die konvexe Hülle wird modelliert, und das Volumen unter der Erde ist eine Schätzung (in den Eigenschaften angegeben) |
| Pflanzen aus „Aus der Bibliothek platzieren“ in BimCraft und ModelCraft | Landschafts-IFC exportieren und in BimCraft neben dem Gebäude öffnen |
| Detaillierte Pflanzenmodelle (Blätter, Äste, Jahreszeiten) in der 3D-Ansicht; Freiformobjekte und Bewässerung in der 3D-Ansicht | Pflanzen erscheinen in 3D als einfache Formen, nach der Pflanzenliste bemessen ([Das Gelände in 3D anzeigen](topic:site-3d)); die Streuung von ModelCraft erzeugt Pflanzbilder |
| Befestigte Mauern, die ein modelliertes Niveau dahinter halten | Plattform oder Plateau senkrechte Seiten geben: Sie sind Stützmauern auf dem Gelände ([Modellierung](topic:grading)) |
| SVG-Transformationen in eigenen Symbolen; Texturen und Farben eigener GLB-Pflanzenmodelle; komprimierte GLB-Geometrie | Transformationen im Zeichenprogramm zuerst auflösen; Modelle werden in der Farbe der Pflanze gezeichnet; GLB ohne Komprimierung exportieren ([Pflanzengrafiken](topic:plant-graphics)) |
| Eigene Pflanzenliste im Bibliothekskonto (in der App bearbeitet) | Die eigene Liste des Projekts in der Pflanzentabelle bearbeiten und als Pflanzendatei speichern |
| Die Werkzeuge des Landschaftsarbeitsbereichs für Assistenten ohne Fenster (der Dateiserver und die Befehlszeile) | Sie arbeiten, wenn das CivilCraft-Fenster offen ist ([Einen KI-Assistenten mit Ihrem Gelände arbeiten lassen](topic:assistants)) |

## Freileitungen

| Noch nicht umgesetzt | Stattdessen, heute |
|---|---|
| Die Norm eines Landes eingebaut (Lastfälle, Abstände, Faktoren) | Die Werte Ihrer Norm in {{ui:Lastfälle und Grenzwerte…}} eintragen und mit Ihrer Bibliothek als Paket speichern und teilen ([Pakete](topic:sag-and-tension#packs-rules-and-a-library-for-a-country)) |
| Der seitliche Abstand eines Leiters zur Baumkrone oder einer Mauer neben der Leitung | Der senkrechte Abstand über Pflanzen und Mauern, die die Leitung quert ([Prüfungen der Freileitung](topic:power-line-checks#clearances)) |
| Leiterkriechen und Dehnung eines neuen Leiters | Beides über die Temperaturen in der Seiltabelle berücksichtigen |
| Thermische Belastbarkeit von Erdkabeln (Strombelastbarkeit aus der Verlegung) | Die Strombelastbarkeit Ihres Lieferanten am Kabelelement eintragen |
| Kurzschluss-, Schutz- und Erdungsstudien | Ein eigenes Elektroprogramm verwenden; CivilCraft liefert die Längen und Kabel des Netzes |
| Gittermasten, die Stab für Stab bemessen werden, und Abspannanker im Boden | Träger werden nach ihrer Nennlast geprüft; Abspannungen nach ihrer Nennlast |
| Eine `.DON`-Studiendatei, geprüft in dem Programm, das sie liest | Dort prüfen; senden Sie uns eine Probe, damit wir gegen eine echte Datei testen können |
| Freileitungen in der 3D-Ansicht und in IFC | Der Plan, der Längsschnitt der Leitung, die Blätter und GIS-Ebenen |
| Die Freileitungs-Werkzeuge für Assistenten ohne Fenster | Sie arbeiten, wenn das CivilCraft-Fenster offen ist ([Einen KI-Assistenten mit Ihrem Gelände arbeiten lassen](topic:assistants)) |

## Gebäudemassen

| Noch nicht umgesetzt | Stattdessen, heute |
|---|---|
| Eine Bibliothek von Bebauungsplänen oder die Regeln einer Stadt | Die Grenzen aus Ihrer eigenen Satzung eintippen ([Bebauungsgrenzen](topic:zoning-limits)) |
| Himmelslicht an den Wänden (Fassadentageslicht), Wind | [Sonnenstunden](topic:sun-hours) zählt nur direkte Sonne |
| Schatten von Bäumen, Pflanzen oder allem, was nicht als Masse gezeichnet ist | Nachbargebäude als Massen zeichnen |
| Dachformen an Massen | Massen mit flachem Dach |
| Öffnungen, Dächer und Wandtypen, wenn eine Masse in BimCraft weiterentwickelt wird | BimCraft baut dort einfache Außenwände auf jeder Ebene und eine Decke; das Übrige dort ergänzen |

## GIS und Koordinatensysteme

| Noch nicht umgesetzt | Stattdessen, heute |
|---|---|
| File Geodatabase; KML-Stile, Symbole, Bodenüberlagerungen und Netzwerkverknüpfungen | Zuerst in GeoPackage, Shapefile oder GeoJSON umwandeln; KML-Markierungen werden ohne ihre Stile gelesen |
| GIS-Objekte oder ihre Attribute bearbeiten | In einem GIS-Programm bearbeiten und erneut importieren. Das Analysefeld erzeugt neue Ebenen (Puffer, Überlagerung, Verknüpfung, Auswahl) und fügt Flächen- und Längenfelder hinzu, bearbeitet aber kein Objekt an Ort und Stelle |
| Netzwerk- und Rasteranalyse, Puffer mit flachen oder eckigen Enden und einseitige Puffer, Zeilen hinzufügen oder löschen und den Typ eines Feldes in der Attributtabelle ändern, eigene Klassenfarben, eine Stilllegende in Plots | Mit Auswahl Objekte wählen und daraus eine Ebene machen; flache Enden werden nicht angeboten. Färben nach Attribut und die Attributtabelle sind vorhanden: siehe [Eine Ebene nach einem Attribut gestalten](topic:gis-symbology) und [Mit der Attributtabelle einer Ebene arbeiten](topic:gis-table) |
| Beschriftungsstile (Größe, Platzierung) und Beschriftungen, die einander ausweichen | Beschriftungen haben eine feste Größe und können sich dort überlappen, wo Objekte dicht liegen |
| Vertikale Bezugssysteme und Geoidmodelle | Höhen werden so verwendet, wie die Datei sie angibt; das vertikale Bezugssystem selbst prüfen |
| Gitterverschiebungen außer NAD83 aus NAD27, nach Gebiet vorgeschlagen (OSTN15; NTv2 für andere Bezugssysteme funktioniert, wenn Sie die Datei hinzufügen), mehrere Gitter gleichzeitig, vertikale Gitter | Die Gitterdatei für Ihr Bezugssystem selbst hinzufügen; ein Gitter je Projekt |
| Kartenebenen in DXF- oder 3D-Exporten | Kartenebenen gehen in den PDF-Plot und neben die DWG als Bild |
| Kartenserver, die eine Anmeldung, einen Schlüssel oder ein Token brauchen | Öffentliche Dienste verwenden oder eine georeferenzierte Bilddatei |
| Schreiben von LAS- oder LAZ-Dateien aus einem Geländemodell, dem Höhenraster oder den LiDAR-Werkzeugen | Geländemodelle als GeoTIFF-Höhenraster exportieren. Das Zusatzmodul [Punktwolken](topic:point-clouds) schreibt eine bereinigte Wolke als LAS 1.4 oder LAZ |
| LiDAR-Intensität, Farbe und Rückläufe; Höhenraster mit mehreren Bändern; Gitter- oder LiDAR-Dateien über 200 MB | LiDAR wird nur nach Klasse gefiltert, Raster verwenden ihr erstes Band; große Dateien vorher in Kacheln schneiden |

## Eingabe

| Noch nicht umgesetzt | Stattdessen, heute |
|---|---|
| Auswahlrechteck durch Berührung (es braucht {{key:Shift}}) | Jeden Vermessungspunkt lange drücken, um ihn hinzuzufügen |
| Eingetippte Koordinaten oder Strecken beim Zeichnen | Grob zeichnen, dann genaue PI-Koordinaten in der PI-Tabelle der Trasse eintippen |
| Koordinaten für Plateauecken und Bauwerke eintippen | Ihre Griffe ziehen; für Genauigkeit hineinzoomen und E und N in der Statusleiste beobachten |
| Einrasten auf Objekte (außer Vermessungspunkten für Bruchkanten) | Hineinzoomen und die Statusleiste beobachten |

## 3D-Ansicht

| Noch nicht umgesetzt | Stattdessen, heute |
|---|---|
| Zeichnen oder Bearbeiten in der 3D-Ansicht | Im Plan zeichnen und bearbeiten; die 3D-Ansicht folgt jeder Änderung |
| Feature-Linien eines Korridors oder GIS-Objekte durch Anklicken in 3D auswählen | Im Plan anklicken |
| Die überhöhte Ansicht oder in Fuß exportieren | Exporte sind im wahren Maßstab in Metern; siehe [Das Gelände in 3D exportieren](topic:export-3d) |
| Beschriftungen in GLB- oder OBJ-Exporten, Beschriftungsgrößen und -stile in 3D | Beschriftungen erscheinen nur in der 3D-Ansicht, in einer Größe; siehe [Das Gelände in 3D anzeigen](topic:site-3d) |
| Texturen aus Fotos, Aufzeichnen einer Fahrt als Video, Schatten von außerhalb des Geländes, Sonnenstunden in der 3D-Ansicht | Kartenebenen auf die Geländemodelle gelegt; Fahrt und Sonnenstand zu einer Zeit; [Sonnenstunden](topic:sun-hours) für einen Tag oder eine Jahreszeit im Plan |
