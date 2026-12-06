---
title: Bereiche anordnen und einen zweiten Monitor verwenden
summary: Seitliche Bereiche links, rechts oder unten andocken, stapeln, als Registerkarten gruppieren, anheften oder ausblenden, über der Zeichnung schweben lassen, das Layout verdichten, die Zeilenzahl der Symbolleiste festlegen oder sie in ein eigenes Fenster auf einem anderen Bildschirm verschieben.
keywords: Bereiche, andocken, schweben, Bereich verschieben, ziehen, Layout, Registerkarten, Registerkartengruppe, stapeln, anheften, automatisch ausblenden, Bereich ausblenden, Bereich schließen, kompakt, Layoutdichte, dicht, Symbolleistenzeilen, Umbrechen, 1 Zeile, 2 Zeilen, Zeilen der Symbolleiste, zweiter Monitor, zwei Bildschirme, Doppelmonitor, mehrere Monitore, Fenster, Pop-up, Layout zurücksetzen
from: c059cb20
---

Die Bereiche neben der Zeichnung lassen sich verschieben. Ordnen Sie sie an, wie es Ihnen passt, oder geben Sie ihnen ein eigenes Fenster auf einem zweiten Monitor, damit die Zeichnung den gesamten ersten Monitor nutzen kann.

:::note
Jeder Bereich hat oben eine Titelleiste: einen schmalen Balken mit dem Namen des Bereichs, dem Menü {{ui:⋯}}, einer Anheftnadel und einer Schaltfläche zum Schließen. Versionen vor 0.7 haben nur den Namen und das Menü {{ui:⋯}}.
:::

## Einen Bereich im Fenster verschieben

1. Ziehen Sie den Bereich an seinem Namen oben.
2. Während Sie ziehen, erscheinen umrandete Flächen links, rechts und unten an der Zeichnung. Legen Sie den Bereich auf einer davon ab, um ihn dort anzudocken. Die Fläche, über der Sie sich befinden, wird dunkler.
3. Legen Sie ihn an einer anderen Stelle über der Zeichnung ab, damit er schwebt.

Bereiche können sich eine Seite teilen: Sie werden gestapelt, und jede Linie zwischen zwei von ihnen lässt sich ziehen, um den Platz aufzuteilen (bei fokussierter Linie verschieben die Pfeiltasten sie, und ein Doppelklick darauf teilt den Platz gleichmäßig auf). Ziehen Sie den inneren Rand einer angedockten Seite, um sie breiter oder schmaler zu machen; ein Doppelklick auf den Rand stellt die ursprüngliche Breite wieder her.

Ein schwebender Bereich bleibt über der Zeichnung. Verschieben Sie ihn über seinen Namen, und ändern Sie seine Größe, indem Sie die untere rechte Ecke ziehen (oder mit {{key:Tab}} zur Ecke gehen und die Pfeiltasten verwenden). Ein Doppelklick auf seinen Namen dockt ihn wieder an der Stelle an, an der er war.

:::touch
Ziehen Sie mit einem Finger auf dem Namen des Bereichs. Ziehen Sie die untere rechte Ecke eines schwebenden Bereichs mit einem Finger, um ihn in der Größe zu ändern, ebenso die Kanten zwischen angedockten Bereichen. Um ohne Ziehen zu schweben oder anzudocken, verwenden Sie das Menü {{ui:⋯}}.
:::

## Bereiche als Registerkarten gruppieren

Zwei Bereiche können sich einen Rahmen teilen und zeigen jeweils nur einen. Ziehen Sie einen Bereich an seinem Namen auf die Titelleiste eines anderen Bereichs (die Leiste ist umrandet, solange Sie darüber sind) und lassen Sie los: Der Rahmen hat nun für jeden Bereich eine Registerkarte in seiner Titelleiste. Klicken Sie auf eine Registerkarte, um diesen Bereich anzuzeigen. Mit fokussierter Registerkarte wechseln {{key:Left}} und {{key:Right}} die Registerkarten, und {{key:Home}} bzw. {{key:End}} führen zur ersten bzw. letzten.

Um einen Bereich aus der Gruppe herauszunehmen, wählen Sie {{ui:Aus der Reitergruppe herausnehmen}} in seinem Menü {{ui:⋯}} oder ziehen Sie ihn an eine andere Stelle. Wählen Sie {{ui:Als Registerkarte gruppieren mit}} und den Namen eines Bereichs, um sie ohne Ziehen zu gruppieren.

## Anheften, ausblenden und zurückholen

- Die Anheftnadel in der Titelleiste eines Bereichs macht ihn **automatisch ausblendend**: Der Bereich verlässt seine Andockstelle und wird zu einer kleinen Registerkarte an dieser Kante. Zeigen Sie auf die Registerkarte, fokussieren Sie sie oder klicken Sie sie an, und der Bereich gleitet über die Zeichnung heraus. Bewegen Sie den Mauszeiger weg (oder drücken Sie {{key:Esc}}), und er gleitet zurück. Drücken Sie die Anheftnadel erneut oder wählen Sie {{ui:Lösen}}, um ihn dauerhaft anzudocken.
- Die Schaltfläche zum Schließen oder {{ui:Diesen Bereich ausblenden}} im Menü blendet den Bereich aus und schließt seine Andockstelle. Eine gestrichelte Registerkarte an der Kante holt ihn zurück: Klicken Sie darauf, oder fokussieren Sie sie und drücken Sie {{key:Enter}}.

