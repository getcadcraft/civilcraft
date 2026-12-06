---
title: Korridorvorlagen und Geländevorlagen
summary: Erstellen Sie kleine wiederverwendbare Vorlagen (Bordstein und Rinne, Gehweg, Mauer, Graben), bauen Sie daraus nach Station einen Korridor mit getrennt eingestellten linken und rechten Seiten, teilen Sie eine Trasse in mehrere Korridore und legen Sie geschichtete Materialien auf ein Gelände.
keywords: Vorlage, Vorlagen, Vorlagenbibliothek, Vorlagenerstellung, Regelquerschnitt, Teilquerschnitt, Baugruppe, Komponenten, Punktcodes, Endbedingung, Böschungsschnittpunkt, Graben, Stützmauer, Bordstein, Rinne, Gehweg, Bereiche, Stationsbereich, mehrere Korridore, links und rechts, Geländevorlage, Oberboden, Fahrbahn, Unterbau, Auflegen, Materialien, Mengen
from: be942855
---

Eine **Vorlage** ist ein kleiner Querschnitt, den Sie einmal zeichnen und wiederverwenden: Punkte mit Versätzen, Neigungen und Punktcodes sowie Komponenten mit Materialien. Ein Korridor kann nach Station aus Vorlagen gebaut werden, jede Seite mit eigenen Fahrbahnvorlagen und eigener Endbedingung, und dieselben Vorlagen können auf ein Gelände aufgelegt werden.

:::warning
Die Beispielvorlagen sind Platzhalter, mit denen Sie beginnen können. Ihre Zahlen stammen aus keiner Norm und keiner Behörde. Eine Fachperson muss jede Vorlage und jeden Wert, den Sie ihr geben, prüfen, bevor sie für einen Entwurf verwendet wird.
:::

## Die Vorlagen öffnen

Öffnen Sie {{ui:Geländemodell}} › {{ui:Mehr}} › {{ui:Korridorvorlagen…}} (auf einem Menüband: die Registerkarte {{ui:Korridore}}; oder tippen Sie {{cmd:TEMPLATES}}). Das Fenster hat drei Listen:

- **In diesem Projekt**: die Vorlagen, die die Korridore und Geländevorlagen dieses Projekts verwenden. Sie werden in der Projektdatei gespeichert.
- **{{ui:Meine Bibliothek}}**: Vorlagen, die in diesem Browser aufbewahrt und in jedem Projekt angeboten werden. Verwenden Sie {{ui:In Meiner Bibliothek speichern}} bei einer Projektvorlage, um sie zu behalten.
- **Beispiele**: zwei Fahrstreifen mit Teilquerschnitten, Bordstein und Rinne, Gehweg, Böschung, Graben, Stützmauer, Oberboden unter dem Gelände und Fahrbahn auf dem Gelände. Jede ist mit „Zur Prüfung durch eine Fachperson“ markiert.

{{ui:In diesem Projekt verwenden}} kopiert eine Vorlage aus der Bibliothek oder aus den Beispielen in das Projekt. {{ui:Vorlagen dieses Projekts exportieren}} speichert sie als Datei `.cctemplates.json`, und {{ui:Datei importieren}} liest eine solche Datei in das Projekt und in Meine Bibliothek ein. Verwenden Sie die Datei, um Vorlagen zu teilen oder auf einen anderen Computer zu bringen.

## Eine Vorlage erstellen

{{ui:Neue Vorlage}} (oder {{ui:Bearbeiten}} bei einer Projektvorlage) öffnet den Vorlageneditor. Zeichnen Sie die rechte Seite, vom Nullpunkt 0,0 der Vorlage nach außen; die linke Seite verwendet dieselbe Vorlage nach außen nach links.

1. Geben Sie ihr einen Namen und eine Art: **Fahrbahn** (die nächste Vorlage setzt an ihrem Ende an), **Endbedingung** (sie trifft auf das Gelände) oder **Geländevorlage**.
2. Fügen Sie **Werte** hinzu: benannte Zahlen wie eine Breite `w` oder eine Neigung `s`. Ein Zahlenfeld überall in der Vorlage nimmt eine Zahl oder den Namen eines Wertes an; `-t` ist der Wert `t` mit negativem Vorzeichen. Ein Korridor kann jeder Verwendung der Vorlage eigene Werte geben, sodass eine Bordsteinvorlage jede Bordsteinhöhe bedient.
3. Fügen Sie **Punkte** der Reihe nach hinzu. Jeder wird von einem früheren Punkt (oder dem Nullpunkt 0,0) aus nach seiner Bedingung gesetzt:

