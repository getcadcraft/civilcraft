---
title: Pflanzpläne und Pflanzenlisten
summary: Einzelpflanzen setzen, Pflanzbeete im Abstand der Pflanzen mit gemischten Pflanzen nach Anteil füllen und Hecken anlegen; sie beschriften und in einer Pflanzenliste für eine Tabellenkalkulation oder TakeoffCraft zählen.
keywords: Pflanzplan, Pflanzenliste, Pflanzbeet, Massenpflanzung, Hecke, Baum, Strauch, Bodendecker, Abstand, Dreiecksabstand, Pflanzenanzahl, Mengen, Beschriftungen, Krone, Pflanzensymbole, IFC, Mengenermittlung
from: 34560285
---

## Pflanzen setzen

1. Wählen Sie links unter **Pflanzen** eine Pflanze.
2. Klicken Sie auf {{ui:Pflanze}} und dann auf den Plan: Jeder Klick setzt eine Pflanze. Drücken Sie {{key:Esc}}, um aufzuhören.

Das Symbol einer Pflanze wird mit ihrer Ausbreitung im ausgewachsenen Zustand gezeichnet; unter Mehr › {{ui:In Pflanzgröße anzeigen}} zeichnet jede Pflanze in der Größe, in der sie gesetzt wird. Bäume stehen auf dem Boden unter ihnen: Modellieren Sie das Grundstück später, folgen sie ihm. Um eine Pflanze stattdessen auf einer bestimmten Höhe festzulegen, tragen Sie diese in den Eigenschaften unter **Höhe** ein.

## Pflanzbeete

1. Wählen Sie die Hauptpflanze, klicken Sie auf {{ui:Beet}} und klicken Sie die Ecken des Beets an. Drücken Sie {{key:Enter}} (oder klicken Sie erneut auf die erste Ecke), um es zu schließen.
2. Das Beet füllt sich mit dieser Pflanze im eigenen Abstand, im **Dreiecksverband** (das übliche Muster: jede Pflanze hat denselben Abstand zu sechs anderen), einen halben Abstand vom Rand nach innen.
3. In den Eigenschaften mischt **Pflanze hinzufügen** die links gewählte Pflanze ein. Legen Sie den **Anteil in %** jeder Pflanze fest: Das Beet nimmt genau so viele von jeder auf, verteilt über die Fläche. **Neu mischen** verteilt die Plätze neu.

Ist **Abstand** leer, gelten die eigenen Abstände der Pflanzen (gewichtet nach ihren Anteilen); tippen Sie einen Wert ein, um ihn für jede Pflanze zu verwenden. Das **Muster** kann quadratisch sein, und **Reihen bei** dreht die Reihen.

## Hecken

Wählen Sie die Heckenpflanze, klicken Sie auf {{ui:Hecke}}, klicken Sie entlang der Hecke und drücken Sie {{key:Enter}}. Die Pflanzen werden im Abstand auf der Linie gesetzt, mittig, sodass beide Enden denselben Rand haben. Eine Hecke kann **zwei Reihen, versetzt** sein, in festem Abstand voneinander.

## Beschriftungen

Einzelne Pflanzen werden mit der Beschriftungseinstellung beschriftet (standardmäßig `{name}`); tragen Sie für eine Pflanze in den Eigenschaften Ihre eigene Beschriftung ein. Beete werden mit der Anzahl jeder Pflanze beschriftet, Hecken mit ihrer eigenen Anzahl. Unter Mehr › {{ui:Pflanzenbeschriftungen}} schalten Sie die Beschriftungen ein und aus. Beschriftungsfelder: `{name}`, `{botanical}`, `{size}` (der Container), `{qty}`, `{height}`, `{spread}`, `{container}`.

**Beschriftungsstile.** Wählen Sie im Bereich Pflanzen unter {{ui:Beschriftungsstil für alle Pflanzen}}, wie Pflanzen, Beete und Hecken beschriftet werden, oder geben Sie einer einzelnen Pflanze, einem Beet oder einer Hecke einen eigenen Stil in den Eigenschaften unter {{ui:Beschriftungsstil}}.

- **Beschriftungstext** ist die oben genannte Beschriftungseinstellung, wie bisher.
- **Schlüssel und Anzahl** gibt den Schlüssel der Pflanze und wie viele davon das Projekt hat, etwa `olea-europaea x12`. Ein Beet oder eine Hecke zeigt seine eigene Anzahl.
- **Botanischer und gebräuchlicher Name** setzt den botanischen Namen über den gebräuchlichen, in zwei Zeilen.
- **Schlüssel an einer Hinweislinie** gibt nur den Schlüssel, immer an einer Hinweislinie von der Pflanze, zum Vergleich mit der Pflanzenliste.

Eine Beschriftung, die Sie für eine einzelne Pflanze eintippen, hat immer Vorrang vor dem Stil.

**Dichte Bepflanzung.** Beschriftungen, die sich überlappen würden, überlappen sich nicht. Eine Beschriftung bleibt oben rechts von der Pflanze, wenn dort Platz ist; würde ihr Feld eine andere Beschriftung kreuzen, wandert sie in einer festen Reihenfolge an den ersten freien Platz und erhält eine Hinweislinie zurück zu ihrer Pflanze. Die Reihenfolge ist fest, sodass derselbe Plan immer dieselben Beschriftungen ergibt; Beet-, Flächen- und Heckenbeschriftungen bleiben, wo sie sind, und die Pflanzenbeschriftungen halten Abstand zu ihnen. Ab etwa 500 Pflanzenbeschriftungen in einem Plan bleiben die übrigen an ihrem eigenen Platz.

## Die Pflanzenliste

Unter Mehr › {{ui:Pflanzenliste…}} werden alle Pflanzen nach Art gezählt, aus Einzelpflanzen, Beeten und Hecken zusammen, mit ihrer Pflanzgröße. Speichern Sie sie als **CSV** oder **XLSX** oder senden Sie sie mit **An TakeoffCraft senden**: eine Mengendatei, die TakeoffCraft öffnet, um die Pflanzen zu bepreisen (mit den Mengen für Befestigung und Bewässerung daneben).

## IFC

Unter Mehr › {{ui:Landschafts-IFC exportieren}} wird die Landschaft als IFC-Datei (IFC 4.3) gespeichert, die ein BIM-Modell aufnehmen kann: Jede Pflanze ist ein `IfcGeographicElement` vom Typ VEGETATION, nach ihrer Art typisiert, mit den Eigenschaften der Pflanze (botanischer Name, Größen, Winterhärte, Wasser, Licht); jedes Beet und jede Hecke ist ein Element mit seinen Anzahlen, auf dem Grundstück. BimCraft öffnet sie neben dem Gebäude.
