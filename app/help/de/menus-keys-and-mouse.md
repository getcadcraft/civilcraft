---
title: Menüs, Tasten und Maus
summary: Wählen Sie eine Menüart, die zu Ihrer bisherigen Arbeitsweise passt, geben Sie jedem Befehl eine eigene Taste, verschieben Sie Befehle zwischen den Registerkarten des Menübands und legen Sie fest, was das Mausrad und die Maustasten im Plan und in 3D tun.
keywords: Menüart, Menüs, Menüband, Tiefbau-Menüband, Symbolleiste, Befehlszeile, Klassisches Zeichnen, Tastenkürzel, Hotkeys, Tasten, anpassen, neu belegen, Maus, Rad, Zoomrichtung, mittlere Taste, rechte Taste, verschieben, umkreisen, exportieren, importieren, Umstieg, vertraut
from: bd451dd1
---

Die Befehle von CivilCraft sind dieselben, auf welchem Weg Sie sie erreichen. Eine **Menüart** legt nur fest, wo sie auf dem Bildschirm stehen, wie sie dort heißen und mit welchen Tasten sie ausgeführt werden, damit Sie Ihre gewohnten Abläufe beibehalten können. Wählen Sie eine unter {{ui:Einstellungen}} ({{key:Mod+,}}) › {{ui:CivilCraft}} › {{ui:Menüs, Tasten und Maus}}; die Änderung wirkt sofort, und dieser Browser merkt sie sich.

## Die drei Arten

| Art | Was Sie erhalten |
|---|---|
| {{ui:CivilCraft}} | Die eigene Symbolleiste von CivilCraft ({{ui:Datei}}, {{ui:Bearbeiten}}, {{ui:Ansicht}}, {{ui:Exportieren}}, {{ui:Geländemodell}}, {{ui:Planung}}, {{ui:GIS}}) und Einzeltasten: {{key:A}} Trasse, {{key:G}} Plateau, {{key:P}} Rohre, {{key:B}} Bruchkante, {{key:O}} Grenze, {{key:L}} Feature-Linie, {{key:R}} Längsschnitt, {{key:X}} Querprofile, {{key:E}} Gefälle, {{key:D}} 3D, {{key:F}} Einpassen, {{key:V}} Wählen. Der Ausgangspunkt. |
| {{ui:Klassisches Zeichnen}} | Ein kleines Menüband ({{ui:Start}}, {{ui:Geometrie}}, {{ui:Geländemodelle}}, {{ui:Grundstück}}, {{ui:Korridore}}, {{ui:Entwässerung und Versorgung}}, {{ui:Einfügen}}, {{ui:Ausgabe}}: dieselben Werkzeuge auf denselben Registerkarten wie beim Tiefbau-Menüband) und eine Befehlszeile für alle, die Befehle eintippen: ALIGNMENT, PAD, PIPE, FEATURELINE, BREAKLINE, FLTRIM, FLEXTEND, FLBREAK, FLJOIN, FLTERRAIN, FLGROUP, FLOFFSET, FLSLOPE, FLLONG, FLTEAM, PROFILE, SECTIONS, U (Rückgängig), ZOOM, 3D, PLOT, LANDXML, XATTACH, MAPIMPORT, HELP. Beginnen Sie irgendwo zu tippen, dann gehen die Buchstaben in die Befehlszeile; {{key:Enter}} führt aus, {{key:Enter}} ohne Eingabe wiederholt den letzten Befehl, {{key:Esc}} leert sie. Die mittlere Taste verschiebt den Plan; in 3D umkreisen {{key:Shift}} und die mittlere Taste, und ein Ziehen mit der linken oder rechten Taste bewirkt nichts. |
| {{ui:Tiefbau-Menüband}} | Registerkarten mit großen Schaltflächen, so wie Tiefbauprogramme ihre Werkzeuge gruppieren: {{ui:Start}} (Geländedaten, Messen und die wenigen Werkzeuge, die zu keiner Fachrichtung passen), {{ui:Geometrie}} (Punkte, Trassen, Längsschnitte, Querprofile und Probenlinien, Import und Export), {{ui:Geländemodelle}} (Bruchkante, Grenze, Terrains, Geländevorlagen, Zusammenführen und Beschneiden, Höhenlinien des Geländes, Modellierungen, Messen und Erdarbeiten), {{ui:Grundstück}} (Plateau, Parkplatz, Zäune, Rampe, Feature-Linie, Feature-Gruppen und die Gruppe Feature-Linien: {{ui:Zu Gelände hinzufügen}}, {{ui:Zur Feature-Gruppe hinzufügen}}, {{ui:Gestufter Versatz}}, {{ui:Böschung bis Oberfläche}}, {{ui:Längsfeature}}, {{ui:Linie stutzen}}, {{ui:Linie dehnen}}, {{ui:Linie brechen}}, {{ui:Linien verbinden}}, {{ui:Linie umkehren}} und {{ui:Teamlinien}}), {{ui:Korridore}} (Korridore, Korridorvorlagen, Straßen- und Schienenwerkzeuge), {{ui:Entwässerung und Versorgung}} (Rohre, Regen, Becken, Flüsse; Versorgungsnetze, Versorgungsläufe, Wasserleitungen), {{ui:Ändern}}, {{ui:Geolokalisierung}}, {{ui:Ansicht}} und {{ui:Ausgabe}}, mit einem Menü {{ui:Datei}} und Schnellschaltflächen rechts. Die Einzeltasten bleiben. Die mittlere Taste verschiebt den Plan; in 3D verschiebt die mittlere Taste, {{key:Shift}} mit der mittleren Taste umkreist, und ein Ziehen mit der linken oder rechten Taste bewirkt nichts. |