| Bedingung | Setzt den Punkt |
|---|---|
| Versatz mit Neigung | Einen Versatz nach außen und eine Neigung (Steigung je Lauf; −0.02 fällt 2 %) |
| Versatz und Höhenunterschied | Einen Versatz und einen Höhenunterschied |
| Gerade hinauf oder hinab | Nur einen Höhenunterschied |
| Böschung bis zum Gelände | Von seinem Punkt aus bis zum Gelände, mit dem Abtragsverhältnis, wo das Gelände höher liegt, und dem Auftragsverhältnis, wo es tiefer liegt |
| Bis zum Gelände | Einen Versatz, dann gerade hinauf oder hinab bis zum Gelände |
| Stützmauer | Eine Mauer mit der Stärke, die Sie angeben: Im Abtrag trifft ihre Oberkante das Gelände an der Straßenkante, im Auftrag läuft die Straße über sie und ihre Außenseite fällt bis zum Gelände |

   Setzen Sie den Haken bei **Oberkante** für die Punkte, durch die die fertige Oberfläche verläuft. Der letzte Oberkantenpunkt ist der Ort, an dem die nächste Vorlage auf dieser Seite beginnt. Ein **Ziel** erlaubt einem Korridor, den Punkt zu verschieben: Sein Versatz oder seine Höhe kommt aus einer Linie.
4. Fügen Sie **Komponenten** hinzu: geschlossene Formen über Punktcodes (`0` ist der Nullpunkt 0,0), jede mit Name, Material und Art. Ihre Flächen ergeben die Volumen.

Die Zeichnung folgt jeder Änderung im wahren Maßstab, und die Liste darunter sagt, was nicht stimmt (ein Punkt, der vor dem Ende auf das Gelände trifft, ein Wert, den die Vorlage nicht hat, eine Komponente ohne Fläche). {{ui:Zu diesem Projekt hinzufügen}} oder {{ui:Speichern}} behält sie, als ein Rückgängig-Schritt.

## Einen Korridor aus Vorlagen bauen

Wählen Sie eine Trasse mit einem Korridor und suchen Sie unter ihren **Eigenschaften** den Block **Korridor – nach Vorlagen**; schalten Sie {{ui:Aus Vorlagen nach Station erstellen}} ein. Der Korridor beginnt mit den Beispielen für zwei Fahrstreifen und Böschung auf beiden Seiten.

- **Bereiche.** Jeder Bereich beginnt bei einer Station und läuft bis zur Station des nächsten Bereichs. {{ui:Bereich hinzufügen}} fügt einen hinzu; ändern Sie seine Anfangsstation in seinem Feld.
- **Links und rechts getrennt.** Jede Seite jedes Bereichs hat eine eigene Liste **Fahrbahn** von der Achse nach außen und eine eigene **Endbedingung**: Böschung, Graben, Mauer oder eine beliebige Vorlage, die das Gelände trifft. Ohne Endbedingung trifft die Seite auf die Abtrags- und Auftragsböschungen des Korridors. {{ui:Von links nach rechts kopieren}} kopiert eine Seite.
- **Werte und Ziele.** Unter jeder Vorlage einer Seite ein Feld je Wert (leer = der eigene Wert der Vorlage) und für einen Punkt, der ein Ziel nimmt, die Feature-Linie oder die Linie eines anderen Korridors, die ihn verschiebt.
- **Von und Bis** begrenzen den Korridor auf einen Teil der Trasse.

Die Querschnitte, die Planlinien für jeden Punktcode, das modellierte Gelände, Absteckung und Erdarbeiten folgen alle. Die **Eigenschaften** listen das Volumen jeder Komponente je Seite und Bereich (mittlere Endflächen entlang der Achse). Überhöhung und die Randziele des Korridors werden nicht verwendet, solange der Korridor aus Vorlagen gebaut wird.

