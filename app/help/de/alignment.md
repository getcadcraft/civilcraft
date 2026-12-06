---
title: Eine horizontale Trasse anlegen
summary: Zeichnen Sie eine Trasse über ihre PIs, legen Sie Bogenradien und die Anfangsstation fest, verschieben Sie PIs und lesen Sie die Bogendaten sowie Station und Versatz ab.
keywords: Trasse, keine Lösung, Bogen passt nicht, größter Radius, kleinster Radius, Mindestradius, Entwurfsgeschwindigkeit, Überlappung, Achse, PI, Kreisbogen, Radius, Stationierung, Gerade, Trasse anlegen, Trassenlayout, PC, PT, Station Versatz
from: 81f61339
---

Eine Trasse in CivilCraft ist eine Kette von Geraden durch Schnittpunkte (PIs), mit einem Kreisbogen an jedem inneren PI, dem ein Radius zugewiesen ist. Sie wird ab einer Anfangsstation fortlaufend nummeriert, die Sie wählen. Ein Projekt kann viele Trassen enthalten.

## Die Trasse zeichnen

1. Drücken Sie {{key:A}} oder klicken Sie in der Gruppe **Planung** auf {{ui:Trasse}}.
   Der Hinweis lautet: „Trasse: PIs der Reihe nach anklicken. Enter oder Doppelklick beendet, Backspace entfernt den letzten, Esc bricht ab.“
2. Klicken Sie auf den ersten PI (den Anfang der Trasse).
3. Klicken Sie jeden folgenden PI der Reihe nach an. Eine rote Linie folgt dem Zeiger und zeigt Länge und Richtung der Geraden, die Sie gerade zeichnen, zum Beispiel „212.40 ft  N 63°12'05" E“.
4. Klicken Sie auf den letzten PI (das Ende der Trasse).
5. Drücken Sie {{key:Enter}}.
   Die Trasse wird mit Stationierung gezeichnet und ausgewählt. Die Statusleiste meldet zum Beispiel: „Trasse 1: 386.36 ft, Bögen mit 100 ft Radius, wo sie passen. Radien unter Eigenschaften bearbeiten; Längsschnitt (R) zum Planen des Gefälles.“

Während des Zeichnens entfernt {{key:Backspace}} den letzten PI, {{key:Esc}} bricht ab, und Ziehen auf leerer Fläche verschiebt die Ansicht, ohne einen PI hinzuzufügen.

:::warning
Beenden Sie mit {{key:Enter}}. Ein Doppelklick beendet ebenfalls, verwirft aber in dieser Version den PI, auf den Sie doppelt geklickt haben. Klicken Sie den letzten PI einmal an und drücken Sie danach {{key:Enter}}.
:::

Jeder innere PI erhält einen Bogen mit 100 ft (in einem Meterprojekt 30 m) oder den größten ganzen Radius, der in die Hälfte jeder Geraden passt, falls 100 ft nicht passen. Sehr spitze oder gerade durchlaufende PIs erhalten keinen Bogen.

## Radien und Koordinaten festlegen

Wenn die Trasse ausgewählt ist, zeigt das rechte Feld **Trasse**:

1. **Name** und **Anfangsstation**. Geben Sie eine Station als `10+00` (Fuß) oder `0+500` (Meter) ein, oder als reine Zahl. Siehe [Einheiten, Stationen und Zahlenformate](topic:units-and-stations).
2. **Länge** und **Endstation** werden für Sie berechnet.
3. Die Tabelle **PIs** zeigt für jeden PI **Rechtswert** und **Hochwert** sowie einen **{{ui:Radius}}** für jeden inneren PI. Geben Sie einen neuen Wert ein und drücken Sie {{key:Enter}}.
   - Ein Radius von 0 ergibt einen Knickpunkt ohne Bogen.
   - Der erste und der letzte PI haben nie einen Radius.
   - Das kleine x am Ende einer Zeile entfernt diesen PI (eine Trasse behält mindestens zwei).
4. Lesen Sie die Liste **Bögen**: Für jeden Bogen sehen Sie Anfangs- und Endstation (PC und PT), Radius R, Richtungsänderung Δ und Richtung (links oder rechts), Länge L, Tangente T, Außenabstand E und Sehne.
5. Die Zeile unter den Bögen gibt die Richtung der ersten Geraden an.

## Wenn ein Bogen nicht passt

