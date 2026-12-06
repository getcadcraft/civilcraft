---
title: Befestigte Flächen, Mauern und Stufen
summary: Pflasterung mit Gefällen zu einem Ablauf oder einer Querneigung, einem Muster und seinem Aufbau; Wege, die dem Gelände folgen; Stütz- und freistehende Mauern mit gestuften Fundamenten; Bordsteine; Rampen und Stufen, geprüft gegen ihre Grenzwerte; IFC-Export.
keywords: befestigte Flächen, Pflasterung, Pflaster, Terrasse, Gefälle, Ablauf, Querneigung, Fischgrät, Läuferverband, Weg, Gehweg, Stützmauer, Gartenmauer, Fundament, Abdeckung, Bordstein, Randstein, Randeinfassung, Rampe, Barrierefreiheit, Stufen, Treppe, Steigung, Auftritt, Podest
from: cd9e2386
---

Befestigte Flächen werden jedes Mal aus dem Gelände neu berechnet, sodass sie dem Gelände folgen und neu entstehen, wenn sich das Gelände oder seine Linie ändert. Ziehen Sie ihre Ecken im Plan wie jede andere Linie. Öffnen Sie sie über {{ui:Befestigte Flächen}} in der Gruppe Landschaft.

## Pflasterung

Klicken Sie die Ecken an und drücken Sie {{key:Enter}}. In den **Eigenschaften**:

- **Höhe**: leer = der mittlere Geländewert darunter.
- **Gefälle**: eben, eine **Querneigung** (eine % in eine Richtung) oder **zu einem Ablauf**: CivilCraft bittet Sie, die Stelle des Ablaufs anzuklicken, dann steigt jede Ecke vom Ablauf mit dem Gefälle an. Pfeile im Plan zeigen die Gefälle.
- **Muster** (Raster, Läuferverband, Fischgrät, Läuferverband mit einem Drittel Versatz, Körbchenverband, Schichtmauerwerk mit zufälligen Längen, unregelmäßige Platten, Pflastersteine oder Kopfsteine, sechseckige Pflastersteine) mit der Einheitsgröße, Fuge und Winkel. Die unregelmäßigen sind jedes Mal gleich, wenn Sie sie zeichnen. Beim Körbchenverband setzt die Einheitslänge den quadratischen Block; bei sechseckigen Pflastersteinen ist sie die Breite über die Ecken; Platten und Pflastersteine zeichnen etwa eine Einheit über die Fläche; **Randeinfassung**-Breite. Auf einem Blatt werden Fugen, die enger als ein Millimeter sind, weggelassen.
- Die Pflasterung ist Teil des geplanten Geländemodells. Ihre Schichten (Pflastersteine, Bettung, Unterbau) gehen in den IFC-Export und in die Mengen.

## Wege

Klicken Sie entlang des Weges und drücken Sie {{key:Enter}}. Er folgt dem Gelände, mit seiner **Querneigung** nach seiner rechten Seite. Ein Weg, der steiler ist als **Größte zulässige Steigung**, wird im Plan dort mit `!` markiert, und die **Eigenschaften** sagen, wie steil er wird.

Wo ein Weg auf eine Straße trifft, die von einem Korridor gebaut wurde, endet er am äußeren Rand der Straße, auf der Höhe des Gehwegs oder Banketts dort, im geplanten Geländemodell und in der 3D-Ansicht. Ein Weg, der eine Straße kreuzt, wird modelliert und als zwei Stücke gezeigt, und ein Ende, das bis zum Doppelten der Wegbreite zu kurz vor der Straße gezeichnet ist, wird bis zu deren Rand weitergeführt. Der Plan zeigt den Weg weiterhin so, wie Sie ihn gezeichnet haben, und seine Länge und Fläche zählen die ganze Linie. Siehe [Einen Straßenkorridor überstreichen](topic:corridor).

## Mauern

Klicken Sie entlang der Mauer und drücken Sie {{key:Enter}}. Eine Mauer ist **Stützmauer** oder **freistehend**. Ohne **Oberkante** ragt sie überall ihre **Höhe** über das Gelände hinaus; tippen Sie eine Oberkante ein, um sie waagerecht zu halten. Ihr **Fundament** sitzt eine festgelegte Tiefe unter dem Gelände und springt in ganzen Stufen nach unten, sodass es zwischen ihnen waagerecht bleibt. Die **Eigenschaften** geben Länge, Höhen, Ansichtsfläche und Fundamentstufen der Mauer an; der Plan beschriftet Oberkante und Unterkante der Mauer (OM / UM) an jedem Ende.

:::warning
Eine Stützmauer, die höher ist als 1,2 m (4 ft), wird markiert: Eine Fachperson plant sie.
:::

## Bordsteine

Klicken Sie entlang des Bordsteins und drücken Sie {{key:Enter}}; legen Sie seine Breite und seine Höhe über der Fläche fest.

## Rampen

Klicken Sie von unten nach oben und drücken Sie {{key:Enter}}. Die Höhen kommen aus dem Gelände an jedem Ende, sofern Sie sie nicht eintippen. Eine Rampe erhält ein Podest bei jedem Anstieg von 750 mm (2,5 ft) und wird gegen **Größte zulässige Steigung** (zum Start 1:12) und eine minimale Breite geprüft; die **Eigenschaften** sagen, wie lang sie sein müsste.

## Stufen

Klicken Sie die vordere Kante der untersten Stufe an, dann dort, wo die Stufen oben ankommen, und drücken Sie {{key:Enter}}. Die Anzahl der Steigungen ergibt sich aus der Höhe und der **Größte Steigung**; das Auftreten aus der Komfortregel 2S + A ≈ 630 mm, nie unter dem **Kleinsten Auftritt**; ein Podest bei jeweils höchstens **Steigungen je Lauf**. Die **Eigenschaften** sagen, ob sie zwischen die beiden Punkte passen oder wie viel länger sie sein müssten.

:::note
Die Grenzwerte für Rampen und Stufen sind beschriftete Vorgaben. Legen Sie die fest, die Ihre Bauordnung verlangt.
:::

## Außerhalb von CivilCraft

- Mehr › {{ui:Landschafts-IFC exportieren}}: Pflasterung und Wege als `IfcPavement`, Mauern als `IfcWall` (Stützmauern als RETAININGWALL) mit ihren Schichten, Bordsteine als `IfcKerb`, Rampen als `IfcRamp`, Stufen als `IfcStair` mit ihren Steigungen und Auftritten.
- Die Pflanzenliste mit {{ui:An TakeoffCraft senden}} trägt die Pflasterflächen und Schichtvolumen, Mauerflächen und -längen, Bordsteinlängen und Stufenzahlen.
- Das Detailblatt zeichnet den Schnitt jeder Mauer, den Aufbau jeder Pflasterung und jeden Stufenlauf. Siehe [Landschaftsblätter](topic:landscape-sheets).
