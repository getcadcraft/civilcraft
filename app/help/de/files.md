---
title: Dateien öffnen, speichern und exportieren
summary: Punktdateien, LandXML und CivilCraft-Projekte hinein; Projekte, LandXML, DXF und PDF hinaus; was jede Datei enthält, wohin die Dateien gehen und was sich offline ändert.
keywords: öffnen, speichern, exportieren, importieren, Dateiformate, csv, txt, landxml, xml, dxf, pdf, json, Download, Projektdatei
from: 47e5e581
---

CivilCraft öffnet Dateien von Ihrem Computer und speichert, indem es Dateien auf Ihren Computer zurücklädt. Nichts wird hochgeladen, und nichts wird auf einem Server aufbewahrt. Siehe auch [Ihre Dateien](common:your-files).

## Was es öffnet

Klicken Sie auf {{ui:Öffnen}} (oder drücken Sie {{key:Mod+O}}) und wählen Sie eine Datei, oder ziehen Sie die Datei aus {{pick:mac=Finder|windows=Datei-Explorer|linux=Ihrem Dateimanager}} auf den Plan. Eine Datei nach der anderen; Dateien über 200 MB werden abgelehnt. Eine LandXML- oder Projektdatei über 32 MB wird in Stücken von etwa 4 MB gelesen, nie als ein Textblock; während eine LandXML-Datei geöffnet wird, rechnen Sie mit etwa dem 13-Fachen der Dateigröße im Arbeitsspeicher (eine 69-MB-Datei brauchte in unserem Test etwa 0,9 GB).

| Art | Dateinamen | Was geschieht |
|---|---|---|
| Punktdatei | `.csv`, `.txt`, `.pnt`, `.xyz` (jede Textdatei) | Der Dialog **Punkte importieren** öffnet sich. Die Punkte ersetzen die Punkte des Projekts; Trassen, Plateaus und Rohre bleiben. |
| LandXML | `.xml`, `.landxml` | Aus der Datei wird ein **neues Projekt** erstellt (Sie werden zuvor gefragt, wenn das aktuelle nicht gespeicherte Änderungen hat). |
| CivilCraft-Projekt | `.civilcraft` (eine ältere `.civilcraft.json` oder jedes `.json`-Projekt öffnet sich ebenfalls) | Das Projekt öffnet sich so, wie es gespeichert wurde (Sie werden zuvor gefragt, wenn das aktuelle nicht gespeicherte Änderungen hat). |

CivilCraft entscheidet nach der Dateiendung, dann nach den ersten Zeichen: Text, der mit `{` beginnt, wird als Projekt gelesen, Text, der mit `<` beginnt, als LandXML, alles andere als Punktdatei. Eine Datei, die das Öffnen-Feld grau darstellt, kann dennoch auf den Plan gezogen werden.

:::note
Das Importieren einer Punktdatei in ein Projekt, das bereits Punkte hat, ersetzt sie ohne Rückfrage, und es löscht den Rückgängig-Verlauf (das Öffnen jeder Datei ist ein neuer Anfang für Rückgängig). Stammte das Geländemodell aus LandXML, schaltet das Importieren von Punkten es wieder auf ein aus den Punkten gebautes Geländemodell um. Speichern Sie zuerst, wenn Sie die alten Punkte womöglich zurückwollen.
:::

Einzelheiten: [Punktdateiformate](topic:point-file-formats), [LandXML: was gelesen und geschrieben wird](topic:landxml-reference).

## Was es speichert

{{ui:Schließen}} in der Gruppe {{ui:Datei}} schließt das geöffnete Projekt und lässt ein leeres zurück; vorher wird gefragt, wenn es nicht gespeicherte Änderungen gibt.

{{ui:Speichern}} ({{key:Mod+S}}) schreibt zwei Dateien nebeneinander, benannt nach **Name** im linken Feld: `<name>.civilcraft`, das Projekt, das Sie weiter bearbeiten, und `<name>.ifc`, dasselbe Entwurfsmodell als IFC 4.3 für alle anderen (siehe [IFC-Export und -Import](topic:ifc)). Jede Datei verweist auf die andere, und die IFC trägt außerdem eine komprimierte Kopie des Projekts, sodass eine IFC, die allein versendet wird, weiterhin vollständig und bearbeitbar geöffnet werden kann.

- **In Studio** werden beide Dateien nebeneinander am selben Ort geschrieben.
- **In Chrome und Edge** fragt das erste Speichern nach einem Ordner und schreibt beide hinein; spätere Speicherungen gehen in denselben Ordner. Brechen Sie die Ordnerfrage ab, um beide stattdessen herunterzuladen.
- **In anderen Browsern** werden beide Dateien heruntergeladen, zuerst die Projektdatei.

