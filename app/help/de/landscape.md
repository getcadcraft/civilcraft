---
title: Der Arbeitsbereich Landschaft
summary: Bepflanzungspläne, Modellierung, Pflasterung, Mauern, Stufen, Bewässerung und Landschaftsblätter auf demselben Gelände, mit denselben Geländemodellen und derselben Datei wie die Tiefbauarbeit.
keywords: Landschaft, Landschaftsarchitektur, Garten, Bepflanzung, Pflanzen, Bäume, Modellierung, befestigte Flächen, Pflasterung, Bewässerung, Sprinkler, Arbeitsbereich, Geländeplanung, Landschaftsplan
from: 940068ac
---

Der Arbeitsbereich Landschaft bringt Werkzeuge für die Landschaftsplanung auf das CivilCraft-Gelände, das Sie bereits haben: dieselben Vermessungspunkte, dasselbe Bestandsgelände, dasselbe geplante Geländemodell und dieselbe Projektdatei.

## Öffnen

Wählen Sie {{ui:Geländemodell}} › {{ui:Mehr}} › {{ui:Arbeitsbereich Landschaft}}. Die Werkzeugleiste zeigt dann eine Auswahl **{{ui:Arbeitsbereich}}** und eine Gruppe **Landschaft**, und die Gruppen Geländemodell, Planung und GIS treten zur Seite, um Platz zu machen. Wählen Sie unter **{{ui:Arbeitsbereich}}** die Option **Tiefbau**, um zurückzukehren. Die Auswahl Arbeitsbereich steht nach Datei, Bearbeiten und Ansicht; in einem Layout mit Werkzeugzeilen, einem Werkzeugkasten oder Werkzeugsätzen ist sie eine Gruppe von Schaltflächen, die immer da ist. CivilCraft merkt sich den Arbeitsbereich, den Sie zuletzt auf diesem Computer verwendet haben.

Das linke Feld erhält oben drei neue Abschnitte:

- **Pflanzen**: die Pflanzenliste, zum Suchen und zum Auswählen dessen, was Sie setzen. Siehe [Die Pflanzenliste](topic:plant-list).
- **Modellierungsprüfungen**: Neigungsanalyse, Fließpfeile und Staunässe. Siehe [Modellierung für die Landschaft](topic:landscape-grading).
- **Bewässerung**: die Sprinkler und Leitungen, die Sie als Nächstes setzen, die Einstellungen der Wasserversorgung. Siehe [Bewässerung](topic:irrigation).

## Was in der Gruppe Landschaft ist

| Werkzeug | Was es tut | Thema |
|---|---|---|
| **{{ui:Pflanze}}**, **{{ui:Beet}}**, **{{ui:Hecke}}** | Einzelne Pflanzen, Pflanzbeete, die mit dem Pflanzabstand gefüllt werden, Hecken entlang einer Linie | [Bepflanzung](topic:planting) |
| **{{ui:Modellieren}}** | Plattformen, Bermen, Mulden, Modellierungsbereiche mit Höhenpunkten und Höhenlinien, Prüfungen von Gefälle und Abfluss | [Modellierung](topic:landscape-grading) |
| **{{ui:Befestigte Flächen}}** | Pflasterung, Wege, Mauern, Bordsteine, Rampen und Stufen, die dem Gelände folgen | [Befestigte Flächen](topic:hardscape) |
| **Flächen** | Bepflanzte Flächen: Rasen, Beete, Wiesen und Bodendecker mit einem Aufbau, beschnitten um die befestigten Flächen | [Bepflanzte Flächen](topic:planted-areas) |
| **Höhen** | Geländemodifikatoren in Reihenfolge mit Abtrag und Auftrag, Höhenpunkten, Gefällepfeilen, Schnittlinien | [Geländemodifikatoren](topic:ground-modifiers), [Schnitte](topic:landscape-sections) |
| **{{ui:Bewässerung}}** | Sprinkler, Leitungen, Ventile, Tropfleitungen, die Versorgung, Abdeckung und eine hydraulische Prüfung | [Bewässerung](topic:irrigation) |
| **{{ui:Mehr}}** | Aus einer Linie (Objekte, die mit der Linienzeichnung verknüpft bleiben), die Pflanzenliste, die Pflanzentabelle, Arbeitsblätter, Pflanzengrafiken, Freiformobjekte, Landschaftsblätter und der Veröffentlichungssatz, IFC-Export, Pflanzengröße und Beschriftungen | [Objekte aus Linien](topic:objects-from-lines), [Pflanzendaten](topic:plant-records), [Arbeitsblätter](topic:worksheets), [Landschaftsblätter](topic:landscape-sheets), [Freiformobjekte](topic:freeform-objects) |

Alles, was Sie hinzufügen, ist ein Rückgängig-Schritt, wird in der Projektdatei gespeichert und zeichnet sich im Plan auf Layern mit Namen wie `L-PLNT-…`, `L-GRAD-…`, `L-HARD-…` und `L-IRRG-…`, sodass DXF-, DWG- und PDF-Exporte es ebenfalls enthalten.

## Ein Gelände für alles

Plattformen, Bermen, Mulden, Modellierungsbereiche, Pflasterung und Wege werden in das **geplante Geländemodell** modelliert, dasselbe, das Korridore und Plateaus verwenden. Das **Bestandsgelände** ändert sich nie. Pflanzen stehen auf dem Gelände, das unter ihnen liegt, sodass sie sich mit der Modellierung bewegen. Die Erdarbeiten zählen die Landschaftsmodellierung zusammen mit allem anderen.

:::tip
Neu dabei? [Einen Garten entwerfen, von Anfang bis Ende](topic:landscape-walkthrough) führt durch den ganzen Arbeitsbereich am Beispielgelände.
:::