## Das Layout verdichten

{{ui:Einstellungen}} › {{ui:Allgemein}} › {{ui:Layoutdichte}} hat zwei Auswahlmöglichkeiten. {{ui:Komfortabel}} ist die Voreinstellung. {{ui:Kompakt}} verringert die Zeilenhöhen, den Innenabstand der Bereiche, die Schaltflächen der Symbolleiste und die Schrift der Bereiche in dieser App, damit mehr auf den Bildschirm passt. Die Einstellung wird für jede App gespeichert. Ein Touchscreen behält in beiden Fällen seine großen Schaltflächen, und ein Telefon behält sein eigenes Layout. {{ui:Layout zurücksetzen}} lässt die Dichte so, wie Sie sie eingestellt haben.

## Die Zeilen der Symbolleiste wählen

{{ui:Einstellungen}} › {{ui:Allgemein}} › {{ui:Symbolleistenzeilen}} hat drei Auswahlmöglichkeiten. {{ui:Umbrechen}} ist die Voreinstellung: Jede Werkzeuggruppe wird angezeigt, auf so vielen Zeilen, wie sie braucht. {{ui:2 Zeilen}} hält die Symbolleiste auf zwei Zeilen und {{ui:1 Zeile}} auf einer, damit die Zeichnung mehr Höhe bekommt. Die Gruppen, die nicht passen, lassen sich innerhalb der Symbolleiste seitlich scrollen (mit dem Mausrad, einer Zwei-Finger-Wischbewegung oder {{key:Tab}} bis zu einem Werkzeug). Eine Symbolleiste, die bereits in zwei Zeilen passt, bleibt unter {{ui:2 Zeilen}} unverändert, weil ein Raster sie nur höher machen würde. Im Labor (Vorschau) gibt es eine vierte Auswahlmöglichkeit, {{ui:Automatisch}}: Die Symbolleiste bleibt unverändert, solange sie in eine oder zwei Zeilen passt, und klappt auf eine seitlich scrollbare Zeile zusammen, wenn sie drei bräuchte, etwa wenn ein Layout sie auf einem Laptop-Bildschirm neben die Werkzeugpalette stellt. Bei TakeoffCraft ist dies der Ausgangszustand. Die Auswahl wird für jede App gespeichert. Ein Touchscreen und ein Telefon behalten ihr eigenes Layout. CadCraft hat eine eigene Einstellung für seine Symbolleiste unter {{ui:Einstellungen}} › {{ui:CadCraft}}.

## Die Tastatur verwenden

Das Schaltflächenmenü {{ui:⋯}} jedes Bereichs öffnet ein Menü: {{ui:Links andocken}}, {{ui:Rechts andocken}}, {{ui:Unten andocken}}, {{ui:Über der Zeichnung schweben}}, {{ui:Am Rand anheften}}, {{ui:Diesen Bereich ausblenden}}, {{ui:Als Registerkarte gruppieren mit}} einem anderen Bereich, {{ui:In ein neues Fenster verschieben}} und {{ui:Zurücksetzen}}. Gehen Sie mit {{key:Tab}} zur Schaltfläche, drücken Sie {{key:Enter}}, bewegen Sie sich mit den Pfeiltasten und drücken Sie erneut {{key:Enter}}. {{key:Esc}} schließt das Menü.

## Die Bereiche auf einem zweiten Monitor

1. Wählen Sie {{ui:⋯}} bei einem Bereich und dann {{ui:Alle Bereiche in ein neues Fenster verschieben}}. Sie können auch {{ui:Bereiche in ein neues Fenster verschieben}} in {{ui:Einstellungen}} wählen.
2. Ein kleines Fenster öffnet sich mit den Bereichen darin. Ziehen Sie es auf Ihren anderen Monitor und machen Sie es so groß, wie Sie möchten.
3. Arbeiten Sie weiter: Die Bereiche wirken wie zuvor auf die Zeichnung, und die Zeichnung füllt das Hauptfenster aus.

Tastenkürzel funktionieren weiter, solange das Bereichsfenster im Vordergrund ist: Tasten, die Sie dort drücken, gehen an die Zeichnung, außer wenn Sie in ein Feld schreiben. Fragen und Dialogfelder der App öffnen sich weiterhin im Hauptfenster; schauen Sie dort nach, wenn eines erscheint. Das Erscheinungsbild und die Schriftgröße der Bereiche folgen dem Hauptfenster.

:::chromium
Chrome und Edge können das Fenster für Sie auf dem anderen Bildschirm platzieren. Schließen Sie einen zweiten Bildschirm an und wählen Sie im Bereichsfenster {{ui:Auf meinen anderen Bildschirm legen}} (oder {{ui:Bereiche auf meinen anderen Bildschirm legen}} im Menü {{ui:⋯}} eines Bereichs). Der Browser fragt einmal, ob diese Website Ihre Bildschirme sehen darf. Nachdem Sie das erlaubt haben, öffnet sich das Bereichsfenster jedes Mal auf diesem Bildschirm.
:::

