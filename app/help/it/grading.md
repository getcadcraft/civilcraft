---
title: Sistemare un piazzale per un edificio
summary: Disegnare un piazzale piatto, impostare la sua quota e le sue scarpate di sterro e riporto, e lasciare che CivilCraft lo raccordi al terreno esistente e lo aggiunga alla superficie di progetto.
keywords: muro di sostegno, muri di sostegno, lato verticale, muro al posto della scarpata, scarpata per lato, rilevato, sistemazione, piazzale, piazzale per edificio, intersezione con il terreno, linea caratteristica, gruppo di sistemazione, scarpata di sterro, scarpata di riporto, quota finita, superficie di progetto, sistemazione del sito
from: ea5c7719
---

Un piazzale è un'area piana a una quota. Dal suo bordo CivilCraft sistema verso l'esterno con la sua scarpata di sterro dove il terreno è più alto del piazzale e con la sua scarpata di riporto dove è più basso, fino a incontrare il terreno esistente. Quella linea di incontro è la linea di intersezione con il terreno. Il piazzale e le sue scarpate sostituiscono il terreno esistente dentro la linea di intersezione per formare la superficie di progetto.

## Disegnare il piazzale

Serve prima una superficie di terreno esistente.

1. Premere {{key:G}}, oppure fare clic su {{ui:Piazzale}} (scheda Sito, gruppo Progettazione del sito; nel layout classico, il gruppo **Progetto**).
   Il suggerimento dice "Piazzale: fare clic sui suoi angoli. Invio o doppio clic termina, Backspace elimina l'ultimo, Esc annulla."
2. Fare clic sugli angoli del piazzale in ordine, in un senso o nell'altro. Un contorno blu segue il puntatore.
3. Premere {{key:Enter}} dopo l'ultimo angolo (almeno tre).
   Il piazzale è disegnato e selezionato. Parte dalla quota del terreno al suo centro, arrotondata a 0.1, con una scarpata di sterro 2 : 1 e una scarpata di riporto 3 : 1. La barra di stato dice, per esempio, "Piazzale 1 alla quota 254.3 (il terreno al suo centro), sterro 2:1, riporto 3:1. Modificarli in Proprietà."

:::warning
Terminare con {{key:Enter}}. Anche il doppio clic termina, ma in questa versione elimina l'angolo su cui si è fatto doppio clic. Fare clic una volta sull'ultimo angolo, poi premere {{key:Enter}}.
:::

Il contorno del piazzale non deve incrociarsi da solo ("Il contorno del piazzale si incrocia da solo.").

## Impostare quota e scarpate

Con il piazzale selezionato, il pannello destro mostra **Piazzale**:

1. **Nome**.
2. **Quota**: la quota piatta del piazzale. Se gli angoli hanno quote proprie (la tabella degli angoli, o una rampa), cambiarla alza o abbassa l'intero piazzale: ogni angolo si sposta della stessa quantità.
3. **Scarpata di sterro** e **Scarpata di riporto**, come O:V (2 significa 2 : 1). Entrambe devono essere maggiori di 0.
4. **Area del piazzale** e **Angoli** sono mostrati come riferimento.

Premere {{key:Enter}} dopo ogni valore. La linea di intersezione, la superficie di progetto e i volumi si aggiornano subito.

Sotto i campi una riga dice per esempio "Linea di intersezione: 48 linee di scarpata (20 in sterro, 28 in riporto), la più lontana a 31.20 ft." La pianta mostra la linea di intersezione e le linee di scarpata in magenta.

## Come si trova l'intersezione con il terreno

- Le linee di scarpata partono da ciascun bordo perpendicolari ad esso, circa ogni ventesimo della dimensione del piazzale.
- Negli angoli esterni si aprono a ventaglio ogni 10°, così la scarpata gira attorno all'angolo.
- Negli angoli interni una linea corre lungo la bisettrice, dove si incontrano le scarpate dei due bordi.
- Ogni linea sale alla scarpata di sterro o scende alla scarpata di riporto finché non raggiunge il terreno.

## Scarpate per lato e muri di sostegno

Sotto **Lati e muri di sostegno** nelle Proprietà di un piazzale, di una piattaforma o di un rilevato, ogni lato può essere sistemato a modo suo. Il lato 1 va dal primo angolo cliccato al secondo, il lato 2 dal secondo al terzo, e così via.

