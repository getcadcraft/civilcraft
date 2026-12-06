---
title: Hausplateaus an Hanglagen
summary: Modellieren Sie ein Plateau an einem Hang – Stützmauern als Plateaurand, die Abtrag-Auftrag-Karte nach Tiefe schattiert mit Geländehöhen (Plan und 3D), ein Schnitt überall durch Gelände und Entwurf sowie Rampen oder geneigte Plateaus für Zufahrten.
keywords: Plateau, Hausplateau, Hanglage, Hang, Stützmauer, Abtrag und Auftrag, Abtrag-Auftrag-Karte, Geländehöhen, freier Schnitt, Schnittlinie, Gemeindezeichnungen, Zufahrt, Rampe, geneigtes Plateau, Gefälle, Schwellfaktor, Erdarbeiten
from: cb7e5060
---

Ein Hausplateau ist ein **Plateau** (**Planung** › {{ui:Plateau}}): ein ebenes Polygon auf einer Höhe, in das Gelände modelliert. An einem Hang helfen vier Dinge.

## Stützmauern als Plateaurand

Wählen Sie das Plateau und stellen Sie eine Seite auf {{ui:Senkrecht (Stützmauer)}} statt einer Böschung (**Eigenschaften** › {{ui:Seiten und Stützmauern}}, oder {{ui:Senkrecht: Stützmauern}} für alle Seiten zugleich). Die Höhe der Mauer wird aus dem Gelände entlang ihr abgelesen: oben auf dem Gelände, unten auf dem Plateau, an beiden Enden und an ihrem höchsten Punkt im Plan angezeigt, mit einer Warnung, wenn sie höher ist als die Grenze, die Sie festgelegt haben. Mauern und Böschungen können nebeneinander gemischt werden.

## Die Abtrag-Auftrag-Karte

Setzen Sie unter **Anzeige** den Haken bei {{ui:Abtrag-Auftrag-Karte}}. Der Plan wird nach der Tiefe des Abtrags oder Auftrags in gleichen Stufen schattiert (Abtrag warm, Auftrag blau, fast eben blassgrau) mit einer Legende, und **Höhenpunkte** werden auf dem Plateau gedruckt: die Höhenänderung an Punkten eines Rasters sowie der tiefste Abtrag und der höchste Auftrag, mit ▲ markiert. Die Zellen sind dieselben, die die Erdarbeitsvolumen verwenden, sodass Karte und Zahlen immer übereinstimmen.

In der 3D-Ansicht wählen Sie **Abtrag und Auftrag** aus der Farbliste, um dieselben Farben über das Gelände und den Entwurf zu legen.

Ein Schwell- oder Schrumpffaktor steht im Massenausgleichswerkzeug (**Planung** › {{ui:Massenlinie}}); er wird nicht auf die Volumen eines Plateaus angewendet.

## Ein freier Schnitt

Wählen Sie unter **Geländemodell** › {{ui:Mehr}} die Option {{ui:Freier Schnitt}}, klicken Sie die Punkte der Schnittlinie irgendwo an (sie darf sich biegen) und drücken Sie {{key:Enter}}. Ein Dialog zeichnet den Schnitt: das Bestandsgelände, den geplanten Entwurf (gestrichelt) und den Abtrag und Auftrag dazwischen, schattiert, mit ihren Flächen (der Entwurf zählt nur innerhalb der Plateaus und Straßen). {{ui:Überhöhung}} ist standardmäßig so eingestellt, dass die Zeichnung passt; {{ui:Als SVG speichern}} und {{ui:Als CSV speichern}} liefern eine Zeichnung für die Gemeinde und die Zahlen. Der Schnitt zeigt außerdem, was die Linie durchschneidet: Schichten von Geländevorlagen, Rohre, Bauwerke, kreuzende Linien und Baukörper ([Einen Schnitt durch das Modell legen](topic:model-cut)).

## Rampen und geneigte Plateaus

Wählen Sie unter **Geländemodell** › {{ui:Mehr}} die Option {{ui:Rampe oder geneigtes Plateau}}, klicken Sie das niedrige Ende und dann das hohe Ende an, drücken Sie {{key:Enter}} und geben Sie die Breite, die Höhe am niedrigen Ende und das Gefälle an. Das Plateau ist ein Streifen, dessen Ecken diese Höhen tragen (die Kante zwischen zwei Ecken verläuft mit gleichbleibendem Gefälle), und es wird wie jedes Plateau in das Gelände modelliert. Auch die Ecken jedes Plateaus können eigene Höhen tragen, sodass eine Zufahrt, eine Rampe oder eine geneigte Terrasse ein Plateau mit einer Höhe an jeder Ecke ist.
