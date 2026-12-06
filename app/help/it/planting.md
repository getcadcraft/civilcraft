---
title: Piani di impianto e abachi
summary: Collocare singole piante, aiuole di impianto riempite alla spaziatura delle piante con un misto di piante in percentuale, e siepi; etichettarle; contarle in un abaco delle piante per un foglio di calcolo o TakeoffCraft.
keywords: piano di impianto, abaco delle piante, aiuola, impianto di massa, siepe, albero, arbusto, coprisuolo, spaziatura, spaziatura triangolare, conteggio piante, quantità, etichette, chioma, simboli delle piante, ifc, computo
from: 34560285
---

## Collocare le piante

1. Scegliere una pianta in **Piante**, a sinistra.
2. Fare clic su {{ui:Pianta}}, poi fare clic sulla pianta: ogni clic colloca una pianta. Premere {{key:Esc}} per fermarsi.

Il simbolo di una pianta è disegnato alla sua estensione a maturità; Altro › {{ui:Mostra alla dimensione di impianto}} disegna ogni pianta alla dimensione in cui viene messa a dimora. Gli alberi stanno sul terreno sotto di essi: quando in seguito si sistema il sito, lo seguono. Per fissare una pianta a una quota, digitarla in **Quota** nelle Proprietà.

## Aiuole di impianto

1. Scegliere la pianta principale, fare clic su {{ui:Aiuola}} e fare clic sugli angoli dell'aiuola. Premere {{key:Enter}} (oppure fare di nuovo clic sul primo angolo) per chiuderla.
2. L'aiuola si riempie di quella pianta alla sua spaziatura, con uno schema **triangolare** (quello usuale: ogni pianta alla stessa distanza da altre sei), a mezza spaziatura dal bordo.
3. Nelle Proprietà, **Aggiungi una pianta** mescola la pianta scelta a sinistra. Impostare la **Quota %** di ciascuna pianta: l'aiuola ne prende esattamente quella percentuale, distribuita al suo interno. **Mescola di nuovo** cambia dove stanno.

**Spaziatura** vuota usa la spaziatura propria delle piante (pesata con le loro quote); digitarne una per usarla per ogni pianta. **Schema** può essere quadrato, e **File a** cambia la direzione delle file.

## Siepi

Scegliere la pianta della siepe, fare clic su {{ui:Siepe}}, fare clic lungo la siepe e premere {{key:Enter}}. Le piante vanno lungo la linea alla loro spaziatura, centrate in modo che entrambe le estremità abbiano lo stesso margine. Una siepe può essere **a due file, sfalsate**, a una distanza fissa.

## Etichette

Le singole piante sono etichettate con l'impostazione dell'etichetta (`{name}` per impostazione predefinita); digitare un'etichetta propria per una pianta nelle Proprietà. Le aiuole sono etichettate con il conteggio di ciascuna pianta, le siepi con il proprio. Altro › {{ui:Etichette delle piante}} attiva e disattiva le etichette. Campi dell'etichetta: `{name}`, `{botanical}`, `{size}` (il contenitore), `{qty}`, `{height}`, `{spread}`, `{container}`.

**Stili delle etichette.** Scegliere come sono etichettate piante, aiuole e siepi nel pannello delle piante, sotto {{ui:Stile etichetta per tutte le piante}}, oppure dare a una pianta, aiuola o siepe il proprio stile nelle Proprietà sotto {{ui:Stile etichetta}}.

- **Testo dell'etichetta** è l'impostazione dell'etichetta qui sopra, come prima.
- **Chiave e conteggio** dà la chiave della pianta e quante ne ha il progetto, come `olea-europaea x12`. Un'aiuola o una siepe mostra il proprio conteggio.
- **Nome botanico e nome comune** mette il nome botanico sopra quello comune, su due righe.
- **Chiave su una linea di richiamo** dà solo la chiave, sempre su una linea di richiamo dalla pianta, da leggere con l'abaco delle piante.

Un'etichetta digitata per una pianta vince sempre sullo stile.

**Impianto fitto.** Le etichette che si sovrapporrebbero non si sovrappongono. Un'etichetta resta in alto a destra della pianta quando c'è spazio; quando il suo riquadro attraverserebbe un'altra etichetta, si sposta in un ordine fisso fino al primo posto libero e riceve una linea di richiamo verso la sua pianta. L'ordine è fisso, quindi la stessa pianta dà sempre le stesse etichette, e le etichette di aiuole, aree e siepi restano dove sono mentre quelle delle piante si tengono lontane da esse. Oltre circa 500 etichette di piante in una pianta, le altre restano al loro posto.

## L'abaco delle piante

Altro › {{ui:Abaco delle piante…}} conta ogni pianta per specie, da singole piante, aiuole e siepi insieme, con la sua dimensione di impianto. Salvarlo come **CSV** o **XLSX**, oppure **Invia a TakeoffCraft**: un file delle quantità che TakeoffCraft apre per prezzare le piante (con accanto le quantità dell'area dura e dell'irrigazione).

## IFC

Altro › {{ui:Esporta IFC del paesaggio}} salva il paesaggio come file IFC (IFC 4.3) che un modello BIM può contenere: ogni pianta è un `IfcGeographicElement` di tipo VEGETATION, tipizzata per specie con le proprietà della pianta (nome botanico, dimensioni, rusticità, acqua, luce), ogni aiuola e siepe un solo elemento con i propri conteggi, sul sito. BimCraft lo apre accanto all'edificio.
