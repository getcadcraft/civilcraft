---
title: Adresse zum Grundstück
summary: Verwandeln Sie eine Adresse in das, was ein Grundstück wissen muss: das Flurstück, die umliegenden Gebäude, das Planungsrecht, Boden und Überschwemmungszone – aus offenen Daten, die Sie per Schaltfläche abrufen oder als Dateien mitbringen, und übergeben Sie sie BimCraft als Vorschläge.
keywords: Adresse, Geocodierung, Grundstück, Flurstück, Gebäude, Planungsrecht, Boden, Überschwemmung, offene Daten, OpenStreetMap, FEMA, SSURGO, USGS, Kontext, ccsite, BimCraft
from: a4ef1a55
---

## Was es tut

Geländemodell › Mehr › Adresse zum Grundstück (auf einem Menüband: die Registerkarte {{ui:Grundstück}}, unter dem Pfeil der Gruppe {{ui:Geländeplanung}}) liefert für einen Punkt: in welchem Flurstück er liegt, welche Gebäude ihn umgeben, das Planungsrecht, den Boden und die Überschwemmungszone. Die Daten sind offen: Dateien, die Sie hinzufügen (GeoJSON, Shapefile, KML, GeoPackage), und – wenn Sie die Zusatzmodule einschalten – Schaltflächen, die jeweils einen offenen Dienst abfragen.

## Vorgehen

1. Geben Sie eine Adresse ein und drücken Sie die Schaltfläche für die Adresssuche (das Zusatzmodul „Adresssuche“), oder geben Sie Breiten- und Längengrad ein.
2. Fügen Sie Ebenen hinzu: Dateien mit „Dateien hinzufügen“ oder über die anderen Quellschaltflächen (Überschwemmungszone, Gebäude, Boden, Geländehöhe, Katasterflurstücke des Landkreises). Ein Dienst wird nur abgefragt, wenn Sie seine Schaltfläche drücken; beim Start wird nichts abgerufen.
3. Drücken Sie die Schaltfläche zum Ausführen, um die Antwort in Worten und als CSV zu erhalten.
4. „Grundstück als Datei speichern“ oder „Grundstück als Vorschläge an BimCraft senden“ übergibt die Umrisse an BimCraft oder ModelCraft. Dort werden sie aufgelistet, und es wird nur übernommen, was Sie markieren.

## Wissenswertes

- Die Adresssuche läuft über getcadcraft.com, das für Sie bei OpenStreetMaps Nominatim anfragt (höchstens eine Anfrage pro Sekunde; Antworten werden 90 Tage gespeichert, damit dieselbe Adresse nie zweimal angefragt wird; gespeichert wird nur ein Hash der Adresse, nie, wer gefragt hat). Die anderen Schaltflächen gehen direkt von Ihrem Browser zu ihrem Dienst.
- Jede Quelle hat ihre eigene Lizenz (OpenStreetMap steht unter der ODbL: Den Urhebervermerk beibehalten).
- Die Ebenen sind so gut wie die offenen Daten an Ihrem Standort. Prüfen Sie, was wichtig ist, anhand einer Vermessung.
