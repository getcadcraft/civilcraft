---
title: Planlayer
summary: Die festen Layernamen, Farben und Linienstärken, die CivilCraft auf dem Bildschirm, in DXF und in PDF verwendet, und welche Anzeigeeinstellung jeden steuert.
keywords: Layer, Layernamen, NCS, Farben, ACI, Linienstärken, DXF-Layer, PDF, Anzeigeeinstellungen, Linienwerk
from: fb131a75
---

Alles im Plan gehört zu einem Layer. Die Namen folgen dem üblichen Tiefbau-Muster (Fachbereich, Hauptgruppe, Untergruppe). Die Layer sind in dieser Version fest: Sie können sie nicht umbenennen, ihre Farben nicht ändern und keine eigenen hinzufügen. In DXF hat jeder Layer die gezeigte Farbnummer; in PDF mit {{ui:Layerfarben}} werden dieselben Farben verwendet, und mit {{ui:Schwarz}} druckt alles schwarz.

| Layer | Enthält | Farbe (DXF-Nummer) | Angezeigt, wenn |
|---|---|---|---|
| C-TOPO-MINR | Nebenhöhenlinien | Grau (8) | {{ui:Höhenlinien}} |
| C-TOPO-MAJR | Haupthöhenlinien | Weiß oder Schwarz (7) | {{ui:Höhenlinien}} |
| C-TOPO-TEXT | Höhenlinienbeschriftung | Weiß oder Schwarz (7) | {{ui:Höhenlinien}} und {{ui:Höhenlinienbeschriftung}} |
| C-TOPO-TINN | Dreieckskanten | Grau (8) | {{ui:Dreiecke}} |
| C-TOPO-BRKL | Bruchkanten und Begrenzung | Orange (30) | {{ui:Bruchkanten}} |
| C-TOPO-BNDY | Geländemodellrand | Weiß oder Schwarz (7) | {{ui:Geländemodellrand}} |
| C-TOPO-SLOP | Gefällepfeile | Cyan (4) | {{ui:Gefällepfeile}} |
| V-NODE | Vermessungspunkte | Grün (3) | {{ui:Punkte}} |
| V-NODE-TEXT | Punktbeschriftungen: Nummer, Höhe, Beschreibung | Grün (3) | {{ui:Punkte}} und {{ui:Punktbeschriftung}} |
| V-NODE-LINE | Linien aus Linienschlüsseln (Gruppen, die keine Bruchkanten sind) | Grün (3) | {{ui:Punkte}} |
| C-ROAD-CNTR | Trassenachsen | Rot (1) | Immer |
| C-ROAD-STAN | Stationsmarken und -beschriftungen, PC und PT | Rot (1) | Immer |
| C-ROAD-CORR | Korridorränder | Gelb (2) | Immer |
| C-ROAD-SCTN | Probenlinien (wo Querprofile geschnitten werden) | Grau (8) | Wenn die Trasse Probenlinien hat |
| C-GRAD-PADS | Plateau-Umrisse | Blau (5) | Immer |
| C-GRAD-DAYL | Abtrags- und Auftragslinien | Magenta (6) | Immer |
| C-GRAD-SLOP | Gefälllinien der Modellierung | Magenta (6) | Immer |
| C-GRAD-FEAT | Feature-Linien (3D) | Grün (3) | Immer |
| C-GRAD-CONS | Konstruktionselemente (gestrichelt, violett); werden aus Blättern und Exporten weggelassen, sofern nicht angefordert | Violett (200) | {{ui:Konstruktionselemente}} |
| C-ROAD-SWPT | Schleppkurven: Umriss, äußerste Radspuren, Name | Orange (30) | Immer |
| C-STRM-PIPE | Rohre | Blau (5) | {{ui:Rohre}} |
| C-STRM-STRC | Bauwerke | Blau (5) | {{ui:Rohre}} |
| C-STRM-TEXT | Beschriftungen von Rohren und Bauwerken | Blau (5) | {{ui:Rohre}} |
| C-STRM-PROB | Rohre und Bauwerke mit Problemen | Rot (1) | {{ui:Rohre}} |

Drei weitere Schalter unter **Anzeigen** blenden aus, was der Plan zeichnet; sie werden mit dem Projekt gespeichert: {{ui:Konstruktionselemente}}, {{ui:Text und Beschriftungen}} (jeder Name und jede Beschriftung außer den gemessenen) und {{ui:Bemaßungen}} (die gemessenen Beschriftungen: Punkthöhen, Stationen, Gefälle, Layer C-ANNO-LABL). Sie ändern den Bildschirm und die Blätter und Exporte, die daraus entstehen. Ausgeblendete Konstruktionselemente steuern weiterhin Vorlagen, Ziele und Ausschnitte.

Bruchkanten werden nur gezeichnet, solange **Geländemodell** unter **Anzeige** auf {{ui:Bestandsgelände}} steht; die Begrenzung wird mit beiden Geländemodellen gezeichnet.

## Linienstärken im PDF

| Stärke | Layer |
|---|---|
| 0,50 mm | Trassenachsen, Plateaus, Rohre, Rohre mit Problemen |
| 0,35 mm | Haupthöhenlinien, Abtrags- und Auftragslinien, Bauwerke |
| 0,25 mm | Bruchkanten |
| 0,13 mm | Nebenhöhenlinien |
| 0,09 mm | Dreieckskanten, Gefälllinien der Modellierung |
| 0,18 mm | Alles Übrige |

DXF-Dateien enthalten keine Linienstärken; legen Sie diese im CAD-Programm nach Layer fest.

## Beschriftungsgrößen

Beschriftungen sind auf dem Papier bemessen: Höhenlinienbeschriftungen 2,0 mm, Stationsbeschriftungen 1,8 mm, PC- und PT-Beschriftungen sowie Beschriftungen von Rohren und Bauwerken 1,6 mm, Punktbeschriftungen 1,5 mm. Rohrbeschriftungen nennen Name, Durchmesser und Gefälle; Bauwerksbeschriftungen nennen Name und Deckel. Auf dem Bildschirm bleiben sie beim Zoomen gleich groß. In DXF werden sie für den Maßstab skaliert, der in der Exportmeldung genannt wird; siehe [Den Plan als DXF exportieren](topic:dxf-export).

## Nicht auf einem Layer gezeigt

Höhenstufen werden nur auf dem Bildschirm unter dem Linienwerk gezeichnet. Die Längsschnittansicht ist kein Teil des Plans.
