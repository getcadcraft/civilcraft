---
title: Einen KI-Assistenten mit Ihrem Gelände arbeiten lassen
summary: Schalten Sie Assistenten in den Einstellungen ein, damit ein Assistent auf Ihrem Computer das offene Gelände lesen kann (Punkte, Geländemodelle, Volumen, Längsschnitte, Flurstücke), Vermessungspunkte hinzufügt, LandXML oder DWG speichert und exportiert – über CadCraft Studio. Aus, bis Sie es einschalten.
keywords: KI, Assistent, MCP, Skript, Automatisierung, Studio, Punkte, Höhe, Station, Versatz, Trasse, Volumen, Abtrag, Auftrag, Längsschnitt, Flurstück, LandXML, DWG, USD, Ordner, Berechtigungen, Trennen, Aktivität
from: 264da0b8
---

## Was Sie lernen

Wie Sie einem KI-Assistenten (jedem Assistenten, der MCP spricht) erlauben, mit dem geöffneten Gelände zu arbeiten, was er kann und was nicht, und wie Sie ihn wieder stoppen.

## Was ein Assistent in CivilCraft tun kann

| Er fragt nach | Was er erhält | Benötigt |
|---|---|---|
| Das Gelände | Name, Einheiten, Koordinatensystem, Punktgruppen, Trassen, Geländemodelle, Plateaus, Flurstücke und Rohre | Lesen |
| Vermessungspunkte | Nummer, Rechtswert, Hochwert, Höhe und Beschreibung, nach Gruppe, nach Beschreibung oder innerhalb eines Rechtecks | Lesen |
| Geländehöhen | Das Bestandsgelände (oder das modellierte Gelände) an beliebigen Punkten, die er nennt | Lesen |
| Stationen und Versätze | Station und Versatz von Punkten entlang einer Trasse oder die Koordinaten und Geländehöhe von Stationen | Lesen |
| Ein Längsschnitt | Höhen von Gelände, Entwurfslängsschnitt und modelliertem Gelände entlang einer Trasse, alle so viele Fuß oder Meter | Lesen |
| Abtrag und Auftrag | Volumen zwischen Bestandsgelände und modelliertem Gelände (ebenso jedes Plateau und jeder Korridor) oder zwischen Gelände und einer Ebene | Lesen |
| Flurstücke | Ecken, Fläche (in Acres oder Hektar), Umfang und die rechtliche Beschreibung | Lesen |
| Eine Auswahl | Die Punkte, die er nennt, werden im Plan ausgewählt, als hätten Sie sie angeklickt | Bearbeiten |
| Neue Vermessungspunkte | Punkte mit den Nummern, die er vorgibt, oder den nächsten freien. Jeder Aufruf ist ein Rückgängig-Schritt | Bearbeiten |
| Speichern | CivilCraft eigenes {{ui:Speichern}} | Speichern |
| LandXML oder DWG | Dieselben Dateien wie die Schaltflächen {{ui:LandXML}} und {{ui:DWG}} | Exportieren |
| Das Gelände in 3D | OpenUSD (.usdz, .usda oder .usdc) von Gelände, modelliertem Gelände, Plateaus und Rohren, so wie die 3D-Ansicht sie exportiert | Exportieren |
| Pflanzen und Pflanzenliste | Pflanzen, die in der Pflanzenliste unter einem beliebigen Namen gefunden werden, und die Zählwerte der Pflanzenliste | Lesen |
| Bepflanzung und Modellierung | Pflanzen, ein Beet oder eine Hecke gesetzt oder eine Plattform, ein Wall, eine Mulde oder ein Modellierungsbereich hinzugefügt, jeweils ein Rückgängig-Schritt, mit Abtrag und Auftrag | Bearbeiten |
| Eine Bewässerungsprüfung | Durchfluss jeder Zone, der Druck am Ventil und an der Versorgung, der ungünstigste Förderdruck, Laufzeiten, Probleme und die Materialliste, als Rechenhilfe, die ein Bewässerungsplaner prüft | Lesen |

Er arbeitet mit dem geöffneten Gelände. In Studio kann er außerdem in Ordner speichern und exportieren, die Sie wählen (siehe unten); ohne Ordner werden seine Dateien wie bei den Schaltflächen heruntergeladen.

## Einschalten

Assistenten erreichen CivilCraft über CadCraft Studio auf Ihrem Computer; der reine Browser hat keinen Zugang.

