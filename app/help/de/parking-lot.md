---
title: Parkplatzlayout
summary: Stellplätze, Fahrgassen, barrierefreie und Transporterstellplätze sowie Inseln innerhalb eines Umrisses anordnen, den Parkplatz mit Gefällen zu den Abläufen gegenüber dem Bestandsgelände modellieren und danach befestigen und bepflanzen. Auch einem Assistenten verfügbar.
keywords: Parkplatz, Stellplatz, Fahrgasse, barrierefrei, ADA, Transporter, Insel, Ablauf, Gefälle, Abtrag, Auftrag, Pflaster, Bepflanzung, Bäume, Gelände, Punktwolke, MCP, Assistent
from: a49f1f4c
---

Passen Sie einen Parkplatz in eine Parzelle, ein Plateau oder eine geschlossene Feature-Linie ein und erhalten Sie in einem Schritt die Zählungen, die Modellierung und die Befestigung.

## Das Layout anlegen

1. Wählen Sie im Plan eine Parzelle, ein Plateau oder eine geschlossene Feature-Linie.
2. Öffnen Sie **Geländemodell, Mehr, Parkplatz...** (auf einem Menüband: die Registerkarte {{ui:Grundstück}}, Gruppe {{ui:Geländeplanung}}).
3. Wählen Sie die Regeln, den Stellplatzwinkel (90, 75, 60, 45, 30 Grad oder parallel) und Einbahn- oder Zweirichtungsfahrgassen. Die Größen der Stellplätze, Fahrgassen und Inseln beginnen mit den Tabellenwerten, und jede lässt sich überschreiben.
4. Wählen Sie **Layout erstellen**.

Die Reihen verlaufen entlang der Umrisskante, die die meisten Stellplätze ergibt (oder im Winkel, den Sie eintippen). Ein Stellplatz zählt nur, wenn er ganz innerhalb des Umrisses liegt. Bleibt Platz für eine Reihe und eine Fahrgasse, wird ein einseitig belegter Streifen ergänzt. Das Fenster listet Stellplätze, barrierefreie und Transporterplätze, Inseln, Abläufe und die Fläche je Stellplatz auf, und der Plan zeigt Stellplätze, barrierefreie Plätze mit ihren schraffierten Zufahrtsgassen, Inseln, Fahrgassenachsen und Abläufe auf eigenen Layern (C-PARK-...), sodass sie PDF, DXF und DWG erreichen.

## Barrierefreie Stellplätze

Mit den Regeln der Vereinigten Staaten folgt die Anzahl der Tabelle 208.2 der ADA-Standards 2010 für die bereitgestellten Plätze (einer von sechs, aufgerundet, ist ein Transporterplatz); sie werden möglichst nah an der ersten Ecke des Umrisses (dem Eingang) angeordnet, jeder mit einer Zufahrtsgasse; zwei teilen sich eine. Ein Stellplatz, der schmaler als die Breite für barrierefreie Plätze ist, oder ein Gefälle steiler als 1:48 auf barrierefreien Plätzen, wird als Problem angezeigt. **Diese Zahlen wurden aus dem Gedächtnis des Standards eingegeben und nicht gegen den gedruckten Standard geprüft.** Übliche Stellplatz- und Fahrgassenmaße stammen aus Parkplatz-Entwurfsrichtlinien und sind ebenso ungeprüft. Prüfen Sie beides und Ihre örtliche Bauordnung, bevor Sie sich darauf verlassen. Wählen Sie **Benutzerdefiniert**, um Ihre eigene Anzahl barrierefreier Plätze einzugeben.

## Parkbuchten im Vereinigten Königreich

Die Liste **Regeln** enthält auch {{ui:Vereinigtes Königreich (nicht gegen die Norm geprüft)}}, {{ui:Australien und Neuseeland (nicht gegen die Norm geprüft)}}, {{ui:Kontinentaleuropa, allgemein (nicht gegen die Norm geprüft)}}, {{ui:Vereinigtes Königreich (Surrey)}} und {{ui:Vereinigtes Königreich (Buckinghamshire, barrierefreie Stellplätze)}}. Die beiden benannten Regionen im Vereinigten Königreich zeigen, woher jede Größe stammt. Unter dem Hinweis zur Region sagt jede Größe entweder {{ui:Zitiert: <Quelle>}} oder {{ui:Nicht gegen die gedruckte Quelle geprüft}}.