- **Tutti i lati**: **Inclinato** usa le scarpate di sterro e riporto qui sopra su ogni lato; **Verticali: muri di sostegno** mette un muro su ogni lato.
- Per lato: **Scarpate sopra**, **Scarpate proprie** (digitare una scarpata di sterro e una di riporto per quel lato) oppure **Verticale (muro di sostegno)**.
- Digitare una scarpata come `3` o `3:1` (orizzontale su 1 verticale), `33%` o `18.4°`; viene mostrata come H:1. Le scarpate di sterro e riporto del piazzale accettano lo stesso.
- Un lato verticale non ha rilevato: un muro di sostegno corre lungo il bordo, dal piazzale giù fino al terreno esistente (in riporto) oppure dal terreno giù fino al piazzale (in sterro). **Spessore del muro** (0.3 m o 1 ft per iniziare) è di quanto il terreno fa un gradino dal bordo del piazzale al terreno esistente. I volumi di sterro e riporto escludono il rilevato che quel lato non ha più.
- Dove un muro incontra un lato inclinato, la scarpata gira attorno all'estremità del muro; due muri che si incontrano formano un'unione a smusso.
- Sotto i campi: la lunghezza dei muri, la faccia esposta (altezza × lunghezza), l'altezza massima e media.

La pianta disegna la faccia esterna di ciascun muro con brevi tacche trasversali e la sua altezza alle due estremità e nel punto più alto (sul layer dei muri di sostegno, che va anche in DXF e DWG). La vista 3D mostra i muri come solidi (Mostra › Muri di sostegno), e le esportazioni GLB, OBJ e USD li includono. Le sezioni attraverso il bordo mostrano il gradino.

**Avvisi** (nelle Proprietà e nel pannello Problemi): un muro più alto di **Avvisa sopra un'altezza di muro di** (1.0 m o 3.3 ft per iniziare) "può richiedere un muro progettato da un ingegnere o un permesso; verificare le regole locali", e, quando si digita la **Pendenza massima che il terreno regge**, qualsiasi lato la cui scarpata di sterro o riporto sia più ripida di quella. Sono avvisi: la sistemazione viene comunque costruita. Ogni modifica è un passo per {{key:Mod+Z}}.

## Spostare gli angoli

Selezionare il piazzale, poi trascinare una maniglia quadrata su un angolo. Ogni trascinamento è un passo di annullamento. Aggiungere o togliere un angolo non è ancora disponibile: eliminare il piazzale e ridisegnarlo.

## Quando non si sistema

Un riquadro rosso sotto **Movimenti di terra** indica il piazzale e il problema:

| Messaggio | Cosa fare |
|---|---|
| "3 linee di scarpata escono dalla superficie prima di incontrarla: il piazzale è troppo vicino al bordo della superficie o troppo alto/basso." | Spostare il piazzale dentro il bordo della superficie, oppure avvicinare la sua quota al terreno. |
| "La linea di intersezione si incrocia da sola (le scarpate di lati diversi del piazzale vanno una nell'altra). Rimodellare il piazzale o cambiare le scarpate." | Tipico di piazzali stretti o a L in sterro profondo o riporto alto. Allargare il piazzale, ridurre la differenza di quota o rendere più ripide le scarpate. |
| "Il contorno del piazzale si incrocia da solo." | Ridisegnare gli angoli in ordine intorno al piazzale. |

Un piazzale con un problema è lasciato fuori dalla superficie di progetto e dai volumi finché non è sistemato.

## Vedere il risultato

1. Nel pannello dei progetti, sotto **Superfici**, fare clic su {{ui:Di progetto (sistemato)}}. (Nel layout classico, impostare **Superficie** su di essa sotto **Visualizzazione**.)
   Le curve ora corrono piatte attraverso il piazzale e seguono le scarpate fino alla linea di intersezione.
2. Spostare il puntatore sul piazzale: la barra di stato mostra le quote **Terreno** e **Sistemato**.
3. Leggere sterro e riporto sotto **Movimenti di terra**; vedi [Volumi di movimento di terra](topic:volumes).

I piazzali sono sistemati dopo i corridoi, nell'ordine in cui sono stati disegnati. Un piazzale successivo sostituisce tutto ciò che sta prima dentro la sua linea di intersezione.

## Eliminare un piazzale

Selezionarlo e premere {{key:Delete}} (su Mac, Fn e delete), oppure fare clic su {{ui:Elimina}}.

## Non ancora implementato

I piazzali sono piatti: piazzali inclinati, linee caratteristiche con pendenza variabile, gradoni e sistemazione verso una distanza o una quota obiettivo non sono ancora disponibili. Vedi [Non ancora implementato](topic:not-built-yet).