## Mehrere Korridore auf einer Trasse

Unter {{ui:Korridore auf dieser Trasse}} fügt {{ui:Korridor hinzufügen}} einen Korridor auf dem Rest der Trasse hinzu: Der erste Korridor erhält eine Endstation in der Mitte (oder behält seine eigene), und der neue beginnt dort mit dem letzten Bereich der Vorlagen des ersten. Jeder Korridor hat einen eigenen Namen, Stationsbereich, Vorlagen und Erdarbeiten. Schalten Sie einen mit seinem Kästchen {{ui:Ein}} aus. Wo sich zwei Bereiche überlappen, modelliert der spätere Korridor über den früheren.

## Geländevorlagen

Eine Geländevorlage legt die Schichten einer Vorlage von ihrem Nullpunkt 0,0 aus auf ein Gelände: Eine Schicht unter dem Nullpunkt geht ins Gelände (Oberboden zum Abtragen), eine Schicht darüber liegt auf dem Gelände (Unterbau und Fahrbahn auf einem Parkplatz). Breiten und Neigungen spielen keine Rolle, nur die Tiefe oberhalb oder unterhalb des Nullpunkts jeder Komponente.

Öffnen Sie {{ui:Geländemodell}} › {{ui:Mehr}} › {{ui:Geländevorlagen…}} (auf einem Menüband: die Registerkarte {{ui:Geländemodelle}}, Gruppe {{ui:Terrains}}; oder tippen Sie {{cmd:TERRAINTEMPLATES}}); der Block steht auch in den **Eigenschaften** des Projekts. {{ui:Geländevorlage hinzufügen}} fügt eine mit dem Oberbodenbeispiel hinzu. Für jede wählen Sie:

- die **Vorlage** (ihre Werte lassen sich für diese eine ändern),
- das **Gelände**: das Bestandsgelände oder das geplante Geländemodell,
- die **Form**, die es beschneidet: das ganze Gelände, eine Parzelle, ein Plateau oder eine geschlossene Feature-Linie. Mehrere Geländevorlagen können auf demselben Gelände unterschiedliche Formen verwenden.

Jede Schicht listet ihre Dicke, Grundfläche und ihr Volumen. Das Volumen ist die Grundfläche mal die Dicke, wobei die Dicke senkrecht nach unten gemessen wird; die Fläche wird auf einem Raster gemessen, und die aufgelegte (geneigte) Fläche wird ebenfalls angegeben. Die Formen werden im Plan auf der Layer C-TOPO-TMPL gezeichnet. Die Schichten werden in den Querschnitten, in einem freien Schnitt und in der 3D-Ansicht gezeichnet ([Einen Schnitt durch das Modell legen](topic:model-cut)). Geländevorlagen ändern das geplante Geländemodell nicht, aber die Unterseite ihrer Schichten ist Teil der Sohlfläche, auf die Abtrag und Auftrag gemessen werden (siehe [Probenlinien und Querschnitte](topic:sections)): Eine 0,5 ft dicke Oberbodenschicht auf einem Plateau nimmt 0,5 ft von der Auftragstiefe des Plateaus aus dessen Volumen, sowohl in der Querschnittstabelle als auch in den Erdarbeitssummen. Wählen Sie dort die Oberfläche oben, um nur bis zur Oberkante des Entwurfs zu messen.

## Materialien und Mengen

Der Block {{ui:Erdarbeiten}} des Projekts listet **Materialien aus Vorlagen**: jede Korridorkomponente und jede Schicht einer Geländevorlage mit ihrem Volumen. {{ui:An TakeoffCraft senden}} schreibt sie nach Abtrag und Auftrag in die Mengendatei, je ein Posten, in Kubikyard (Fuß-Projekte) oder Kubikmeter.

## Dateien

Vorlagen, Bereiche, die zusätzlichen Korridore und die Geländevorlagen werden in der Projektdatei gespeichert. Ein Projekt, das keines davon nutzt, wird genau wie zuvor gespeichert, und ältere CivilCraft-Versionen öffnen ein Projekt, das sie nutzt (sie ignorieren die Vorlagen und bauen den eigenen Regelquerschnitt des Korridors).
