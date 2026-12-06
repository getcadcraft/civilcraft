---
title: Feature-Linien
summary: Zeichnen Sie 3D-Linien, die Sie Stützpunkt für Stützpunkt modellieren, erzeugen Sie gestufte Versätze davon und verwenden Sie sie als Bruchkanten des Geländes oder als geneigte Plateaus im Entwurf.
keywords: Feature-Linien-Befehle, erst ausführen dann wählen, Menüband, zu Gelände hinzufügen, zu Feature-Gruppe hinzufügen, Böschung bis Oberfläche, Längsfeature, Teamlinien, FLTRIM, FLEXTEND, FLBREAK, FLJOIN, FLREVERSE, FLTERRAIN, FLGROUP, FLOFFSET, FLSLOPE, FLLONG, FLTEAM, Konstruktionselement, Konstruktionslinie, Steuerlinie, verdeckte Linie, Grabensteuerlinie, Grundstücksgrenze, Verbreiterung, Ziel, Tangentialbogen, PI, Schnittpunkt, geknickter Bogen, nicht tangential, Verrundung, Trimmen, Verlängern, Brechen, Verbinden, Umkehren, Bogen, Kurve, Radius, 3D-Bogen, Helix, gekrümmter Bordstein, Gefälleüberlagerung, Höhenüberlagerung, Gefällepfeile, Feature-Linie, Gefälle, Neigung, Höhe, gestufter Versatz, Versatz, Bruchkante, Bordstein, Graben, Berme, geneigtes Plateau, Böschungsschnittlinie, Modellierung, 3D-Polylinie
from: 801453b9
---

Eine Feature-Linie ist eine Linie mit einer Höhe an jedem Eckpunkt: ein Bordstein, eine Grabenfließlinie, die Oberkante einer Berme, die Kante eines geneigten Plateaus. Sie legen ihre Höhen über Zahlen oder über das Gefälle fest, kopieren sie seitlich mit einem Auf- oder Abschlag und bestimmen, was die Geländemodelle mit ihr tun.

## Eine zeichnen

1. Wählen Sie {{ui:Geländemodell}} › {{ui:Mehr}} › {{ui:Feature-Linie}}, oder drücken Sie {{key:L}}.
2. Klicken Sie ihre Eckpunkte im Plan an. Ein Klick auf einen Vermessungspunkt übernimmt die Stelle und Höhe des Punktes; überall sonst übernimmt der Eckpunkt die Höhe des Bestandsgeländes dort.
3. Drücken Sie {{key:Enter}}, um eine offene Linie zu beenden, oder klicken Sie den ersten Eckpunkt noch einmal an, um sie zu schließen.

Die neue Linie wird ausgewählt und beginnt als Bruchkante des Bestandsgeländes, auf dem Gelände liegend.

## Bögen

Ein Bogen in einer Feature-Linie ist ein **Tangentialbogen**: ein Kreisbogen, der die Linie vor ihm verlässt und nach ihr ohne Knick wieder trifft. Sie setzen ihn über seinen **PI**, die Ecke, in der sich seine beiden Tangenten treffen, wie beim Werkzeug Trasse. Seine Enden sitzen auf ihren eigenen Höhen, sein Gefälle läuft gleichmäßig über den Bogen, und seine Länge wird entlang der Kurve gemessen.

**Beim Zeichnen**

