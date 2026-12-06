---
title: "Klimaszenarien: Hochwasser, Hitze und Waldbrand für 2050 und 2080"
summary: Erhöhen Sie in Adresse zum Grundstück den Hochwasserpegel des Grundstücks für ein künftiges Klima, prüfen Sie die Waldbrandgefährdung und formen Sie eine Wetterdatei um, damit Sie künftig neben heute vergleichen können – aus einem Klimadatenpaket (SSP2-4.5 und SSP5-8.5, 2050 und 2080).
keywords: Klima, Klimawandel, Zukunft, 2050, 2080, SSP, CMIP6, Szenario, Meeresspiegel, Hochwasser, Hochwasserhöhe, BFE, FEMA, Hitze, Wetterdatei, EPW, Umformung, Waldbrand, Buschfeuer
from: 29994800
---

Die Klimawerte stammen aus einem **Datenpaket**, nicht aus der App. Schalten Sie das Zusatzmodul {{ui:Klimaszenarien}} unter Einstellungen › Add-ons ein oder laden Sie eine eigene Paketdatei im Block {{ui:Klimaszenario}}.

:::warning
Das Paket, das mit dem Zusatzmodul geliefert wird, ist ein **Beispiel**: drei Orte (Denver, Miami, Johannesburg), ein Klimamodell und fünf Jahre in jeder 20-Jahres-Periode. Es dient dazu, die Werkzeuge auszuprobieren, **nicht für den Entwurf**. Ein vollständiges Paket wird mit `tools/climate/build-pack.mjs` aus den NEX-GDDP-CMIP6-Daten der NASA erstellt.
:::

## Wo es ist

Geländemodell › Mehr › Adresse zum Grundstück (auf einem Menüband: die Registerkarte {{ui:Grundstück}}, unter dem Pfeil der Gruppe {{ui:Geländeplanung}}). Setzen Sie den Punkt, fügen Sie die Ebenen hinzu (eine FEMA-Hochwasserebene liefert die Bemessungs-Hochwasserhöhe) und drücken Sie die Schaltfläche, die das Grundstück ausliest. Unter den Zeilen des Grundstücks steht der Block {{ui:Klimaszenario}}: Wählen Sie ein **Szenario** (SSP2-4.5 oder SSP5-8.5) und ein **Jahr** (2050 = 2041–2060, 2080 = 2071–2090, jeweils gegen 1995–2014). Verwendet wird der Ort des Pakets, der dem Punkt am nächsten liegt, oder der, den Sie wählen; weit von allen Orten entfernt werden die globalen Durchschnittsänderungen verwendet, und das Feld sagt dies.

## Bemessungs-Hochwasserhöhe

Der heutige Wert ist die Basis-Hochwasserhöhe der FEMA, wenn die Hochwasserebene eine hatte (Fuß, NAVD 88), sonst geben Sie Ihren eigenen ein. Wählen Sie die Hochwasserart (Küste, Fluss oder Starkregen oder beides), die Überflutungstiefe am Grundstück für den Regenanteil und ein Freibord, falls Sie eines wünschen. {{ui:Hochwasserniveau anheben}} zeigt den heutigen und den künftigen Wert nebeneinander, die Anteile von Meeresspiegel und Regen sowie die Annahmen: Der gesamte Meeresspiegelanstieg wird zu einer Küstenhöhe addiert; der Flussabfluss steigt eins zu eins mit dem Regen des nassesten Tages, und die Tiefe folgt dem Abfluss hoch 0,6 (Manning, breite Rinne); die Anteile werden addiert.

:::warning
Eine Vorprüfung der Veränderung, keine Hochwasserstudie. Die Bemessungs-Hochwasserhöhe legt die Behörde oder Ihre Fachperson fest.
:::

## Waldbrandgefährdung (nur Vorprüfung)

Die nächste Vegetation, der Hang von ihr aus und die Entfernung ergeben eine Stufe von sehr gering bis extrem, heute und künftig (der künftige Wert multipliziert mit der Änderung des Waldbrandwetterindexes im Paket). **Nur Vorprüfung:** unsere eigene relative Skala, um zu erkennen, ob ein Grundstück eine richtige Waldbrandbewertung braucht; keine Normbewertung.

## Hitze: eine künftige Wetterdatei

Wählen Sie eine heutige `.epw`-Datei und {{ui:Zukünftige Wetterdatei erzeugen}}: Sie wird mit der veröffentlichten Verschiebungs- und Streckungsmethode umgeformt (Belcher, Hacker und Powell 2005), und die Hitze wird verglichen (mittlere und höchste Temperatur, Bemessungstemperaturen, Stunden über 30 °C und 35 °C, Gradtage). {{ui:Zukünftige Wetterdatei speichern}} speichert sie für das Feld Umgebung, für die Energieprüfung von BimCraft oder für Ihre eigenen Werkzeuge.

## Woher die Zahlen stammen

NASA NEX-GDDP-CMIP6 (herunterskalierte Ausgabe von CMIP6-Modellen, CC BY 4.0 je Modell) für Temperatur, Feuchte, Sonnenschein, Regen und Waldbrandwetter; der globale Mittelwert des IPCC AR6 für den Meeresspiegelanstieg, sofern das Paket keine örtlichen Werte enthält. Das Feld zeigt Quelle, Lizenz und Datum des Pakets.