:::firefox safari
Ziehen Sie das Bereichsfenster selbst auf den anderen Monitor. Beim nächsten Mal öffnet es sich an derselben Stelle und in derselben Größe.
:::

## Mehr als ein Bereichsfenster

Jeder Bereich kann ein eigenes Fenster haben: bis zu vier Bereichsfenster, zum Beispiel eines pro Monitor.

- Im Menü {{ui:⋯}} eines Bereichs öffnet {{ui:In ein neues Fenster verschieben}} ein weiteres Fenster für diesen Bereich, und {{ui:In Bereichsfenster 2 verschieben}} (und so weiter) verschiebt ihn in ein bereits geöffnetes. Das zweite Fenster heißt „Bereiche 2“.
- Ziehen Sie einen Bereich an seinem Namen von einem Fenster in ein anderes: Lassen Sie ihn über dem Hauptfenster los, um ihn dort anzudocken (die umrandeten Flächen erscheinen, solange Sie darüber sind) oder um ihn schweben zu lassen, und über einem anderen Bereichsfenster, um ihn dorthin zu verschieben. Lassen Sie ihn an einer anderen Stelle los, bleibt er, wo er war.
- Ein Bereichsfenster ohne verbleibende Bereiche schließt sich von selbst.

Nach einem Neuladen bietet die App Ihnen Ihre Bereichsfenster wieder an. Browser öffnen pro Klick ein Fenster, daher wählen Sie {{ui:Nächstes öffnen}} einmal für jedes Fenster.

## Dasselbe Verfahren für jeden Teil eines Layouts

Das Menüband, die Werkzeugpalette, die Werkzeugzeilen und die Statusleiste lösen sich auf dieselbe Weise wie ein Bereich in ein eigenes Fenster: Öffnen Sie das Menü {{ui:⋯}} des Teils und wählen Sie {{ui:In ein neues Fenster verschieben}}. {{ui:Zurücksetzen}} (oder das Schließen des Fensters) bringt ihn zurück an seinen Platz. Tasten, die Sie in diesem Fenster drücken, erreichen die App, wie aus dem Bereichsfenster. Jeder Teil hat ein solches Menü.

## Ein Dialogfeld verschieben

Jedes Dialogfeld lässt sich aus dem Weg der Zeichnung verschieben: Drücken Sie auf seine Titelleiste und ziehen Sie. Das Dialogfeld merkt sich, wo Sie es gelassen haben, jedes für sich, und kehrt beim nächsten Öffnen an diese Stelle zurück. Ein Doppelklick auf die Titelleiste zentriert es wieder.

Von der Tastatur aus drücken Sie {{key:Alt}}+{{key:Shift}}+eine Pfeiltaste, während der Fokus im Dialogfeld liegt, um es in 16-Pixel-Schritten zu verschieben; fügen Sie {{key:Ctrl}} hinzu, um in 64-Pixel-Schritten zu verschieben. Ein Dialogfeld, das nach einem kleineren Fenster oder Bildschirm außerhalb des sichtbaren Bereichs liegt, wird zurückgeholt.

Auf einem Telefon bleiben Dialogfelder als vollbreite Blätter und lassen sich nicht verschieben.

In CadCraft Studio hat das Dialogfeld {{ui:Als PDF plotten}} von CadCraft, das Sie während der Arbeit geöffnet lassen können, in seiner Titelleiste eine Schaltfläche {{ui:In eigenem Fenster öffnen}}. Das Dialogfeld wechselt in ein eigenes Fenster, das Sie auf einen anderen Monitor legen können. Das Schließen des Dialogfelds schließt das Fenster, und das Schließen des Fensters schließt das Dialogfeld.

## Die Bereiche zurücksetzen

- Wählen Sie im Bereichsfenster {{ui:Bereiche zurücksetzen}} oder schließen Sie es einfach. Die Bereiche kehren an ihren früheren Platz zurück.
- Das Schließen oder Neuladen des Hauptfensters schließt auch das Bereichsfenster. Wenn die App wieder startet, meldet sie, dass Ihre Bereiche in einem eigenen Fenster waren. Wählen Sie {{ui:Öffnen}}, um das Fenster zurückzuholen, oder {{ui:Hier behalten}}.
- {{ui:Einstellungen}} › {{ui:Allgemein}} › {{ui:Layout zurücksetzen}} setzt jeden Bereich an seinen ursprünglichen Platz zurück.

:::tip
Wenn beim Verschieben von Bereichen in ein neues Fenster nichts geöffnet wird, hat der Browser das Pop-up blockiert. Die App sagt das und lässt die Bereiche, wo sie waren. Erlauben Sie Pop-ups für getcadcraft.com und versuchen Sie es dann erneut.
:::

Das Layout wird für jede App in diesem Browser zusammen mit Ihren übrigen Einstellungen gespeichert.