1. Ist das Werkzeug Feature-Linie aktiv, zeigt eine Leiste oben links im Plan {{ui:Curve}}, {{ui:Radius}} und {{ui:Radius from a point}}.
2. Drücken Sie {{key:C}} (oder {{ui:Curve}}), um Bögen einzuschalten. Tippen Sie den {{ui:Radius}} in die Leiste und drücken Sie {{key:Enter}}.
3. Klicken Sie die Eckpunkte an. Jeder Eckpunkt, den Sie anklicken, während Bögen eingeschaltet sind, ist ein PI: Sobald die Linie über ihn hinausläuft, wird sie mit einem Bogen dieses Radius gerundet, tangential zur Linie auf beiden Seiten. Der Plan zeigt den Bogen so, wie er wird, und die PIs sind mit einer dünnen gestrichelten Linie verbunden.
4. Um den Radius stattdessen aus der Zeichnung zu nehmen, setzen Sie den Eckpunkt nach dem PI, drücken {{key:R}} (oder {{ui:Radius from a point}}) und klicken einen Punkt an, durch den der Bogen laufen soll. Sie können darauf einrasten.
5. Drücken Sie {{key:C}} noch einmal, um zu geraden Tangenten zurückzukehren. Die bereits gesetzten Bögen bleiben, und die Eckpunkte, die Sie als Nächstes anklicken, sind einfache Ecken. Sie können Bögen in einer Linie beliebig oft ein- und ausschalten.

Passt ein Bogen nicht (seine Tangentenlänge ist länger als die Linie daneben, oder er liefe in den nächsten Bogen hinein), wird die Linie in der Warnfarbe gestrichelt dargestellt, und {{key:Enter}} sagt, welcher Eckpunkt es ist. Verwenden Sie einen kleineren Radius oder gehen Sie vor dem nächsten Eckpunkt weiter.

**Danach** wählen Sie die Linie aus. Die **Eigenschaften** haben eine Tabelle **Bögen (nach PI)** mit einer Zeile für jede Ecke und jeden Bogen:

- Tippen Sie einen **Radius** ein, um einen Bogen zu ändern. Der PI und beide Tangenten bleiben, wo sie sind; die Enden des Bogens gleiten entlang der Tangenten mit deren eigenem Gefälle.
- Tippen Sie einen Radius an einer einfachen Ecke ein, um sie zu runden.
- Leeren Sie das Feld, um den Bogen zu entfernen. Die Ecke kommt zurück auf den PI.
- Das Fadenkreuz verschiebt den PI an eine Stelle, die Sie anklicken. Das Ziel nimmt den Radius aus einem Punkt, durch den der Bogen laufen muss.
- Im Plan ziehen Sie einen PI (das kleine Dreieck), und der Bogen folgt, weiterhin tangential.

Die Tabelle nennt außerdem die Richtungsänderung, die Tangentenlänge und die Bogenlänge jedes Bogens. In der Tabelle **Stützpunkte** wird ein Bogen über seinen **PI** geführt (den Eckpunkt, den Sie gezeichnet haben, wo sich die beiden Tangenten treffen), mit seinem PC und PT in den Zeilen daneben für ihre Höhen und Gefälle. Tippen Sie einen **Radius** an jedem inneren Eckpunkt ein, um ihn mit einem Tangentialbogen zu runden, wobei der Eckpunkt der PI ist, genau wie bei den Bogeneigenschaften der Trasse; ändern Sie den Radius eines vorhandenen Bogens in seiner PI-Zeile; leeren Sie das Feld, um den Bogen zu entfernen, zurück auf den Eckpunkt. Ein Radius, der nicht passt, wird mit derselben Meldung wie oben abgelehnt. Der erste und der letzte Eckpunkt haben kein Radiusfeld. Ein Rückgängig nimmt alles davon zurück.

:::note
Ein Bogen, der **nicht** tangential ist (ein geknickter Bogen), kann noch aus einer Datei kommen oder aus einer Linie, die vor Version 0.12 gezeichnet wurde (die Tabelle **Stützpunkte** erzeugt ihn nicht mehr: ein Radius dort ist immer ein Tangentialbogen am Eckpunkt). **Eigenschaften** sagt dann, wie viele Verbindungen nicht tangential sind, und markiert sie im Plan. {{ui:Make tangent}} setzt einen Bogen gleichen Radius an den PI, an dem sich seine beiden Linien treffen. Wo ein Bogen einen anderen in einem Winkel trifft, gibt es keine einzige Antwort, daher wird dieser Fall Ihnen überlassen.
:::

Spiralen werden nicht erzeugt: Die Bögen einer Feature-Linie sind Kreisbögen.