Beim Öffnen einer der beiden Dateien wird nach der anderen gesucht. Öffnen Sie beide zusammen (oder ziehen Sie beide), oder öffnen Sie eine: In Studio wird die andere im selben Ordner gefunden; in einem Browser fragt CivilCraft, ob Sie sie hinzufügen möchten, oder ob Sie mit der einen weitermachen wollen. Hat ein anderes Programm die IFC verändert, nachdem CivilCraft sie gespeichert hat, oder ist eine Datei älter als die andere, öffnet sich das Projekt aus dem neueren Entwurf, und das Feld Probleme sagt, was geschah, mit **Jetzt speichern** (schreibt beide Dateien erneut) und **Geometrie der IFC als Referenz zeigen**. Eine IFC allein, die ein anderes Programm verändert hat, öffnet sich aus ihrer Projektkopie mit dem, was noch übereinstimmt: Trassen, die sie verändert hat, übernehmen ihre Geometrie, entfernte Objekte fehlen, und die übrigen Änderungen werden aufgelistet, nicht übernommen. Eine Projektdatei von vor 0.7.1 öffnet sich wie zuvor.

Die Projektdatei enthält:

- jeden Punkt (Nummer, Koordinaten, Höhe, Beschreibung) und den Namen der Punktdatei, aus der sie stammen
- die Einstellungen des Geländemodells: Gruppenwahl, gezeichnete Bruchkanten, Begrenzung, längste äußere Kante und ein aus LandXML gelesenes TIN
- die Anzeigeeinstellungen
- Trassen mit ihren PIs, Radien und Anfangsstation, ihren Entwurfslängsschnitten (PVIs und Ausrundungslängen) und Korridoreinstellungen
- Plateaus und das Leitungsnetz mit seinen Regeln

Der Rückgängig-Verlauf wird nicht gespeichert. Geländemodelle, Höhenlinien, Böschungslinien und Volumen werden nicht gespeichert; sie werden beim Öffnen des Projekts aus den gespeicherten Eingaben neu aufgebaut. Eine Projektdatei aus einer neueren CivilCraft-Version wird mit einer Meldung abgelehnt, die ihre Version nennt.

## Was es exportiert

| Schaltfläche | Datei | Inhalt |
|---|---|---|
| {{ui:LandXML}} | `<name>.xml` | LandXML 1.2: Punkte, das Bestandsgelände (und das modellierte Gelände, wenn es eines gibt) als TIN-Geländemodelle, Trassen, Gelände- und Entwurfslängsschnitte, das Leitungsnetz |
| {{ui:DXF}} | `<name>.dxf` | R12-DXF des Linienwerks des Plans, wie angezeigt, auf benannten Layern |
| {{ui:DWG}} | `<name>.dwg` | Dasselbe Linienwerk als DWG-Zeichnung im gewählten Format (2000 bis 2018) |
| {{ui:PDF}} | `<name>.pdf` | Ein Vektorplot des Plans auf einem Blatt in einem gewählten Maßstab |
| {{ui:GLB}} oder {{ui:OBJ}} (auf der Leiste der 3D-Ansicht) | `<name>-3d.glb`, `<name>-3d.obj` | Was die 3D-Ansicht als 3D-Modell zeigt: Meter, Y nach oben, wahrer Maßstab, um einen aufgezeichneten lokalen Ursprung |

Was jede davon weglässt: [LandXML austauschen](topic:landxml), [Den Plan als DXF exportieren](topic:dxf-export) (DWG ebenso), [Den Plan als PDF plotten](topic:plot-pdf), [Das Gelände in 3D exportieren](topic:export-3d).

## Wohin die Dateien gehen

Gespeicherte und exportierte Dateien landen dort, wohin Ihr Browser Downloads legt, meist im Ordner Downloads. Um jedes Mal einen Ordner zu wählen:

:::chromium
Öffnen Sie die **Einstellungen** des Browsers, dann **Downloads**, und schalten Sie **Vor jedem Download nachfragen, wo die Datei gespeichert werden soll** ein.
:::

:::firefox
Öffnen Sie die **Einstellungen**, dann **Allgemein**, und wählen Sie unter **Dateien und Anwendungen** die Option **Immer nachfragen, wo Dateien gespeichert werden sollen**.
:::

:::safari
Öffnen Sie **Safari > Einstellungen > Allgemein** und setzen Sie **Speicherort für Downloads** auf **Bei jedem Download fragen**.
:::

Speichern Sie zweimal mit demselben Namen, fügt der Browser der zweiten Datei womöglich eine Nummer hinzu, zum Beispiel `Gelände (1).civilcraft`. Öffnen Sie beim nächsten Mal die neueste.

