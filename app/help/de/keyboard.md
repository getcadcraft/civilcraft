---
title: Tasten und Maus
summary: Jeder Tastenkurzbefehl und jede Aktion mit Maus, Trackpad und Touch in CivilCraft, gruppiert, mit den Unterschieden von Browser und Plattform.
keywords: Tastatur, Kurzbefehle, Tastenkürzel, Tasten, Maus, Trackpad, Touch, verschieben, zoomen, Pinch, Rad, Rechtsklick, Mac, Befehlstaste
from: b6a25bd3
---

Einzeltasten funktionieren, wenn Sie nicht in ein Feld tippen. Kurzbefehle mit {{key:Mod}} verwenden Command auf einem Mac und sonst Strg. Siehe auch [Tasten im Browser](common:keys).

## Dateien und Bearbeiten

| Taste | Aktion |
|---|---|
| {{key:Mod+O}} | Eine Punktdatei, LandXML oder ein Projekt öffnen |
| {{key:Mod+S}} | Das Projekt speichern (lädt eine `.civilcraft`-Datei herunter) |
| {{key:Mod+P}} | Den Plan als PDF plotten (öffnet den Plotdialog, nicht den Druck des Browsers) |
| {{key:Mod+Z}} | Rückgängig |
| {{key:Mod+Y}} | Wiederholen |
| {{key:Delete}} | Die gewählten Vermessungspunkte, Trasse, Plateau, Bauwerk, Rohr oder PVI löschen |
| {{key:Mod+C}} | Die gewählten Vermessungspunkte kopieren (auch als Punktzeilen für eine Tabellenkalkulation) |
| {{key:Mod+X}} | Die gewählten Vermessungspunkte ausschneiden |
| {{key:Mod+V}} | Punkte einfügen: Sie folgen dem Zeiger, klicken Sie, wo sie hinkommen |
| {{key:Mod+Shift+V}} | An gleicher Position einfügen: an den eigenen Koordinaten der Punkte |
| {{key:Mod+D}} | Die gewählten Punkte duplizieren: Eine Kopie folgt dem Zeiger |
| {{key:Mod+A}} | Alle Vermessungspunkte auswählen |
| {{key:Esc}} | Auswahl aufheben (und ein Einfügen abbrechen) |

{{key:Mod+S}}, {{key:Mod+O}} und {{key:Mod+P}} funktionieren auch, während Sie in ein Feld tippen. {{key:Mod+Z}} und {{key:Mod+Y}} in einem Textfeld machen stattdessen Ihre Eingabe rückgängig, wie üblich, und ebenso {{key:Mod+C}}, {{key:Mod+X}}, {{key:Mod+V}} und {{key:Mod+A}}: In einem Feld kopieren, ausschneiden, einfügen und markieren sie seinen Text. Ist Text auf der Seite gewählt (in einem Feld), kopiert {{key:Mod+C}} diesen Text. {{key:Mod+Shift+Z}} bewirkt in CivilCraft nichts: Verwenden Sie {{key:Mod+Y}} oder die Schaltfläche {{ui:Wiederholen}}.

:::mac
Die Taste mit der Beschriftung **delete** wirkt im Browser wie {{key:Backspace}}. Um eine Auswahl zu löschen, drücken Sie {{key:Delete}} (Fn und Delete) oder wählen Sie {{ui:Löschen}} im Menü {{ui:Mehr}} der Werkzeugleiste.
:::

## Werkzeuge

| Taste | Werkzeug |
|---|---|
| {{key:V}} | {{ui:Wählen}} |
| {{key:M}} | {{ui:Messen}}: Strecken, Flächen und Neigungen im Plan ([Messen](topic:measure)) |
| {{key:A}} | {{ui:Trasse}} |
| {{key:G}} | {{ui:Plateau}} |
| {{key:P}} | {{ui:Rohre}} |
| {{key:B}} | {{ui:Bruchkante}} |
| {{key:O}} | {{ui:Grenze}} |
| {{key:R}} | Längsschnittansicht ein- oder ausblenden |
| {{key:I}} | {{ui:PVIs hinzufügen}} ein- oder ausschalten (öffnet die Längsschnittansicht, wenn sie geschlossen ist) |
| {{key:F}} | {{ui:Einpassen}}: alles anzeigen |
| {{key:D}} | {{ui:3D}}: das Gelände in 3D zeigen oder zurück zum Plan |
| {{key:E}} | Gefälle und Höhen entlang jeder Feature-Linie ein- oder ausblenden (nur auf dem Bildschirm) |