Die ausgewählte Linie zeigt den Radius jedes Bogens neben seinem Gefälle. **Länge** ist die Länge entlang der Bögen im Grundriss; **3D-Länge** zählt auch Anstieg und Abfall mit. Gestufte Versätze behalten die Bögen: Ein Bogen auf der Außenseite einer Biegung wird größer, einer auf der Innenseite kleiner, und ein Versatz über den Mittelpunkt eines Bogens hinaus wird abgelehnt.

Die Geländemodelle, die 3D-Ansicht sowie DXF und DWG nehmen jeden Bogen als kurze gerade Stücke, die innerhalb von 0.01 der Kurve bleiben. LandXML behält sie als Bögen (siehe **Bögen in anderen Dateien** unten).

## Die Befehle für Feature-Linien

Die Werkzeuge, die mit einer Feature-Linie arbeiten, sind Befehle, die Sie zuerst ausführen und dann auf eine Linie zeigen, wie andere Tiefbau-Entwurfsprogramme es tun. Sie liegen in der Gruppe **Feature-Linien** auf der Registerkarte {{ui:Grundstück}} des Tiefbau-Menübands (neben {{ui:Plateau}}, {{ui:Feature-Linie}} und {{ui:Feature-Gruppen}}; die große Schaltfläche ist {{ui:Add to terrain}}, die übrigen liegen unter dem Pfeil der Gruppe), in {{ui:Geländemodell}} › {{ui:Mehr}} in der Werkzeugleiste, auf der Registerkarte {{ui:Grundstück}} auch im Layout Klassisches Zeichnen, und sie werden in der Befehlszeile eingetippt:

| Befehl | Eingetippt | Wählt | Dann |
|---|---|---|---|
| {{ui:Linie stutzen}} | FLTRIM | eine Linie | die Linie, an der getrimmt wird, dann den Teil, der weggenommen wird |
| {{ui:Linie dehnen}} | FLEXTEND | eine Linie | die Linie, bis zu der sie verlängert wird |
| {{ui:Linie brechen}} | FLBREAK | eine Linie | die Stelle, an der sie gebrochen wird |
| {{ui:Linien verbinden}} | FLJOIN | eine Linie | die Linie, mit der sie verbunden wird |
| {{ui:Linie umkehren}} | FLREVERSE | eine Linie | nichts: sie wird umgedreht |
| {{ui:Add to terrain}} | FLTERRAIN, ADDTOTERRAIN | eine oder mehrere Linien | ein kleines Feld: ein Gelände, dem sie hinzugefügt werden, oder ein neues Gelände |
| {{ui:Zur Feature-Gruppe hinzufügen}} | FLGROUP, ADDTOGROUP | eine oder mehrere Linien | ein kleines Feld: eine Gruppe oder eine neue Gruppe |
| {{ui:Gestufter Versatz}} | FLOFFSET, STEPOFFSET | eine oder mehrere Linien | ein kleines Feld: Abstand, Höhenunterschied oder Gefälle |
| {{ui:Böschung bis Oberfläche}} | FLSLOPE, SLOPETOSURFACE | eine oder mehrere Linien | ein kleines Feld: Seite, Neigung, Oberfläche; jede Linie über ihre ganze Länge, wenn mehrere gewählt sind |
| {{ui:Längsfeature}} | FLLONG, LONGITUDINAL | eine Linie | ein kleines Feld: ein Versatz, der sich entlang der Linie ändert |
| {{ui:Teamlinien}} | FLTEAM, TEAMLINES | eine Linie | ein kleines Feld: Anteil, Senden, die Version des Teams holen, Beenden |

**Erst ausführen, dann wählen.** Starten Sie den Befehl; die Statuszeile sagt, worauf Sie klicken sollen. Ist bereits eine Feature-Linie ausgewählt, wird sie verwendet, und es wird nichts weiter gefragt. Bei Befehlen, die mehrere Linien nehmen, klicken Sie jede Linie an (sie wird im Plan umringt; klicken Sie sie erneut an, um sie zu entfernen) und drücken dann {{key:Enter}}; {{key:Esc}} bricht ab. Jeder Lauf ist ein Schritt für {{key:Mod+Z}}, egal wie viele Linien er brauchte.