1. Öffnen Sie {{ui:Einstellungen}} und wählen Sie die Registerkarte **CivilCraft**.
2. Setzen Sie unter **Assistenten** den Haken bei **KI-Assistenten und Skripte dürfen CivilCraft verwenden**.
3. **Lesen** ist für Sie angehakt. Setzen Sie den Haken bei **Bearbeiten**, **Speichern** oder **Exportieren** nur dann, wenn der Assistent sie braucht.
4. Um ihm das Speichern und Exportieren in einen Ordner zu erlauben, wählen Sie unter **Ordner, die verwendet werden dürfen** die Schaltfläche {{ui:Einen Ordner hinzufügen…}} und wählen den Ordner im Dialog von Studio. {{ui:Entfernen}} nimmt ihn sofort zurück; jeder andere Pfad wird abgelehnt.
5. Verbinden Sie den Assistenten in Studio (Studio zeigt die Adresse und die Einstellungen, die Sie in ihn einfügen).

## Während ein Assistent verbunden ist

Ein Hinweis oben im rechten Feld sagt, welcher Assistent verbunden ist und was er darf. Klicken Sie auf {{ui:Trennen}}, um seine Sitzung sofort zu beenden; er muss sich dann neu verbinden, um weiterzuarbeiten.

**Aktivität**, unter **Assistenten** in den Einstellungen, listet jeden Aufruf des Assistenten auf, den neuesten zuerst, mit der Angabe, ob er funktioniert hat.

:::tip
Fragen Sie in einfachen Worten, zum Beispiel „Wie hoch ist das Gelände alle 50 Fuß entlang der Hauptstraße?“, „Wie viel Abtrag und Auftrag brauchen die Plateaus?“ oder „Füge einen Festpunkt an diesen Koordinaten hinzu“. Der Assistent liest das Gelände und antwortet oder nimmt die Änderung als einen Schritt vor, den Sie rückgängig machen können.
:::

## Ohne CivilCraft zu öffnen

Der Dateiserver von CadCraft für Assistenten (`npx @getcadcraft/mcp`) und der Befehl `cadcraft` öffnen gespeicherte CivilCraft-Projekte (`.civilcraft` oder eine ältere `.civilcraft.json`) und bearbeiten Punktdateien mit dem eigenen Code von CivilCraft, ganz ohne Fenster: dieselben Lesewerkzeuge, das Hinzufügen von Punkten, das Speichern des Projekts, LandXML und das Gelände in 3D als OpenUSD. `cadcraft convert site.civilcraft.json site.xml` schreibt LandXML über die Befehlszeile. Das Öffnen von LandXML, der DWG-Export und die Werkzeuge des Arbeitsbereichs Landschaft brauchen weiterhin das CivilCraft-Fenster.

## Ausschalten

Entfernen Sie den Haken bei **KI-Assistenten und Skripte dürfen CivilCraft verwenden**. Jeder Assistent wird sofort getrennt, und die Einstellung bleibt für das nächste Mal erhalten.

## Mit einer Übersicht beginnen, und lange Aufträge

Bevor er beginnt, kann ein Assistent, der über Studio verbunden ist, eine Übersicht anfordern: welche Apps geöffnet sind und Assistenten annehmen, was Sie in jeder erlaubt haben, was die Werkzeuge jeder App lesen, ändern, speichern oder exportieren können (eine Zeile zu jedem), welche nur prüfen, in welchen Einheiten die App arbeitet, die fertigen Abläufe dazu und welche Werkzeuge zusammengehören (zum Beispiel: eine Änderung zuerst als Vorschau ausprobieren, dann prüfen). Sie entsteht aus dem, was die Apps und Ihre erlaubten Zusatzmodule gerade anbieten, und ist daher nie veraltet.

Der Assistent erfährt auch, wenn sich diese Liste ändert. Wenn Sie eine App öffnen, Assistenten ein- oder ausschalten, die Erlaubnisse ändern oder die Werkzeuge eines Zusatzmoduls freigeben oder zurücknehmen, wird ein Assistent, der mit dem Verbindungsbefehl von Studio verbunden ist, innerhalb weniger Sekunden informiert und fragt die neue Liste von selbst ab. Einer, der über Adresse und Schlüssel verbunden ist, sieht die Änderung beim nächsten Abfragen.

Lange Aufträge zeigen, wie weit sie sind, und lassen sich anhalten. Gibt ein Assistent einen langen Aufruf auf, hört auch Studio auf zu warten und sagt der App, dass sie anhalten soll. Eine Änderung, die bereits gemacht wird, wird fertiggestellt und nie halb hinterlassen, sodass sie weiterhin ein Schritt ist, den Sie rückgängig machen können. Die Fortschrittsmeldungen erreichen Assistenten, die über den Befehlszeilenserver laufen; über Studio erreichen sie sie noch nicht.

## Siehe auch

- [Rezepte für KI-Assistenten](common:assistants-recipes): Ausgearbeitete Beispiele, jeweils mit den Werkzeugen, die sie aufrufen.
- [Eine horizontale Trasse anlegen](topic:alignment)
- [Geländemodell aufbauen und verfeinern](topic:build-surface)
- [Vermessungspunkte auswählen, kopieren und einfügen](topic:copy-paste-points)
- [CivilCraft-Einstellungen](topic:settings)