Jede Art behält die {{key:Mod}}-Tasten: {{key:Mod+Z}}, {{key:Mod+Y}}, {{key:Mod+S}}, {{key:Mod+O}}, {{key:Mod+P}}, {{key:Mod+C}}, {{key:Mod+X}}, {{key:Mod+V}}, {{key:Mod+D}}, {{key:Mod+A}}.

:::tip
Eine Taste, die zum eigenen Layout von CivilCraft gehört, aber in Ihrer Art einem anderen Befehl zugewiesen wurde, tut nichts, und die Statuszeile sagt, wohin ihr Befehl gewandert ist („In Meine Tasten ist Plateau Strg+Alt+G“). {{key:Delete}}, {{key:Esc}}, {{key:Enter}}, {{key:Tab}}, {{key:Space}} und die Pfeiltasten behalten immer ihre Bedeutung, und während Sie eine Linie zeichnen, behalten ihre Punkte ihre Tasten ({{key:Backspace}}, {{key:Enter}}).
:::

## Was sich mit der Art ändert

Eine Art ändert mehr als den Ort der Schaltflächen. Sie kann auch Ihre Tastenkürzel ändern und festlegen, was die Maustasten tun. Unter den Kärtchen der Arten zeigt {{ui:Einstellungen}}, was die gewählte Art bewirkt: was auf dem Bildschirm steht, was ein Ziehen in 3D tut, welche Tasten verschieben, das Rad und die Tastatur. Die Bildschirmanordnung unter {{ui:Einstellungen}} › {{ui:Global}} › {{ui:Layout}} ist eine eigene Wahl: Ein Layout mit „Ribbon“ im Namen ist nicht dasselbe wie eine Menüband-Art.

:::tip
**Dreht ein Linksziehen das 3D-Modell nicht mehr?** {{ui:Klassisches Zeichnen}} und {{ui:Tiefbau-Menüband}} tun dies absichtlich, wie die Programme, denen sie folgen. In diesen Arten halten Sie {{key:Shift}} und ziehen mit der mittleren Taste, um zu umkreisen, oder verwenden Sie den Ansichtswürfel. Um das Umkreisen mit dem Linksziehen zurückzuholen, wählen Sie die eigene Art der App (die erste Kachel) oder klicken Sie auf {{ui:Anpassen…}}, öffnen {{ui:Maus}} und stellen die linke Taste unter {{ui:Ziehen in den 3D-Ansichten}} auf Umkreisen.
:::