**In den Eigenschaften** hat eine ausgewählte Linie eine kompakte Zeile **Werkzeuge** mit Schaltflächen, die dieselben Befehle mit dieser bereits gewählten Linie starten, sowie eine Zeile, die sagt, in welchen Geländen und Feature-Gruppen sie liegt.

## Trimmen, Verlängern, Brechen und Verbinden

Führen Sie {{ui:Linie stutzen}}, {{ui:Linie dehnen}}, {{ui:Linie brechen}}, {{ui:Linien verbinden}} oder {{ui:Linie umkehren}} aus (oder wählen Sie eine Linie und verwenden Sie die Zeile **Werkzeuge** in den Eigenschaften):

| Schaltfläche | Was sie tut |
|---|---|
| {{ui:Linie stutzen}} | Klicken Sie die Linie an, an der geschnitten wird, dann den Teil der gewählten Linie, der weggenommen wird. Die Linie endet an der Kreuzung, auf ihrer eigenen Höhe dort. Ein Teil aus der Mitte entfernt, hinterlässt zwei Linien. |
| {{ui:Linie dehnen}} | Klicken Sie die Linie an, die erreicht werden soll. Das nähere Ende der gewählten Linie wird weitergeführt, bis es auf diese Linie trifft: ein gerades Ende gerade weiter, ein Bogen auf seinem eigenen Kreis. Die Höhe setzt sich mit dem eigenen Gefälle des Endes fort. |
| {{ui:Linie brechen}} | Klicken Sie, wo die Linie in zwei geteilt werden soll. Eine geschlossene Linie wird dort stattdessen geöffnet. |
| {{ui:Linien verbinden}} | Klicken Sie die Linie an, die dieser hinzugefügt werden soll. Die nächsten Enden werden verbunden. Berühren sie sich nicht, überbrückt ein gerades Stück die Lücke, und die Meldung sagt, wie breit die Lücke war und wie weit die Höhen auseinanderlagen. |
| {{ui:Linie umkehren}} | Die Linie verläuft in die andere Richtung: Stationen beginnen am anderen Ende, und Gefälle wechseln das Vorzeichen. |

Linien und Bögen werden exakt getroffen, nicht auf den kurzen Stücken, aus denen ein Bogen gezeichnet wird. Jede dieser Aktionen ist ein Schritt für {{key:Mod+Z}}. Ein abgeschnittenes Stück einer Linie bleibt in den Geländen, in denen seine Linie lag (siehe [Gelände aus Feature-Linien](topic:terrains)).

## Höhen und Gefälle festlegen

Die **Eigenschaften** listen die Eckpunkte mit ihrem Abstand entlang der Linie, ihrer **Höhe** und dem **Gefälle zum nächsten** (in Prozent). Tippen Sie entweder ein und drücken Sie {{key:Enter}}:

- Eine Höhe verschiebt nur diesen Eckpunkt.
- Ein Gefälle setzt die Höhe am fernen Ende seines Abschnitts; die Eckpunkte danach bleiben, wo sie sind, sodass sich das Gefälle des nächsten Abschnitts ändert.

Ebenfalls in den **Eigenschaften**:

| Aktion | Was sie tut |
|---|---|
| **Alle um einen Betrag anheben oder absenken** | Addiert die Höhe, die Sie eingeben, zu jedem Eckpunkt. |
| {{ui:Höhen aus dem Gelände}} | Setzt jeden Eckpunkt zurück auf das Bestandsgelände (Eckpunkte außerhalb des Geländemodells behalten ihre Höhe und werden aufgelistet). |
| {{ui:Ein Gefälle, erster bis letzter}} | Behält die erste und letzte Höhe und legt die Eckpunkte dazwischen auf ein gleichmäßiges Gefälle. |