## Online und offline

CivilCraft arbeitet in beiden Fällen nur auf Ihrem Computer: Öffnen liest die Datei im Browser, Speichern lädt sie herunter. Um CivilCraft ganz ohne Verbindung zu öffnen, speichern Sie es vorher für die Offline-Nutzung:

1. Klicken Sie bei bestehender Verbindung in der App-Leiste oben auf {{ui:Für Offline speichern}}.
2. Die Schaltfläche zählt hoch („Speichere 12 von 30“) und zeigt dann {{ui:Offline bereit}}. CivilCraft ist klein (etwa 0,6 MB), daher dauert das einen Moment. Die gespeicherte Kopie enthält diese Hilfe und das Beispielgelände.
3. Ohne Verbindung öffnen Sie dieselbe Adresse (oder ein Lesezeichen davon). Alles funktioniert, einschließlich {{ui:Beispielgelände öffnen}}.

Die anderen Zustände der Schaltfläche:

- {{ui:Speichern nicht möglich}}: Einige Dateien wurden nicht heruntergeladen. Prüfen Sie die Verbindung und klicken Sie erneut, um es noch einmal zu versuchen.
- {{ui:Offline nicht verfügbar}}: Dieses Browserfenster kann keine Offline-Kopie behalten (private Fenster und einige verwaltete Computer blockieren das). Verwenden Sie ein normales Fenster.

Klicken Sie auf {{ui:Offline bereit}}, um zu sehen, wann die Kopie gespeichert wurde, mit zwei Möglichkeiten: {{ui:Erneut speichern (neueste Version holen)}} und {{ui:Offline-Kopie entfernen}}. Speichern Sie vor einem Baustellenbesuch erneut, damit die Kopie zum neuesten Build passt. Mehr unter [Offline](common:offline).

:::offline
Sie sind jetzt offline. Wenn CivilCraft für die Offline-Nutzung gespeichert wurde, funktioniert alles, einschließlich des Beispielgeländes. Wenn nicht, arbeiten Sie in diesem Tab weiter, laden Sie ihn aber nicht neu, bis Sie wieder online sind; ohne gespeicherte Kopie schlägt {{ui:Beispielgelände öffnen}} mit „Das Beispiel konnte nicht geladen werden“ fehl.
:::

:::tip
Für den Einsatz im Feld speichern Sie CivilCraft für die Offline-Nutzung und bringen Ihre Punktdateien auf dem Laptop selbst mit. Projekte und Exporte werden auch ohne Verbindung als Downloads gespeichert, sodass Sie die Messungen eines Tages importieren, das Geländemodell prüfen und das Projekt auf der Baustelle speichern können.
:::

Cloud-Speicherung ist noch nicht verfügbar, und Desktop-Versionen sind noch nicht veröffentlicht. Heute sind die Dateien, die Sie speichern, die einzige Kopie: Bewahren Sie sie dort auf, wo ein Backup gemacht wird.

## Zusatzmodule, die eine Datei verwendet

Wenn Sie ein Projekt speichern, das Daten eines Zusatzmoduls enthält (die Haken der Bauvorschriften oder eine Quelle von Adresse zum Grundstück), vermerkt die Datei, welche Zusatzmodule und welche Versionen. Öffnen Sie sie auf einem Computer, dem eines fehlt, zeigt eine Leiste über dem Plan das an und bietet an, es aus der Liste Ihres Kontos hinzuzufügen. Der Vermerk ist nur eine Notiz: Die Datei öffnet sich in jedem Fall.

## Rückgängig aus Studio

In CadCraft Studio wird jeder Schritt, den Sie in CivilCraft abschließen, an Studio gemeldet, damit dessen projektweites Rückgängig den letzten Schritt über alle Apps hinweg zurücknehmen kann. Studio nimmt einen Schritt nur zurück, wenn der Rückgängig-Stapel von CivilCraft genau so ist, wie dieser Schritt ihn hinterlassen hat; nachdem Sie eine andere Datei geöffnet haben, überspringt es dieses Fenster.

## Schließen mit nicht gespeicherten Änderungen

Wenn das Projekt nicht gespeicherte Änderungen hat und Sie den Tab schließen, neu laden oder die Seite verlassen, fragt der Browser, ob Sie gehen möchten. Wortlaut und Aussehen gehören dem Browser und können von CivilCraft nicht geändert werden. {{ui:Neu}} sowie das Öffnen eines Projekts oder einer LandXML-Datei fragen stattdessen im eigenen Feld **Nicht gespeicherte Änderungen** von CivilCraft nach, mit {{ui:Abbrechen}}, {{ui:Nicht speichern}} und {{ui:Kopie speichern}}.