- **Vereinigtes Königreich (Surrey)** verwendet Surrey County Councils „Healthy Streets for Surrey“, Abschnitt 10.4: Bucht 2,4 x 4,8 m, Längsparkbucht 2,0 x 6,0 m, Behindertenbucht 2,8 x 4,8 m, mit einer 1,2-m-Zone, die sich zwei Behindertenbuchten teilen. Die Fahrgassenbreiten setzt diese Quelle nicht fest; es sind daher typische Werte, und das wird so gesagt.
- **Vereinigtes Königreich (Buckinghamshire, barrierefreie Stellplätze)** zitiert die Blue-Badge-Hinweise des Buckinghamshire Council (Tabelle 13) nur für barrierefreie Stellplätze: Parkbucht am Gehweg außerhalb der Straße 3,8 x 5,1 m, parallel 3,8 x 6,6 m, angewinkelt im Straßenraum 3,3 x 5,1 m. Die Standardbucht ist als nicht gegen die gedruckte Quelle geprüft gekennzeichnet.
- In jeder Region des Vereinigten Königreichs bleibt die Anzahl barrierefreier Plätze bei keiner: Tragen Sie sie selbst ein, wenn Sie Ihre örtliche Bauordnung gelesen haben.

Prüfen Sie jede Größe und Ihre örtliche Bauordnung, bevor Sie sich darauf verlassen; überschreiben Sie jede Größe im Fenster. Ein in einer Region angelegter Parkplatz behält diese Region, und der Hinweis, dass die Größen nicht geprüft wurden, bleibt unter dem Parkplatz stehen.

## Ein Gelände mit BimCraft

Ein hier angelegter Parkplatz kann an BimCraft gesendet werden, wo er eine echte Parkplatzplatte ist, deren Buchten als Kurven gezeichnet sind; Region und Stellplatzwinkel lassen sich in den Eigenschaften in BimCraft ändern. Siehe [Ein Gelände in CivilCraft und BimCraft](topic:site-link).

## Gefälle zu den Abläufen, Abtrag und Auftrag

Wenn Sie es nicht ausschalten, wird der Parkplatz zu einem Modellierungsbereich im Arbeitsbereich Landschaft. Abläufe werden etwa alle 100 Fuß (30 m) auf die Fahrgassenachsen gesetzt; die Oberfläche steigt von jedem Ablauf mit dem Gefälle an, das Sie angeben (zu Beginn 1,5 Prozent), sodass jeder Punkt zu seinem nächsten Ablauf fällt. Die Höhe wird so gewählt, dass Abtrag und Auftrag des Parkplatzes auf dem Bestandsgelände ausgeglichen sind. Das Bestandsgelände ist das vorhandene Geländemodell des Projekts; es kann aus Vermessungspunkten, LandXML, einer aus einer Lidar- oder Scan-Punktwolke erstellten Oberfläche oder aus Höhenlinien stammen. Das Fenster zeigt die Schätzung von Abtrag und Auftrag; die Volumen des Projekts zeigen danach den genauen Wert. Der Modellierungsbereich behält seinen Rand auf dem Bestandsgelände; wo die neue Oberfläche am Rand vom Gelände abweicht, entsteht ein Sprung, und das Fenster sagt, wie groß er ist.

## Befestigung und Bepflanzung

Der gesamte Umriss erhält eine Pflasterbefestigung (ein Läuferverband, den Sie unter Landschaft, Befestigte Flächen ändern können), und jede Insel erhält ein Strauchbeet und, wenn sie breit genug ist, einen Baum aus der Pflanzenliste. Danach ist alles ein gewöhnliches Objekt des Landschaftsbereichs: Bearbeiten Sie es, oder wählen Sie **Layout erneut erstellen**, um ersetzen, was der Parkplatz angelegt hat. Das Entfernen des Parkplatzes entfernt, was er angelegt hat.

## Aus einem Assistenten

Derselbe Parkplatz kann über MCP angefordert werden: `parking_layout` zeigt eine Vorschau, `parking_build` schreibt, `parking_remove` entfernt einen Parkplatz. Fragen Sie nach dem Namen der Parzelle oder senden Sie den Umriss.

## Was nicht getan wird

Ob die Fahrgassen zu einer Straße führen, wird nicht geprüft. Die Befestigung deckt den gesamten Umriss ab, sodass ihre Fläche die Inseln einschließt. Auswahl von Befestigungsmaterial aus der Bibliothek und ein Bibliothekstyp für Stellplätze sind nicht umgesetzt; das Pflastermuster ist das aus Befestigte Flächen. Die Anzahl barrierefreier Plätze ist nur für die Regeln der Vereinigten Staaten umgesetzt; die anderen Regionen überlassen sie Ihnen.
