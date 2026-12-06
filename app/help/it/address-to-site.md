---
title: Dall'indirizzo al sito
summary: Trasformare un indirizzo in ciò che un sito deve sapere: la particella, gli edifici intorno, la zonizzazione, il suolo e la zona di esondazione, da dati aperti richiesti con un pulsante o portati come file, e consegnarli a BimCraft come suggerimenti.
keywords: indirizzo, geocodifica, sito, particella, edifici, zonizzazione, suolo, alluvione, dati aperti, openstreetmap, fema, ssurgo, usgs, contesto, ccsite, bimcraft
from: a4ef1a55
---

## Cosa fa

Superficie › Altro › Dall'indirizzo al sito (in una barra multifunzione: la scheda {{ui:Sito}}, sotto la freccia del gruppo {{ui:Progettazione del sito}}) risponde, per un punto: in quale particella si trova, quali edifici ci sono intorno, la zonizzazione, il suolo e la zona di esondazione. I dati sono aperti: file che si aggiungono (GeoJSON, shapefile, KML, GeoPackage) e, quando si attivano gli add-on, pulsanti che interrogano ciascuno un servizio aperto.

## Come si usa

1. Digitare un indirizzo e premere il pulsante di ricerca dell'indirizzo (l'add-on "Ricerca indirizzo"), oppure digitare latitudine e longitudine.
2. Aggiungere i livelli: file con "Aggiungi file", oppure gli altri pulsanti di origine (zona di esondazione, edifici, suolo, altezza del terreno, particelle della contea). Un servizio viene interrogato solo quando si preme il suo pulsante; all'avvio non si scarica nulla.
3. Premere il pulsante di esecuzione per la risposta in parole, con un CSV.
4. "Salva il sito come file" oppure "Invia a BimCraft come suggerimenti" consegna i contorni a BimCraft o a ModelCraft; questi li elencano e aggiungono solo ciò che si seleziona.

## Da sapere

- La ricerca dell'indirizzo passa da getcadcraft.com, che la inoltra a Nominatim di OpenStreetMap (al massimo una richiesta al secondo; risposte conservate per 90 giorni, così lo stesso indirizzo non viene richiesto due volte; si memorizza solo un hash dell'indirizzo, mai chi lo ha chiesto). Gli altri pulsanti vanno direttamente dal browser al loro servizio.
- Ogni fonte ha la propria licenza (OpenStreetMap è ODbL: mantenere la riga di attribuzione).
- I livelli sono buoni quanto i dati aperti della zona. Verificare ciò che conta con un rilievo.