Brauchen Bögen mehr Tangentenlänge, als zwischen ihren PIs liegt, hat die Trasse keine Lösung: Sie wird nicht richtig gezeichnet, bis Sie den Fehler beheben, und sie wird bei LandXML-Exporten ausgelassen. Ein rotes Feld nennt den Grund in Zahlen und bietet an, was passen würde:

- „Die Bögen an PI 2 und PI 3 benötigen zusammen 240.00 ft Tangentenlänge (130.00 + 110.00), die PIs liegen aber 180.00 ft auseinander.“ – oder, wenn nur einer der beiden einen Bogen hat: „Der Bogen an PI 2 benötigt 240.00 ft Tangentenlänge in Richtung PI 1 …“.
- Eine Schaltfläche je PI setzt **den größten passenden Radius** dort, während der andere Bogen unverändert bleibt (er muss außerdem in die andere Gerade des PI passen). Haben beide PIs Bögen, verkleinert **Beide** die beiden Radien anteilig, sodass sie gerade aufeinandertreffen.
- Ist ein einzelner Bogen länger als die Gerade, sagt das Feld, dass an keinem anderen PI ein Bogen passt, solange er so groß ist.
- Ein PI, der scharf zurückknickt, kann keinen Bogen aufnehmen; das Feld bietet **Kein Bogen an PI n** an.

Jede Schaltfläche ist ein Schritt: {{key:Mod+Z}} stellt die Radien wieder her. Angebotene Radien werden auf 0.01 abgerundet, damit sie immer passen.

### Ein Mindestradius für den Entwurf

Geben Sie einen **Mindestradius für den Entwurf** ein (zum Beispiel aus Ihrer Entwurfsgeschwindigkeit), damit jeder Bogen dagegen geprüft wird; lassen Sie das Feld leer, wenn keiner gelten soll. Ein Bogen darunter wird mit einer Schaltfläche für **den kleinsten Radius, der das Minimum erfüllt** aufgelistet, sofern dieser Radius passt. Passt er nicht, sagt das Feld es und nennt den größten Radius, den die Geraden zulassen, damit Sie wissen, dass Sie einen PI verschieben oder das Minimum senken müssen.

## PIs im Plan verschieben

1. Wählen Sie {{ui:Wählen}} und klicken Sie die Trasse an, um sie auszuwählen. An ihren PIs erscheinen quadratische Griffe.
2. Ziehen Sie einen Griff. Die Trasse, ihre Stationierung, das Längsschnitt und der Korridor folgen.
3. Lassen Sie los. Die Verschiebung ist ein Rückgängig-Schritt.

Einen PI zwischen zwei vorhandene einzufügen ist noch nicht verfügbar: Löschen Sie die Trasse und zeichnen Sie sie neu, oder geben Sie neue Koordinaten für die vorhandenen PIs ein.

## Station und Versatz ablesen

Bewegen Sie den Zeiger über den Plan. Die Statusleiste zeigt die nächstgelegene Trasse (oder die ausgewählte) mit Station und Versatz, **L** oder **R** in Richtung steigender Station, zum Beispiel „Trasse 1: Sta 2+15.30, Versatz 18.42 R“. Außerhalb eines Endes ergänzt sie „(hinter dem Ende)“.

## Was gezeichnet wird

Im Plan, in DXF und in PDF: die Achse (Geraden als Linien, Bögen als echte Kreisbögen), ein Strich alle 50 ft (20 m) mit einem längeren Strich und einer Stationsbeschriftung alle 100 Einheiten sowie PC- und PT-Striche mit ihren Stationen.

## Eine Trasse löschen

Wählen Sie sie aus und drücken Sie {{key:Delete}}, oder klicken Sie in der Werkzeugleiste oder unten im rechten Feld auf {{ui:Löschen}}. Ihr Längsschnitt und ihr Korridor werden mit gelöscht. {{key:Mod+Z}} holt sie zurück.

:::mac
Auf einer Mac-Tastatur löscht die Taste mit der Beschriftung **delete** nicht die Auswahl, sondern wirkt wie {{key:Backspace}} im Browser. Drücken Sie {{key:Delete}} (Fn und Delete) oder verwenden Sie die Schaltfläche {{ui:Löschen}}.
:::

## Weiter

- [Ein vertikales Längsschnitt entwerfen](topic:profile).

