---
title: Einen Straßenkorridor überstreichen
summary: Schalten Sie einen Korridor für eine Trasse ein, legen Sie Werte für Fahrstreifen, Bankett und Böschung fest und lesen Sie die Querschnitte, Böschungslinien und Erdarbeiten ab, die er erzeugt.
keywords: Kreuzung, Bordsteinradius, Eckradius, Abbiegespur, Linksabbiegespur, schiefe Kreuzung, Schnittpunkt, Straße trifft Straße, Nebenstraße, T-Kreuzung, Querung, Plateauhöhe, verbinden, Anschluss, Überhöhung, Kurvenneigung, Auslauf, Rampe, Neigungstabelle, Querneigung, Drehung, Korridor, Regelquerschnitt, Teilquerschnitt, Straße, Fahrstreifen, Bankett, Böschung, Böschungsschnittlinie, Abtrag, Auftrag, Querschnitte, Ziel, Ziele, Breitenziel, Höhenziel, Versatzziel, Verbreiterung, Fahrbahnrand, einem anderen Korridor folgen
from: b2f49c27
---

Ein Korridor überstreicht einen einfachen typischen Querschnitt (einen Regelquerschnitt) entlang einer Trasse und ihres Entwurfslängsschnitts, modelliert ihn ins Bestandsgelände hinein und fügt das Ergebnis dem geplanten Geländemodell hinzu. Eine Trasse kann mehrere Korridore auf verschiedenen Stationsbereichen tragen, und ein Korridor kann nach Station aus wiederverwendbaren Vorlagen gebaut werden ([Korridorvorlagen](topic:corridor-templates)). Der einfache Regelquerschnitt unten ist auf beiden Seiten gleich; um jeder Seite eigene Teile zu geben, siehe [Jede Seite aus Teilen bauen](topic:corridor#build-each-side-from-parts).

## Der Regelquerschnitt

Von der Achse nach außen, auf jeder Seite:

1. ein **Fahrstreifen** mit einer bestimmten Breite, der von der Dachkante mit der **Fahrstreifenneigung** abfällt
2. ein **Bankett** mit einer bestimmten Breite bei der **Banketteneigung**
3. eine **Böschung** von der Banketteinkante bis dorthin, wo sie das Gelände trifft: die **Abtragsböschung**, wo das Gelände höher liegt, und die **Auftragsböschung**, wo es tiefer liegt

Die Startwerte sind Platzhalter, keine Entwurfsnorm:

| Wert | US-Fuß | Meter |
|---|---|---|
| Fahrstreifenbreite | 12 ft | 3,6 m |
| Fahrstreifenneigung | 2 % | 2 % |
| Banketbreite | 4 ft | 1,2 m |
| Banketteneigung | 4 % | 4 % |
| Abtragsböschung | 2 : 1 | 2 : 1 |
| Auftragsböschung | 3 : 1 | 3 : 1 |
| Querschnitt alle | 10 ft | 5 m |

Böschungsneigungen sind horizontal zu vertikal (H:V): 3 : 1 bedeutet 3 waagerecht für 1 senkrecht.

## Den Korridor bauen

Sie brauchen eine Trasse ohne Fehler und einen Entwurfslängsschnitt mit mindestens zwei PVIs und ohne Fehler.

1. Wählen Sie die Trasse.
2. Setzen Sie im rechten Feld unter **Korridor – Versatz-Feature-Regelquerschnitte** den Haken bei **Regelquerschnitt entlang des Entwurfslängsschnitts überstreichen**.
   Die Felder erscheinen, und der Korridor wird sofort gebaut. Der Plan zeigt die Kanten von Fahrstreifen und Bankett sowie die Böschungslinien; mit {{ui:Geplant (modelliert)}} unter **Anzeige** zeigen die Höhenlinien das neue Gelände.
3. Ändern Sie einen beliebigen Wert: **Fahrstreifenbreite**, **Fahrstreifenneigung**, **Banketbreite**, **Banketteneigung**, **Abtragsböschung**, **Auftragsböschung**, **Querschnitt alle**. Drücken Sie nach jedem {{key:Enter}}. Abtrag, Auftrag und Querschnittsabstand müssen größer als 0 sein.
4. Lesen Sie die Zeile unter den Feldern, zum Beispiel „39 Querschnitte von 0+00.00 bis 3+86.36; Abtrag 240.2 cu yd, Auftrag 556.0 cu yd.“

Querschnitte werden an jedem Schritt von **Querschnitt alle**, an den Enden sowie am Anfang und Ende jedes horizontalen und vertikalen Bogens geschnitten. Jeder Querschnitt und die Linien durch ihn (Achse, Kanten von Fahrstreifen und Bankett, Böschung) werden zu Bruchkanten des geplanten Geländemodells.

Um den Korridor auszuschalten, entfernen Sie den Haken. Seine Werte bleiben für das nächste Mal erhalten.

## Wenn er nicht gebaut wird

Ein rotes Feld unter den Feldern sagt, warum:

| Meldung | Was zu tun ist |
|---|---|
| „Der Korridor braucht einen Entwurfslängsschnitt ohne Fehler.“ | PVIs hinzufügen oder sich überlappende Ausrundungen beheben (siehe [Einen vertikalen Längsschnitt entwerfen](topic:profile)). |
| „Der Entwurfslängsschnitt überlappt die Trasse nicht.“ | Die PVIs in den Stationsbereich der Trasse verschieben. |
| „Der Korridor braucht mindestens zwei Querschnitte auf dem Geländemodell.“ | Der größte Teil des Korridors liegt außerhalb des Bestandsgeländes. |
| „4 Böschungen laufen vom Geländemodell ab, bevor sie das Gelände treffen.“ | Nahe am Rand des Geländemodells erreicht die Böschung das Gelände nicht. Halten Sie die Straße vom Rand fern oder senken Sie dort die Auftrags- oder Abtragshöhe. |
| „Die Böschungslinien des Korridors kreuzen sich (Querschnitte überlappen, zum Beispiel an der Innenseite einer engen Kurve). Verwenden Sie einen größeren Radius oder einen schmaleren Regelquerschnitt.“ | Querschnitte an der Innenseite einer scharfen Kurve überlappen. Vergrößern Sie den Radius oder verengen Sie den Regelquerschnitt. |

Ein Korridor mit einem Problem wird nicht eingemodelliert und zählt nicht bei den Erdarbeiten.

## Korridore und Plateaus zusammen

Das geplante Geländemodell wird in der Reihenfolge gebaut: zuerst alle Korridore, dann alle Plateaus. Wo die Modellierung eines Plateaus einen Korridor überlappt, gewinnt das Plateau. Wo ein späteres Element eine Straße überlappt, wird nur der Teil der Straße innerhalb der Böschungsschnittlinie des späteren Elements ersetzt; der Rest der Straße und jede Geländebruchkante, die die Straße kreuzt, behält seine Form. Volumen werden innerhalb aller Böschungsschnittlinien zusammen berechnet; siehe [Erdarbeitsvolumen](topic:volumes).

## Überhöhung

In einer Kurve kann die Straße zur Innenseite geneigt werden, sodass der Verkehr weniger nach außen gedrückt wird. Setzen Sie den Haken bei **Kurven überhöhen** unter **Überhöhung** in den **Eigenschaften** der Trasse:

- Jeder Kreisbogen erhält eine Neigung **e** aus der Neigungstabelle: die erste Zeile, deren Radius der Bogen erreicht (eine Zeile mit leerem Wert behält das normale Dach). Die Tabelle und das **größte relative Gefälle** (0,5 % zum Start) sind Platzhalter, keine Norm: Legen Sie sie nach Ihren eigenen Entwurfskriterien fest. Fügen Sie Zeilen hinzu oder entfernen Sie sie nach Bedarf.
- Die Fahrstreifen drehen sich um die Achse. Vor der Kurve flacht der äußere Fahrstreifen über den **Auslauf** ab (normale Querneigung ÷ e × Übergangslänge), danach über die **Übergangslänge** (Fahrstreifenbreite × e ÷ Gefälle) dreht der äußere Fahrstreifen weiter, bis die ganze Straße mit e zur Innenseite geneigt ist; zwei Drittel der Übergangslänge liegen vor der Kurve und ein Drittel in ihr. Nach der Kurve geschieht dasselbe in umgekehrter Reihenfolge.
- Ein Bankett auf der niedrigen Seite ist nie flacher als sein Fahrstreifen; auf der hohen Seite behält es seine eigene Neigung (es kippt über).
- Die Tabelle darunter listet für jeden Bogen Radius, Neigung, Übergangs- und Auslauflänge sowie den Ort, an dem die volle Überhöhung beginnt und endet. Das **Überhöhungsdiagramm** zeichnet die Querneigungen beider Fahrstreifen entlang der Stationen (der linke Fahrstreifen durchgezogen, der rechte gestrichelt).
- Ein Bogen, der für die volle Überhöhung zu kurz ist, oder zwei Bögen, deren Übergänge sich überlappen, wird in einem Feld über der Tabelle gemeldet.

Querschnitte, Volumen, die 3D-Ansicht und die Blätter zeigen alle die geneigte Straße. Jede Änderung ist ein Schritt: {{key:Mod+Z}} macht sie rückgängig.

## Ziele

Ein Ziel verschiebt einen Punkt einer Seite der Straße auf eine Linie: die **Fahrbahnkante** oder die **Banketteinkante**, auf der **linken** oder der **rechten** Seite. Jeder Querschnitt trifft die Linie rechtwinklig zur Achse und geht nur auf dieser Seite hinaus, sodass ein Ziel auf der rechten Seite nie die linke Seite verschiebt.

| Setzt | Was dort geschieht, wo ein Querschnitt die Linie trifft |
|---|---|
| **Breite** | Der Punkt liegt auf der Linie: Der Fahrstreifen (oder das Bankett) verbreitert oder verengt sich bis dorthin und behält seine Querneigung. |
| **Höhe** | Der Punkt nimmt dort die Höhe der Linie an, bei seinem eigenen Versatz: Die Querneigung des Fahrstreifens (oder des Banketts) folgt. |

Die Linie kann eine Feature-Linie (mit beliebiger **Verwendung**) oder eine Linie eines anderen Korridors sein: seine Achse, Fahrbahnkanten, Banketteinkanten oder Böschungslinien. Die Linie eines Korridors folgt diesem Korridor: Ändern Sie die andere Straße, folgt diese. CivilCraft baut den anderen Korridor zuerst; zwei Korridore, die einander in einer Schleife anvisieren würden, werden auf einer Seite abgelehnt, und die Tabelle nennt welche.

1. Wählen Sie die Trasse und schalten Sie ihren Korridor ein.
2. Klicken Sie unter **Ziele** auf {{ui:Ziel hinzufügen}}.
3. Wählen Sie die **Seite**, den **Punkt**, was er **setzt** und **zur Linie**. Jede Änderung ist ein Rückgängig-Schritt.

**Ergebnis** sagt, bei wie vielen Querschnitten die Linie erreicht wurde. Querschnitte, die sie nicht erreichen (hinter ihren Enden oder dort, wo sie hinter der Achse liegt), behalten die Werte des Regelquerschnitts. Wird eine Linie gelöscht, bleibt der Korridor so, wie er vor dem Ziel war, und die Tabelle sagt es. Eine Seite kann je Punkt ein Breiten- und ein Höhenziel haben.

## Jede Seite aus Teilen bauen

Schalten Sie **Jede Seite aus Teilen bauen** unter den Einstellungen des Korridors ein. Jede Seite erhält dann ihre eigene Liste von der Achse nach außen: Fahrstreifen, Bankett, Rinne, Bordstein, Pflanzstreifen, Gehweg und zuletzt die Böschung bis zum Gelände (mit eigenen Abtrags- und Auftragsverhältnissen). Beginnen Sie mit {{ui:Landstraße}} oder {{ui:Innerortsstraße}}, fügen Sie Teile hinzu und entfernen Sie sie, verschieben Sie sie mit den Pfeilen und kopieren Sie mit {{ui:Kopieren}} eine Seite auf die andere. Jede Änderung ist ein Rückgängig-Schritt.

Eine Querneigung ist das Gefälle weg von der Straße, daher ist ein Gehweg, der zur Straße hin entwässert, negativ. Ein Bordstein ist eine Fläche mit der Höhe, die Sie angeben, eine Oberkante mit der Breite, die Sie angeben, und einer optionalen Absenkung an der Rückseite. Die Überhöhung dreht jeden Fahrstreifen in der ersten Zeile; Rinne, Bordstein, Streifen und Gehweg hängen an der Kante der Fahrstreifen, wie sie gebaut sind. Ziele verschieben weiterhin das Ende der Fahrstreifen und das letzte Teil. Querschnitte markieren die Rinnenlinie, Oberkante und Rückseite des Bordsteins und das Übrige. Auf einem Bogen mit Übergangsbögen ist der Übergang der Übergangsbogen: ebenes Dach am TS, volle Überhöhung am SC.

## Fahrbahnaufbau

Ein Fahrstreifen, ein Bankett, eine Rinne, ein Pflanzstreifen oder ein Gehweg kann seinen Aufbau tragen: Unter dem Teil fügt {{ui:Schicht hinzufügen}} eine Lage mit Namen, Material, Dicke und Art hinzu (Deckschicht, Binderschicht, Tragschicht, Frostschutzschicht, Planumsschutz oder anderes), von oben nach unten. Die Lagen verschieben die Oberfläche der Straße nicht (ihre Oberkante ist die Entwurfsfläche); jede liegt unter ihrem Teil, mit Tiefe senkrecht nach unten gemessen. Querschnitte zeichnen die Unterkante jeder Lage als gestrichelte Linie, und {{ui:Fahrbahnschichten: Mengen}} listet die Grundfläche und das Volumen jeder Lage (Fläche entlang des Korridors aus seinen Querschnitten, Volumen = Fläche × Dicke). Der IFC-Export schreibt jede Lage als eigenes Element mit ihrer Dicke und ihrem Material (siehe [IFC-Export und -Import](topic:ifc)). Die Dicke, die Sie eingeben, ist Ihre eigene: CivilCraft dimensioniert keine Fahrbahnen.

## Wo Straßen auf Straßen, Plateaus und Wege treffen

Mit eingeschaltetem {{ui:Angrenzende Straßen und Bauplätze verbinden}} (es ist für jeden Korridor eingeschaltet) verbindet CivilCraft einen Korridor im Plan mit dem, worauf er trifft:

- **Eine Straße, die auf einer anderen Straße endet** (das Ende ihrer Trasse liegt auf der anderen Straße oder innerhalb von etwa der halben eigenen Fahrbahnbreite von deren Kante) ist die Nebenstraße einer Kreuzung. Die Straße, auf die sie trifft, öffnet ihre Kante für die Fahrbahn der Nebenstraße: Über die Einmündung werden Bankett, Bordstein, Streifen und Gehweg auf die Querneigung des Fahrstreifens gelegt und als Fahrbahn gezeichnet. Die Nebenstraße wird dort, wo sich beide überlappen, auf die Oberfläche der Hauptstraße gelegt und über die Zufahrt auf sie hinauf- oder hinuntergeführt.
- **Zwei Straßen, die sich kreuzen**, werden auf beiden Seiten gleich verbunden. Die Straße, die unter Trassen zuerst aufgeführt ist, ist die Durchgangsstraße; die andere folgt deren Oberfläche durch die Kreuzung.
- **Eine Straße, die an einem Plateau endet** (innerhalb davon oder innerhalb von etwa der halben Fahrbahnbreite seines Randes) erreicht die Höhe des Plateaus und wird über die Zufahrt auf sie geführt.
- **Ein Weg** (Landschaft › Befestigte Flächen) endet am äußeren Rand einer Straße, auf der Höhe des Gehwegs oder Banketts dort, statt über der Straße zu liegen. Ein Weg, der eine Straße kreuzt, wird zu zwei Stücken. Ein Ende, das etwas zu kurz vor einer Straße gezeichnet ist (innerhalb der doppelten Wegbreite), wird bis zu deren Rand weitergeführt.

Die **Eigenschaften** sagen, was jeder Korridor verbunden hat, um wie viel er dort angehoben oder abgesenkt wurde und auf welcher Länge. Diese Länge ist der größere Wert von 10 m (30 ft) und dem Zwanzigfachen der Änderung und nie mehr als 45 % des Korridors. **Der Entwurfslängsschnitt wird nicht verändert**: Die Längsschnittansicht zeigt weiterhin die von Ihnen gezeichnete Gradiente, während Querschnitte, geplante Oberfläche, Volumen und die 3D-Ansicht die verbundene Straße zeigen. Um die Verbindung entwurfsmäßig exakt zu machen, verschieben Sie den letzten PVI auf die Höhe, die die Eigenschaften melden.

Schalten Sie den Schalter an einem Korridor aus, damit er genau so bleibt, wie es sein Längsschnitt und sein Regelquerschnitt vorgeben; dann nimmt er an keiner Einmündung teil, weder als Nebenstraße noch als Durchgangsstraße. Straßen, die fast in einer Linie zusammentreffen (unter etwa 20°), bleiben unberührt, ebenso Wirtschaftswege.

### Eckradien, Abbiegespuren und schiefe Kreuzungen

Die Ecken einer Kreuzung sind gerundet. Unter **Kreuzungen** in den **Eigenschaften** einer Straße hat jede Kreuzung, auf die sie trifft (als Nebenstraße oder Durchgangsstraße), einen **Bordsteinradius**, dann einen Radius je Ecke. Der Bogen einer Ecke ist der Kreisbogen zwischen der Fahrbahnkante der Nebenstraße und der der Durchgangsstraße: Die Tangentenlänge ist der Radius geteilt durch tan(ψ/2) für den Winkel ψ zwischen den beiden Kanten, sodass an einer schiefen Kreuzung die spitze Ecke einen längeren Bogen erhält als die stumpfe. Bleibt das Feld leer, folgt der Radius dem nahen Schnittpunkt im Plan (Böden, Straßen, Vermessung, Bergbau und Verbindungen) oder 9 m (30 ft), wenn es keinen gibt. Ein Radius, der nicht in die Straße passt, wird verkürzt, und die Eigenschaften sagen es.

Das Gelände innerhalb jedes Bogens wird aus der Fahrbahnkante der Durchgangsstraße, der Fahrbahnkante der Nebenstraße und dem Bogen dazwischen modelliert (seine Höhe wird von einem Tangentialpunkt zum anderen geglättet), sodass Höhenlinien, Querschnitte, Volumen und die 3D-Ansicht der gerundeten Ecke folgen. Bordstein- und Rinnenteile werden nicht um den Bogen herumgeführt: Er wird auf der Fahrstreifenhöhe modelliert und mit der Querneigung des Fahrstreifens verlängert.

Eine **Abbiegespur** verbreitert die Fahrbahn einer Straße, wenn sie sich einer Kreuzung nähert. Für jede Zufahrt (Verkehr von der einen oder anderen Seite) wählen Sie keine Abbiegespur, eine Linksabbiegespur oder eine Rechtsabbiegespur, dann ihre Breite, Verjüngungslänge und Stauraumlänge: nichts vor der Verjüngung, die Verjüngung bis zur vollen Breite, die volle Breite über die Stauraumlänge bis zur Kreuzung. Die Fahrbahnkante und alles außerhalb davon verschiebt sich nach außen, modelliert mit der Querneigung der Straße, und der Bordsteinbogen auf dieser Seite beginnt an der verbreiterten Kante.

Straßen, die in einem anderen Winkel als 90° zusammentreffen, werden entlang der Kante der anderen Straße in diesem Winkel verbunden. Bei **45°** kann kein Bordsteinbogen gelegt werden: Die Eigenschaften sagen es, die Ecken bleiben eckig, und die Straßen sind dennoch verbunden.

Was eine Kreuzung noch nicht tut: keine Inseln, Bordstein und Rinne werden nicht um einen Bogen herum gezeichnet, eine Abbiegespur ist nur die Verbreiterung (keine Markierungen), und ein aus Vorlagen gebauter Korridor öffnet seine Kante auf die einfache Weise (ein Graben oder eine Mauer in seiner Endbedingung wird über die Einmündung eingeebnet, ohne Durchlass). Für Bordsteinbögen im Plan, Sichtdreiecke und Markierungen siehe [Böden, Straßen, Vermessung, Bergbau und Verbindungen](topic:soils-roads-survey-mines-links).

## Was noch nicht umgesetzt ist

Ziele für die Böschung sind noch nicht verfügbar. Für einen Korridor, der sich entlang der Straße ändert, mit getrennt eingestellten linken und rechten Seiten, verwenden Sie [Korridorvorlagen](topic:corridor-templates). Siehe [Noch nicht umgesetzt](topic:not-built-yet).