Die ausgewählte Linie zeigt ihre Höhen an den Eckpunkten und ihre Gefälle entlang der Abschnitte im Plan. Ziehen Sie einen Eckpunkt mit {{ui:Wählen}}, um ihn zu verschieben; seine Höhe bleibt.

## Gestufte Versätze

Führen Sie {{ui:Gestufter Versatz}} aus und wählen Sie eine oder mehrere Linien. Geben Sie in seinem Feld einen **Abstand** ein (positiv rechts von der Richtung der Linie, negativ links), dann eine Höhe (Anheben oder Absenken um) oder ein Gefälle in Prozent, und klicken Sie auf {{ui:Versatzlinie erzeugen}}. Die Kopie ist eine neue Feature-Linie: zum Beispiel die Rückseite eines Bordsteins 0,5 ft seitlich und 0,5 ft höher oder ein Grabenrand 6 ft nach außen mit 2 %. Ein Abstand, der die Kopie in einer engen Biegung über sich selbst falten würde, wird abgelehnt.

## Böschung bis zu einer Oberfläche

Führen Sie {{ui:Böschung bis Oberfläche}} aus und wählen Sie eine oder mehrere Linien. Wählen Sie in seinem Feld die **Seite**, den Abschnitt der Linie und die Neigung (zum Beispiel 3:1), und erzeugen Sie entweder die Böschungslinie oder den geschlossenen Umriss der Böschung. Eine Böschung läuft rechtwinklig zur Linie, nach oben, wo die Oberfläche höher liegt, und nach unten, wo sie tiefer liegt, bis sie auf die Oberfläche trifft.

An einer Ecke auf der **Außenseite** einer Biegung, wo die Linie von der gewählten Seite wegbiegt, wird die Böschung um die Ecke geschwenkt: ein Fächer von Böschungslinien um den Eckpunkt, sodass die Böschungslinie eine gerundete Kurve ist und keine scharfe Spitze oder Lücke hinterlässt. An der **Innenseite** einer Biegung schneiden sich die beiden Böschungen an der Ecke, und die Böschungslinie trifft sich selbst sauber. Eine Biegung, die bereits einen Radius hat, wird wie zuvor entlang ihrer Kurve verfolgt.

## Gefälle und Höhen auf dem Bildschirm

Drücken Sie {{key:E}} oder setzen Sie unter **Anzeige** den Haken bei **Gefälle und Höhen auf Feature-Linien**, um das Gefälle jeder Feature-Linie entlang jedes Abschnitts (mit einem kleinen Pfeil, der bergab zeigt) und ihre Höhe an den Eckpunkten zu sehen. Sie erscheinen nur auf dem Bildschirm: Nichts wird der Zeichnung hinzugefügt, und PDF, DXF und DWG bleiben unverändert. Kurze Abschnitte und dicht gedrängte Eckpunkte bleiben unbeschriftet, bis Sie hineinzoomen. Die ausgewählte Linie zeigt immer ihre eigenen Gefälle und Höhen.

## Im Längsschnitt

Eine Feature-Linie, die eine Trasse kreuzt, erscheint in der Längsschnittansicht dieser Trasse, mit ihrem Namen und ihrer Höhe an der Kreuzung; daneben verlaufende Linien können ebenfalls angezeigt werden. Siehe [Einen vertikalen Längsschnitt entwerfen](topic:profile).

## Konstruktionselemente

Ein **Konstruktionselement** ist eine Linie, die nur für den Entwurf dient: eine Steuerlinie für eine Grabensohle, der Fuß oder die Oberkante einer Böschung, eine Grundstücksgrenze, die die Modellierung einhalten muss, eine Linie, die eine Fahrbahn verbreitert, oder eine Form, mit der Sie beschneiden. Setzen Sie in den Eigenschaften der Linie den Haken bei **Konstruktionselement**.