## Eigene Anpassung

1. Wählen Sie die Art, die Ihrem Wunsch am nächsten kommt, und klicken Sie dann auf {{ui:Anpassen…}}.
2. Suchen Sie unter {{ui:Tasten und Menüs}} einen Befehl (das Suchfeld hilft). Klicken Sie auf {{ui:Schlüssel hinzufügen}} und drücken Sie die Taste, oder zwei Tasten nacheinander für ein Zwei-Buchstaben-Kürzel. Klicken Sie auf eine Taste, um sie zu entfernen.
3. Bei einem Menüband bringt {{ui:Wo er steht}} den Befehl auf eine andere Registerkarte und Gruppe, in das Menü {{ui:Datei}} oder zu {{ui:Nur Tasten}}.
4. Unter {{ui:Maus}} legen Sie das Rad fest, die Tasten, die den Plan verschieben, und was jede Taste in der 3D-Ansicht tut.
5. Geben Sie der Art einen Namen und klicken Sie auf {{ui:Speichern}}.

Das Speichern einer eingebauten Art erzeugt Ihre eigene Kopie („Mein Tiefbau-Menüband“); die eingebaute ändert sich nie. Eine Taste, die zwei Befehlen zugewiesen ist, oder eine, die vor einem Zwei-Buchstaben-Kürzel ausgeführt würde, das Sie tippen könnten, wird rot angezeigt und muss behoben werden, bevor Sie speichern können.

## Maus

- **Mausrad**: {{ui:Nach oben scrollen vergrößert}} (der Ausgangspunkt) oder {{ui:Nach oben scrollen verkleinert}}, und wie schnell, im Plan und in 3D. Eine Spreizbewegung auf dem Trackpad zoomt immer in die Richtung, in der sich Ihre Finger bewegen.
- **Plan verschieben mit**: der mittleren Taste, der rechten Taste oder beiden. {{key:Space}} und Ziehen verschiebt ebenfalls. Die linke Taste wählt und zeichnet immer.
- **Ziehen in der 3D-Ansicht**: {{ui:Jede Ansicht für sich}} behält die Tasten von CivilCraft bei (links umkreist, rechts verschiebt). Oder stellen Sie jede Taste auf Umkreisen, Verschieben, Zoomen oder nichts; {{key:Shift}} mit der Taste tauscht Umkreisen und Verschieben. Ein Klick ohne Ziehen wählt weiterhin aus.

## Mitnehmen

{{ui:Export}} speichert die verwendete Art als kleine Datei `.ccinput.json`; {{ui:Import…}} fügt eine hinzu, etwa von einem anderen Computer oder von einer Kollegin oder einem Kollegen. Eine importierte Datei kann nur auf Befehle von CivilCraft selbst zeigen: Alles andere darin wird weggelassen und in der Statuszeile gezählt. {{ui:Diesen Stil löschen}} entfernt eine eigene Art.

:::note
Diese Einstellungen bleiben in diesem Browser. {{ui:Diesen Stil in jeder App verwenden}} unter den Kärtchen der Arten bewirkt, dass jede App in ihrer passenden Art öffnet (ihrer eigenen Symbolleiste, einem Menüband oder Klassischem Zeichnen), mit den Änderungen, die Sie in jeder vorgenommen haben. CivilCraft hat keine Menüleisten-Art: Wenn für jede App die Menüleiste einer anderen App gewählt ist, behält CivilCraft seine eigene Symbolleiste.
:::

Siehe auch: [Tasten und Maus](topic:keyboard) · [CivilCraft-Einstellungen](topic:settings) · [Umstieg von anderer Tiefbausoftware](topic:coming-from)
