---
title: Reti di servizi e OpenStreetMap
summary: Tratte di acqua, fognatura, acque meteoriche, gas, energia e telecomunicazioni con materiale, dimensione, copertura e proprietario; dati OpenStreetMap da un file JSON Overpass; attraversamenti, sezioni di scavo e volumi; layer di servizio in DWG, DXF e PDF; segmenti IFC di tubi e cavi.
keywords: servizi, utilità, rete, osm, openstreetmap, overpass, tubo, cavo, gas, fognatura, acque meteoriche, telecomunicazioni, energia, acqua, idrante, pozzetto, scavo, attraversamento, distanza libera, copertura, profondità, dwg, ifc, georeferenziato, layer
from: 037b88b8
---

Disegnare i servizi interrati di un sito come una rete per servizio, controllare dove si incrociano, e inviarli come layer di disegno e come IFC.

## Creare tratte

Aprire **Superficie, Altro, Reti di servizi...** (in una barra multifunzione: la scheda {{ui:Drenaggio e servizi}}, gruppo {{ui:Servizi}}).

- **Crea una tratta dalla selezione** trasforma il tracciato, la linea caratteristica o la tubazione selezionati in una tratta del servizio scelto. Poi compilare materiale, dimensione (mm), copertura (la profondità fino alla sommità del tubo o del cavo) e proprietario nella tabella.
- **Leggi i dati di OpenStreetMap** legge un file JSON Overpass salvato (una query con `out geom;`). Il progetto ha bisogno prima di un sistema di coordinate, perché le posizioni di OpenStreetMap sono latitudine e longitudine. Si leggono condotte (per sostanza), cavi interrati di energia e telecomunicazioni, idranti, pozzetti e caditoie; tutto il resto è conteggiato come lasciato fuori e lo dice il messaggio. Le linee aeree sono lasciate fuori.
- **Aggiungi la mappa di OpenStreetMap** aggiunge la mappa di OpenStreetMap sotto la pianta. Viene disegnata solo quando i layer di mappa da internet sono attivi nelle Impostazioni.

## Verifiche ed output

- **Attraversamenti**: le tratte di servizi diversi che si incrociano in pianta sono elencate con l'altezza libera tra di esse dove c'è una superficie del terreno; il minimo è un segnaposto impostato dall'utente, non un numero di norma.
- **Scavo**: ogni tratta ha uno scavo (dimensione del tubo più la distanza libera per lato, la scarpata laterale, il letto di posa) con un volume. Il totale compare nella finestra e nel CSV.
- **Disegno**: tratte e punti sono sui layer di servizio (per esempio U-WATR-RUN, U-POWR-RUN), quindi raggiungono PDF, DXF e DWG.
- **IFC**: le tratte entrano nell'esportazione IFC come segmenti di tubo e segmenti di cavo, con idranti, valvole e camere, un sistema per servizio, nel sistema di coordinate del progetto.

## Dati di OpenStreetMap

I dati di OpenStreetMap sono copyright dei collaboratori di OpenStreetMap e sono distribuiti con licenza ODbL. L'attribuzione è aggiunta al disegno, al CSV e all'IFC. Se si condivide un file che contiene dati di OpenStreetMap, mantenere l'attribuzione e leggere i termini di condivisione con la stessa licenza.

## Cosa non è fatto

Le tratte non si disegnano ancora punto per punto sulla pianta con uno strumento, e gli attraversamenti non si disegnano ancora nella vista del profilo (il calcolo è costruito). Profondità, dimensioni e distanze libere partono come segnaposto: usare i numeri del proprio standard.