- Sie wird **gestrichelt in ihrer eigenen Farbe** (violett) auf ihrem eigenen Layer C-GRAD-CONS gezeichnet.
- Sie **modelliert nichts**: Sie ist nicht Teil des geplanten Geländemodells und nie eine Bruchkante eines Geländes, einer Feature-Gruppe oder eines Geländefilters (ein Filter wählt sie nicht aus, und das Hinzufügen zu einem Gelände fügt nichts hinzu). Ihre Volumen und Flächen sind null.
- Sie **funktioniert weiterhin** als Beschneidungsform, als Form einer Geländevorlage und als Ziel für einen Korridor oder eine Feature-Vorlage, überall dort, wo eine Feature-Linie gewählt werden kann. Die Auswahllisten markieren sie mit „(Konstruktionselement)“.
- Sie können sie ausblenden. Entfernen Sie unter **Anzeige** den Haken bei {{ui:Konstruktionselemente}}, um die Unruhe zu beseitigen. Eine ausgeblendete Linie steuert jede Vorlage, jedes Ziel und jede Beschneidung weiterhin genau wie zuvor; nur der Bildschirm ändert sich (und sie kann im ausgeblendeten Zustand nicht angeklickt werden, schalten Sie sie daher wieder ein, um sie auszuwählen).
- Sie wird standardmäßig aus gedruckten Blättern, PDF, DXF, DWG und LandXML **weggelassen**. Die Dialoge für DXF/DWG und PDF haben {{ui:Konstruktionselemente einbeziehen}}, aus, bis Sie es ankreuzen. LandXML enthält nie Konstruktionselemente.
- Entfernen Sie den Haken, und die Linie ist wieder eine gewöhnliche Linie mit der Verwendung, die sie zuvor hatte.
- Eine **Trasse** kann ebenfalls ein Konstruktionselement sein: Setzen Sie in ihren Eigenschaften den Haken bei **Konstruktionselement**. Sie wird nur als gestrichelte Achse gezeichnet, und Korridore und Ziele verwenden sie weiterhin.

Ältere Versionen öffnen die Datei und zeigen eine Konstruktionslinie als Linie, die nur gezeichnet wird.