Drücken Sie die Taste des aktiven Werkzeugs erneut, geht es zurück zu {{ui:Wählen}}. Buchstaben mit Shift tun nichts.

## Beim Zeichnen

| Taste | Aktion |
|---|---|
| {{key:Enter}} | Die Trasse, das Plateau, den Rohrlauf, die Bruchkante oder die Begrenzung beenden |
| {{key:Backspace}} | Den zuletzt angeklickten Punkt entfernen |
| {{key:C}} | Feature-Linie: Tangentialbögen ein- oder ausschalten (eingeschaltet: jeder angeklickte Eckpunkt ist ein PI mit einem Bogen des Radius in der Leiste) |
| {{key:R}} | Feature-Linie, mit eingeschalteten Bögen: den Radius aus einem Punkt nehmen, durch den der Bogen läuft |
| {{key:Esc}} | Das Zeichnen (oder das Einfügen) abbrechen; wird es erneut gedrückt (oder ist nichts gezeichnet), geht es zurück zu {{ui:Wählen}} und die Auswahl wird geleert |

## Plan-Ansicht

| Taste oder Aktion | Ergebnis |
|---|---|
| Rad | Am Zeiger hinein- oder herauszoomen |
| Ziehen auf leerer Fläche | Verschieben (in jedem Werkzeug; ein kurzer Klick klickt weiterhin; mit gehaltener {{key:Shift}} zieht es ein Auswahlrechteck) |
| Ziehen mit der mittleren Taste | Verschieben |
| Ziehen mit der rechten Taste | Verschieben (es öffnet sich kein Menü) |
| {{key:Space}} und Ziehen | Verschieben |
| Klick | Auswählen (mit {{ui:Wählen}}) oder einen Punkt setzen (mit einem Zeichenwerkzeug) |
| {{key:Shift}} und Klick | Einen Vermessungspunkt zur Auswahl hinzufügen oder daraus entfernen |
| {{key:Shift}} und Ziehen | Ein Rechteck ziehen: Die Vermessungspunkte darin werden zur Auswahl hinzugefügt. Ziehen Sie um sie herum für ein [Lasso](topic:lasso-selection) |
| {{key:Space}} beim Ziehen eines Lassos | Fenster, dann Kreuzen, dann Zaun |
| Klick beim Einfügen | Die eingefügten Punkte dorthin setzen ({{key:Enter}} setzt sie an ihre eigenen Koordinaten) |
| Einen Griff ziehen | Einen PI, eine Plateauecke oder ein Bauwerk verschieben (ein Rückgängig-Schritt) |
| {{key:Up}} {{key:Down}} {{key:Left}} {{key:Right}} | Verschieben, wenn der Plan den Fokus hat (zuerst hineinklicken) |
| {{key:Plus}} und {{key:Minus}} | In der Mitte hinein- und herauszoomen, wenn der Plan den Fokus hat |

Die Taste = zoomt wie {{key:Plus}}, Sie brauchen also kein Shift.

## Längsschnittansicht

| Aktion | Ergebnis |
|---|---|
| Klick mit eingeschaltetem {{ui:PVIs hinzufügen}} | Dort einen PVI hinzufügen |
| Klick auf einen PVI | Ihn auswählen |
| Einen PVI ziehen | Ihn verschieben (ein Rückgängig-Schritt) |
| {{key:Delete}} oder {{key:Backspace}} | Den gewählten PVI entfernen ({{key:Backspace}} nur, wenn die Längsschnittansicht den Fokus hat) |

Die Längsschnittansicht zoomt und verschiebt sich nicht.

## Bildschirm und Hilfe