## Entwurfsgeschwindigkeit und Klasse

Unter den Eigenschaften der Trasse werden **Entwurfsgeschwindigkeit** (km/h oder mph) und **Entwurfsklasse** mit der Trasse gespeichert, im Projekt abgelegt und in IFC geschrieben (Pset_RoadDesignCriteriaCommon). Sie werden von selbst nicht geprüft: Um eine Trasse gegen eine nationale Norm zu prüfen, verwenden Sie **Gegen eine nationale Norm prüfen** (nächster Abschnitt) oder setzen Sie den **Mindestradius** aus Ihrer eigenen Entwurfsnorm.

## Übergangsbögen

Ein Bogen kann an jedem Ende eine Klothoide als Übergangsbogen haben: Gerade, Übergangsbogen, Bogen, Übergangsbogen, Gerade. Geben Sie in der PI-Tabelle eine Länge bei **Übergangsbogen ein** und **Übergangsbogen aus** für einen PI mit Radius ein. Der PI bleibt, wo er ist; der Bogen rückt hinein, um Platz zu schaffen, sodass die Tangentenlänge um den Versatz des Übergangsbogens wächst. Die beiden Längen dürfen verschieden sein, und ein PI mit nur einer Länge erhält nur an diesem Ende einen Übergangsbogen.

Die Bogenliste zeigt dann TS, SC, CS und ST (Tangente zu Übergangsbogen, Übergangsbogen zu Bogen, Bogen zu Übergangsbogen, Übergangsbogen zu Tangente) mit dem Übergangswinkel θs, den Tangentenlängen und dem Außenabstand. Die Stationen laufen wie überall durch die Übergangsbögen. Übergangsbögen, die zusammen stärker drehen als der Bogen, werden mit dem genannten PI abgelehnt; ein Übergangsbogen, der länger ist als die Tangente zulässt, ist eine Überlappung wie bei jedem anderen Bogen. Die Überhöhung nutzt den Übergangsbogen als Auslauf (siehe [Korridor](topic:corridor)).

## Gegen eine nationale Norm prüfen

Unter den Eigenschaften der Trasse können Sie mit **Gegen eine nationale Norm prüfen** eine Norm und eine ihrer Kategorien wählen. CivilCraft prüft dann Grundriss und Entwurfslängsschnitt der Trasse und listet jeden Befund unter Probleme und in diesem Block auf, mit Nennung der Zahl und der Stelle, an der sie gedruckt ist (Dokument, Ausgabe, Seite, Tabelle oder Abschnitt).

Geprüft wird, soweit die Norm einen Wert angibt: ein Radius unter dem Minimum, ein Bogen unter der Übergangsgrenze ohne Übergangsbogen oder mit einem, der zu kurz ist, das Radienverhältnis und die gerade Länge zwischen aufeinanderfolgenden Bögen, das größte Gefälle sowie die Radien von Kuppen und Wannen (ein Radius unter dem Normalradius ist ein Hinweis, unter dem Minimum eine Warnung).

Quellen, jeweils aus dem Dokument des Herausgebers übernommen, Stand 2026-11-25:

- **ICTAAL**, Ausgabe 2015 mit der Aktualisierung 2021 (Cerema): Kategorien L1 und L2 für die Hauptfahrbahn sowie die Klassen für Verzweigungen und Rampen aus Kapitel 5.
- **ICTAVRU**, Neuauflage März 2009 (Certu, heute Cerema): Kategorien A 80, A 100, U 60 und U 80.
- **ARP 1994**: Es ist kein Wert eingetragen. Die Ausgabe von 1994 ist vom Herausgeber nicht als Dokument erhältlich, und Werte werden nie aus anderen Exemplaren übernommen.

Der Block listet außerdem jede Zahl auf, die für die gewählte Kategorie verwendet wird, mit ihrer Seite, sowie alles, was nicht eingetragen wurde. Jede Norm vermerkt, dass sie aus dem veröffentlichten Dokument übernommen, aber **noch nicht von einem Straßenbauingenieur geprüft** wurde. Dies ist eine Prüfung gegen eingetragene Tabellen, keine Konformitätsaussage: Die verantwortliche Fachperson entscheidet anhand der gedruckten Norm. Die Querneigung im Sinne der Norm wird nur zur Bemessung der Übergänge verwendet. Die Struktur nimmt Tabellen anderer Länder in derselben Form auf.