Ein Korridor vom Typ **Korridor – Versatz-Feature-Regelquerschnitte** (siehe [Korridore als Objekte](topic:corridors#the-two-ways-to-build-a-corridor)) macht seine Fahrstreifen-, Banketts- und Böschungskanten als Versatz-Feature-Linien von der Trasse aus; ein Korridor **nach Vorlagen** nimmt seine Punkte aus Vorlagen und kann eine Feature-Linie als Ziel verwenden.

## Was die Geländemodelle damit tun

Wählen Sie die **Verwendung**:

| Verwendung | Was geschieht |
|---|---|
| Bruchkante des Bestandsgeländes | Das Bestandsgelände verläuft mit ihren Höhen durch die Linie, wie eine gezeichnete Bruchkante. |
| In den Entwurf modelliert | Eine **geschlossene** Linie wird zu einem geneigten Plateau: Das geplante Geländemodell innerhalb davon wird auf ihren Rand modelliert. Schalten Sie **Bis zum Gelände auflegen** ein, um Abtrags- und Auftragsböschungen (waagerecht zu 1 senkrecht) von ihrem Rand bis zum Gelände verlaufen zu lassen, wie ein Plateau es tut; jede Böschung beginnt auf der eigenen Höhe des Randes dort. |
| Nur gezeichnet | Sie bleibt im Plan und geht in DXF, DWG und PDF hinaus (Layer C-GRAD-FEAT, 3D-Polylinien), aber die Geländemodelle ignorieren sie. |

Volumen, Querschnitte und die 3D-Ansicht berücksichtigen Feature-Linien, die in den Entwurf modelliert werden, wie Plateaus. Jede Änderung ist ein Schritt: {{key:Mod+Z}} macht sie rückgängig.

## Feature-Gruppen

Eine Feature-Linie kann in beliebig vielen [Feature-Gruppen](topic:feature-groups) sein. Führen Sie {{ui:Zur Feature-Gruppe hinzufügen}} aus und wählen Sie eine oder mehrere Linien, um sie in eine Gruppe zu setzen oder aus ihnen eine neue Gruppe zu machen. Die Eigenschaften einer Linie sagen, in welchen Gruppen sie ist. Dasselbe gilt für [Gelände](topic:terrains): {{ui:Add to terrain}}.

## Längsfeature

Führen Sie {{ui:Längsfeature}} aus und wählen Sie eine Linie. Wählen Sie in seinem Feld die **Seite**, den Abschnitt der Linie, den Versatz an jedem Ende und wie sich die Höhen ändern (nach Gefälle, auf Höhen, nach Gefälle ab einer Höhe oder nach Gefälle bis zu einer Zielhöhe). Das Ergebnis ist eine neue Feature-Linie, deren Abstand zur gewählten Linie und deren Höhen sich entlang ihr ändern.

## Teilungsintervall und Markierungen

In den Eigenschaften einer Feature-Linie:

- **Teilungsintervall** fügt verborgene Eckpunkte entlang der geraden Abschnitte der Linie hinzu, in diesem Abstand voneinander (leer = 10 ft oder 3 m in einem metrischen Projekt; 0 = aus). Sie werden nur verwendet, um zu triangulieren, wo die Linie eine Bruchkante eines Geländes oder des Bestandsgeländes ist, sodass eine 500-ft-Linie mit zwei Eckpunkten neben einer Linie mit einem Eckpunkt alle 5 ft keine langen dünnen Dreiecke mehr erzeugt, die schlecht kontuiert werden. Die verborgenen Eckpunkte werden nie als Eckpunkte der Linie gespeichert und nie angezeigt, und ihre Höhen folgen dem Gefälle des Abschnitts. Bögen bestehen bereits aus kurzen Stücken und bleiben unverändert. Der Wert wird mit der Datei gespeichert; ältere Versionen ignorieren ihn.
- **Markierung** ist freier Text wie *Teich 1*. {{ui:Nach Filter hinzufügen…}} im Menü eines Geländes wählt Linien nach Markierung aus (siehe [Gelände aus Feature-Linien](topic:terrains)).

## Linien mit dem Team teilen

In einer Zeichnung, die aus Ihren Cloud-Dateien in CadCraft Studio geöffnet wurde, auf einem Team-Tarif, enthalten die **Eigenschaften** des Projekts (nichts ausgewählt) einen Bereich **Team** mit {{ui:Team-Linien…}}: die Linien, die Ihr Team geteilt hat, jede mit ihrer Revision, ohne dass Sie zuerst eine Feature-Linie auswählen müssen. Um eine Linie zu teilen, führen Sie {{ui:Teamlinien}} (FLTEAM) aus und wählen sie; ihr Feld teilt sie, veröffentlicht eine neue Revision, holt die des Teams oder beendet das Teilen. Außerhalb dieser Einstellung sagt das Feld, was es braucht.

## Bögen in anderen Dateien

| Datei | Was mit einer Feature-Linie mit Bögen geschieht |
|---|---|
| CivilCraft-Projekt | Genau so erhalten. |
| LandXML | Als Planelement aus Linien und Bögen mit ihren Höhen geschrieben und mit ihren Bögen wieder gelesen. Eine Feature-Linie aus einem anderen Programm kommt als **Nur gezeichnet** herein: Wählen Sie ihre **Verwendung**, um sie in ein Geländemodell zu setzen. |
| DWG und DXF | Eine 3D-Polylinie kann keinen Bogen halten, daher wird die Linie als kurze Stücke innerhalb von 0.01 jedes Bogens geschrieben. CivilCraft vermerkt in der Zeichnung außerdem, welche Stücke Bögen waren: Wenn Sie die Zeichnung als Linienwerk öffnen, bringt {{ui:Feature-Linien}} die Linien als Feature-Linien mit ihren Bögen und Verwendungen zurück. Andere Programme sehen eine gewöhnliche 3D-Polylinie. |