| Taste | Aktion |
|---|---|
| {{key:F1}} | Diese Hilfe öffnen oder schließen (das Seitenfeld); {{ui:Hilfe}} in der App-Leiste tut dasselbe |
| {{key:Esc}} | Das Hilfefeld schließen, wenn es offen ist |
| {{key:Ctrl+Shift+F}} | Die Bildschirmmodi durchschalten: Vollbild, Vollbild mit ausgeblendeten Leisten, normal |
| {{key:Esc}} | Vollbild verlassen (die eigene Taste des Browsers) |

{{key:F1}} erreicht die Hilfe, bevor CivilCraft es sieht, sodass es in jedem Werkzeug funktioniert. Auf den meisten Mac-Tastaturen drücken Sie fn zusammen mit F1 oder klicken auf {{ui:Hilfe}}. {{key:Ctrl+Shift+F}} verwendet auf jeder Plattform die Strg-Taste, auch auf einem Mac. Wie Sie in dieser Hilfe suchen, steht unter [Die Hilfe verwenden](common:help).

## Maus, Trackpad und Touch

:::mouse
- Das Rad zoomt am Zeiger. Eine Maus mit frei drehendem Rad zoomt schnell: Geben Sie kurze Drehungen.
- Verschieben Sie mit jedem Ziehen auf leerer Fläche, der mittleren Taste, der rechten Taste oder {{key:Space}} und Ziehen.
:::

:::mac
Auf einem Mac-Trackpad:

- Zwei-Finger-Scrollen **zoomt** (es verschiebt nicht), und Spreizen zoomt ebenfalls.
- Zum Verschieben drücken Sie mit einem Finger auf leere Fläche und ziehen oder halten {{key:Space}} und ziehen.
- Ein Zwei-Finger-Klick (Rechtsklick) öffnet kein Menü und tut für sich allein nichts.
:::

:::touch
Auf einem Touchscreen:

- Die erste Berührung macht Schaltflächen und Menüzeilen fingergerecht.
- Tippen Sie zum Auswählen oder zum Setzen eines Punktes; ein Finger, der auf leerer Fläche zieht, verschiebt. Ein Tippen kann leicht wackeln: Es verschiebt erst, wenn sich der Finger etwa 10 Pixel bewegt hat.
- Zwei Finger spreizen zum Zoomen und bewegen sich zusammen zum Verschieben.
- Einen Griff oder einen PVI ziehen Sie mit einem Finger. Griffe haben einen Fingerbreit Spielraum.
- Während Sie eine Trasse, ein Plateau, eine Bruchkante, eine Begrenzung, einen Rohrlauf, eine Feature-Linie oder eine Parzelle zeichnen, bietet eine Leiste über dem Plan {{ui:Fertig}} ({{key:Enter}}), {{ui:Punkt zurück}} ({{key:Backspace}}) und {{ui:Abbrechen}} ({{key:Esc}}) an. Ein langes Drücken (eine halbe Sekunde ohne Bewegung) beendet ebenfalls.
- In {{ui:Wählen}} fügt ein langes Drücken auf einen Vermessungspunkt ihn zur Auswahl hinzu oder entfernt ihn, wie {{key:Shift}}+Klick es tut.
- In der 3D-Ansicht kreist ein Finger, zwei Finger spreizen und verschieben, und ein Tippen wählt aus.
- Bei Touch gibt es kein Schweben, daher aktualisieren sich die Anzeigen der Statusleiste nur, während ein Finger aufliegt.
:::

## Tasten des Browsers, die gewinnen

Einige Tasten gehören dem Browser und erreichen CivilCraft nie, zum Beispiel {{key:Mod+W}} (Tab schließen), {{key:Mod+T}} (neuer Tab), {{key:Mod+N}} (neues Fenster) und {{key:F11}} (Vollbild in Windows- und Linux-Browsern). CivilCraft verwendet sie nicht. Öffnet ein Kurzbefehl stattdessen etwas im Browser, klicken Sie einmal in den Plan, damit die Seite den Fokus hat, und versuchen Sie es erneut.

## Wo Verschieben zu finden ist

Es gibt keinen Befehl Verschieben: Wählen Sie {{ui:Wählen}} und ziehen Sie einen Punkt oder einen Eckpunkt, oder bearbeiten Sie seine Koordinaten in {{ui:Eigenschaften}}. Siehe [Punkte bearbeiten](topic:edit-points).
