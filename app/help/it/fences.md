---
title: Recinzioni
summary: Una recinzione lungo una linea, una particella o un piazzale: pali, correnti, pannelli o stecche, cancelli, inclinata o a gradini sul terreno, un abaco, simboli in pianta ed elementi IFC. Disponibile anche per un assistente.
keywords: tipo di recinzione, libreria, recinzione, pali, correnti, pannelli, stecche, cancello, inclinata, a gradini, terreno, abaco, ifc, parapetto, contorno
from: bdfeb7a9
---

Creare una recinzione lungo una linea caratteristica, un tracciato, una particella o un piazzale, con i suoi pali e cancelli collocati per conto proprio.

## Creare una recinzione

1. Selezionare una linea, una particella o un piazzale.
2. Aprire **Superficie, Altro, Recinzioni...** (in una barra multifunzione: la scheda {{ui:Sito}}, gruppo {{ui:Progettazione del sito}}).
3. Scegliere lo stile (pannelli, correnti o stecche), inclinata o a gradini, l'altezza, l'interasse dei pali e la larghezza del cancello, poi **Recinzione lungo la selezione**, oppure **Con un cancello** per mettere un cancello al centro del tratto rettilineo più lungo.

**Tipo di recinzione** prende un tipo di recinzione dalla Libreria (Tipi, Barriere, con il sottotipo recinzione): il suo stile, la sua altezza, l'interasse dei pali, i correnti e le dimensioni delle stecche diventano quelli della nuova recinzione, e la recinzione mantiene il nome del tipo per l'abaco e per l'IFC. Scegliere un tipo che la Libreria elenca, oppure **Da un file di elemento della Libreria...** per leggerne uno salvato. Un'altezza o un interasse digitato nella finestra prevale su quello del tipo. **Nessun tipo della Libreria** torna alle scelte della finestra.

I pali vanno alle estremità, a ogni angolo (un vertice che gira di 20 gradi o più), ai due bordi di ogni cancello e in campate uguali in mezzo, nessuna più lunga dell'interasse. I pannelli **inclinati** seguono il terreno tra i loro pali. I pannelli **a gradini** restano orizzontali e fanno un gradino ai pali; lo spazio sotto un pannello è più largo al suo palo a valle, e la finestra avvisa quando quello spazio supera il limite, o quando il terreno sale attraverso un pannello. I cancelli di 6 piedi (1.8 m) e più larghi hanno due ante; la pianta le mostra aperte con la loro rotazione.

## Abaco e output

Ogni recinzione mostra la sua lunghezza, i pali per tipo, i pannelli, i cancelli e i gradini, con un abaco **CSV** di pali, pannelli, correnti, stecche e cancelli. La pianta ha i layer della recinzione (C-FENC, C-FENC-POST, C-FENC-GATE) per PDF, DXF e DWG. L'esportazione IFC contiene i pali (IfcMember, post), i pannelli (IfcRailing, user defined fence panel), i correnti (IfcMember) e i cancelli (IfcDoor, gate), un sistema per ciascuna recinzione.

## Da un assistente

`fence_build` crea una recinzione (punti oppure una linea, una particella o un piazzale con nome, cancelli per progressiva) e `fence_list` elenca le recinzioni con il loro abaco.

## Cosa non è fatto

Le misure iniziali sono scelte usuali, non un codice. I tipi della Libreria vengono riportati solo come nome. I cancelli devono stare in un unico tratto rettilineo. BimCraft non ha ancora questo strumento.
