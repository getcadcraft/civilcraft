---
title: Volumi di movimento di terra
summary: Leggere i volumi di sterro, riporto e netti tra il terreno esistente e la superficie di progetto, per piazzale e corridoio e in totale, e capire il metodo a griglia che sta dietro di essi.
keywords: volumi, movimenti di terra, sterro, riporto, netto, sterro e riporto, quantità, metodo a griglia, confronto di superfici, superficie dei volumi, metri cubi yard cubi, yard cubi, metri cubi
from: 7f075ec6
---

Non appena un piazzale o un corridoio si sistema senza problemi, CivilCraft confronta la superficie di progetto con il terreno esistente e riporta sterro e riporto. I numeri si aggiornano a ogni modifica.

## Dove leggerli

- **Movimenti di terra** nel pannello destro con nulla selezionato (la vista **Progetto**), quando c'è almeno un piazzale o un corridoio.
- **Movimenti di terra** nel pannello destro quando è selezionato un piazzale (gli stessi totali per l'intero progetto).
- La riga sotto le impostazioni di un corridoio, con il proprio sterro e riporto.

Il blocco **Movimenti di terra** mostra:

- **Sterro**, **Riporto** e **Netto** (con "riporto" o "sterro" dopo, a seconda di quale è più grande)
- una riga per elemento quando ce n'è più di uno, per esempio "Piazzale 1: sterro 120.4 cu yd, riporto 310.2 cu yd"
- la riga del metodo: "Metodo a griglia: terreno esistente e superficie sistemata campionati ogni 0.5 ft dentro le linee di intersezione (92,891 celle). Nessun rigonfiamento o ritiro applicato."

I volumi sono in yard cubi in un progetto in piedi e in metri cubi in un progetto in metri.

## Inviarli a TakeoffCraft

Per prezzare i movimenti di terra, scegliere {{ui:Invia a TakeoffCraft}} in fondo al blocco **Movimenti di terra**. CivilCraft salva un file delle quantità (`<sito>.quantities.json`) con due quantità: sterro e riporto, in yard cubi (progetto in piedi) o metri cubi (progetto in metri), gli stessi numeri del blocco, al centesimo. Aprirlo in TakeoffCraft con **Apri computo**, oppure trascinarlo lì: diventano due voci che si possono prezzare ([Sterro e riporto da CivilCraft](app:takeoffcraft/earthwork#cut-and-fill-from-civilcraft)). Inviare di nuovo dopo una modifica e aprire il nuovo file: le stesse voci prendono i nuovi numeri.

Si inviano solo i totali, quindi nulla viene contato due volte; la nota del file elenca lo sterro e riporto di ciascun piazzale e corridoio.

## Come vengono calcolati

CivilCraft usa il **metodo a griglia**:

1. Una griglia di celle quadrate è posta sopra l'area dentro ogni linea di intersezione.
2. Al centro di ogni cella si campionano entrambe le superfici.
3. Ogni cella conta come un prisma: la differenza di quota per l'area della cella. Dove la superficie di progetto è più bassa, è sterro; più alta, è riporto.
4. Le celle si sommano.

La dimensione della cella è scelta per l'utente in modo che il rettangolo attorno alle aree sistemate contenga circa 250,000 celle, arrotondata a un valore ordinato (1, 2 o 5 volte una potenza di dieci). Non si può ancora impostarla direttamente. La riga del metodo dice la dimensione e il numero di celle. Celle più piccole sono più precise lungo i bordi; su celle intere tra piani piatti il risultato è esatto.

## Cose da sapere

- Si conta solo l'area dentro le linee di intersezione. Il terreno fuori di esse resta invariato.
- Un piazzale o un corridoio con un problema non viene sistemato e non aggiunge nulla. Se il blocco dice "Nessun volume ancora: un piazzale deve sistemarsi senza problemi.", cercare un riquadro rosso sopra di esso.
- Dove gli elementi si sovrappongono, quello in cima ha sostituito l'altro dentro la sua linea di intersezione e la sovrapposizione è contata una volta: nel totale, e nella riga di quello in cima. Quale sia in cima, e il ritaglio di un'area da un oggetto, è in [Unisci e ritaglia](topic:merge-and-clip).
- Non si applica alcun fattore di rigonfiamento o ritiro. Moltiplicare i risultati a mano se servono volumi in banco, sciolti o compattati.
- Scotico del terreno, profondità di pavimentazione e sottofondo, e volumi prismatici TIN-TIN non sono ancora disponibili.

## Verificare un risultato

- Attivare {{ui:Di progetto (sistemato)}} sotto **Visualizzazione** e guardare le curve dentro le linee di intersezione.
- Spostare il puntatore sull'area sistemata: la barra di stato mostra **Terreno** e **Sistemato**. La differenza è la profondità di sterro o riporto in quel punto.
- Per un corridoio, la lettura della vista del profilo mostra sterro o riporto sull'asse a ogni progressiva.
