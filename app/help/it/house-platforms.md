---
title: Piattaforme per case su siti in pendenza
summary: Sistemare un piazzale su un pendio: muri di sostegno come bordi del piazzale, la mappa di sterro e riporto con quote puntuali (in pianta e in 3D), una sezione disegnata ovunque attraverso il terreno e il progetto, e rampe o piazzali inclinati per i passi carrabili.
keywords: piattaforma, piazzale, piazzale per casa, sito in pendenza, versante, muro di sostegno, sterro e riporto, mappa sterro riporto, quote puntuali, sezione libera, linea di sezione, documenti per il comune, passo carrabile, rampa, piazzale inclinato, pendenza, fattore di rigonfiamento, movimenti di terra
from: cb7e5060
---

Una piattaforma per casa è un **piazzale** (**Progetto** › {{ui:Piazzale}}): un poligono piatto a un livello, sistemato nel terreno. Quattro cose aiutano su un pendio.

## Muri di sostegno come bordi del piazzale

Selezionare il piazzale e impostare un lato su {{ui:Verticale (muro di sostegno)}} invece che su una scarpata (**Proprietà** › {{ui:Lati e muri di sostegno}}, oppure {{ui:Verticali: muri di sostegno}} per tutti i lati in una volta). L'altezza del muro è letta dal terreno lungo di esso: sommità al terreno, base al piazzale, mostrate alle due estremità e nel punto più alto sulla pianta, con un avviso quando è più alto del limite impostato. Muri e scarpate possono essere mescolati uno accanto all'altro.

## La mappa di sterro e riporto

Attivare {{ui:Mappa di sterro e riporto}} sotto **Mostra**. La pianta è ombreggiata secondo la profondità dello sterro o del riporto, a passi uguali (sterro caldo, riporto blu, quasi piano chiaro) con una legenda, e le **quote puntuali** sono stampate sul piazzale: la variazione di quota in punti su una griglia, e lo sterro più profondo e il riporto più alto segnati con ▲. Le celle sono le stesse usate dai volumi di movimento di terra, quindi la mappa e i numeri concordano sempre.

Nella vista 3D, scegliere **Sterro e riporto** dall'elenco dei colori per stendere gli stessi colori sul terreno e sul progetto.

Un fattore di rigonfiamento o di ritiro si trova nello strumento di distribuzione dei volumi (**Progetto** › {{ui:Diagramma delle masse}}); non viene applicato ai volumi di un piazzale.

## Una sezione libera

Sotto **Superficie** › {{ui:Altro}}, scegliere {{ui:Sezione libera}}, fare clic sui punti della linea di sezione ovunque (può piegarsi) e premere {{key:Enter}}. Una finestra disegna la sezione: il terreno esistente, il progetto sistemato (tratteggiato) e lo sterro e riporto tra essi, ombreggiati, con le loro aree (il progetto conta solo dentro i piazzali e le strade). {{ui:Esagerazione verticale}} è predefinito per adattarsi al disegno; {{ui:Salva come SVG}} e {{ui:Salva come CSV}} danno un disegno per il comune e i numeri. La sezione mostra anche ciò che la linea attraversa: strati di modelli di terreno, tubazioni, manufatti, linee che si incrociano e masse degli edifici ([Tagliare una sezione attraverso il modello](topic:model-cut)).

## Rampe e piazzali inclinati

Sotto **Superficie** › {{ui:Altro}}, scegliere {{ui:Rampa o piazzale inclinato}}, fare clic sull'estremità bassa e poi su quella alta, premere {{key:Enter}}, e indicare la larghezza, la quota all'estremità bassa e la pendenza. Il piazzale è una striscia i cui angoli portano quelle quote (il bordo tra due angoli scende con una pendenza costante), e si sistema nel terreno come qualsiasi piazzale. Qualsiasi angolo di un piazzale può anche portare una propria quota, quindi un passo carrabile, una rampa o una terrazza inclinata è un piazzale con una quota su ogni angolo.
