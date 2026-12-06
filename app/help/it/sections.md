---
title: Linee di campionamento e sezioni trasversali
summary: Tagliare sezioni perpendicolari a un tracciato, vedere il terreno, il progetto e lo sterro e riporto a ogni progressiva, e ottenere volumi con il metodo delle aree medie.
keywords: distribuzione dei volumi, diagramma delle masse, punto di compensazione, ritiro, rigonfiamento, distanza di trasporto, prestito, discarica, tavole delle sezioni, tavole delle sezioni trasversali, sezioni pdf, sezioni, sezioni trasversali, linee di campionamento, vista delle sezioni, sterro, riporto, aree, metodo delle aree medie, volumi per aree medie, movimenti di terra, progressiva, offset, csv
from: 3596db96
---

Una sezione trasversale mostra la strada come sarà costruita: trasversalmente al tracciato a una progressiva, il terreno esistente, il progetto (il corridoio o il piazzale sistemato) e lo sterro e riporto tra essi.

## Aggiungere linee di campionamento

1. Scegliere **Geometria > Sezioni > Linee di campionamento...** (oppure digitare SAMPLELINES). Con un tracciato selezionato il pannello si apre su di esso; altrimenti fare clic su un tracciato nella pianta (Esc annulla). Nel pannello fare clic su {{ui:Aggiungi linee di campionamento}}. Le Proprietà del tracciato mostrano la spaziatura in una riga con un pulsante **Apri le linee di campionamento**.
2. Impostare **Ogni** (la spaziatura: 50 ft o 20 m per iniziare), **Larghezza sinistra** e **Larghezza destra** (quanto ciascuna sezione arriva dall'asse).
3. Per tagliare una sezione a una progressiva precisa, digitarla in **Aggiungi una progressiva** (per esempio `2+35`) e premere {{key:Enter}}.

Le sezioni sono tagliate a ogni multiplo intero della spaziatura, alle due estremità del tracciato, all'inizio e alla fine di ogni curva (PC e PT), e alle progressive che si aggiungono. Le linee di campionamento sono visibili sulla pianta come linee grigie attraverso il tracciato; escono anche in DXF, DWG e PDF sul layer C-ROAD-SCTN. Ogni modifica è un passo: {{key:Mod+Z}} lo annulla.

## La vista delle sezioni

Aprirla con {{ui:Vista delle sezioni}} nelle **Proprietà** del tracciato, con {{ui:Sezioni}} sotto **Superficie** › {{ui:Altro}}, oppure con {{key:X}}. Prende il posto della vista del profilo sotto la pianta.

- Scorrere le sezioni con le frecce nella sua barra, con l'elenco delle progressive, oppure con {{key:Left}} e {{key:Right}} quando la vista delle sezioni ha il fuoco ({{key:Home}} e {{key:End}} per la prima e l'ultima).
- La linea grigia è il terreno esistente, la linea rossa il progetto. Lo sterro è ombreggiato in arancione, il riporto in verde. I punti del corridoio sono segnati: CL (asse), EOP (bordo della carreggiata), SH (banchina) e DL (intersezione con il terreno).
- L'intestazione dà la progressiva, le aree di sterro e riporto di questa sezione e l'esagerazione verticale. **Adatta** riempie il pannello; scegliere 1× per vedere la sezione in scala reale.
- La linea spessa sulla pianta mostra quale sezione è sullo schermo.
- **Zoom e spostamento:** la rotella fa zoom attorno al puntatore, e trascinando si sposta la vista. {{ui:Adatta}} (oppure {{key:F}}, oppure un doppio clic) adatta di nuovo l'intera sezione.

## Misurare in una sezione

1. Fare clic su {{ui:Misura}} nella barra della sezione, oppure premere {{key:M}}. Il suggerimento dice "Fare clic sul primo punto, poi sul secondo."
2. Fare clic su due punti. Ognuno si aggancia a un'estremità di una linea o a un punto del corridoio (CL, EOP, SH, DL); tenere premuto {{key:Alt}} per un punto libero.
3. La lettura dà la distanza orizzontale (ΔH), la distanza verticale (ΔV), la pendenza in percento con il suo rapporto, e la lunghezza in linea retta, nelle unità del progetto.

Fare di nuovo clic per iniziare una nuova misura. {{key:Esc}} la cancella, e {{key:M}} disattiva Misura.

## Tavole delle sezioni

{{ui:Tavole delle sezioni (PDF)}} sotto **Linee di campionamento** mette ogni sezione su pagine PDF, in righe da sinistra a destra e dall'alto in basso in ordine di progressiva. Scegliere il **Foglio**, la **Scala della pianta** (la scala orizzontale delle sezioni) e l'**Esagerazione del profilo** (1×, 2×, 5× o 10×); la finestra dice quante sezioni entrano in una pagina e quante pagine ne risultano.

Ogni sezione mostra una griglia con offset e quote, il terreno (tratteggiato), il progetto, sterro e riporto ombreggiati (arancione e verde), i punti del corridoio, e sotto la sua progressiva e le sue aree di sterro e riporto. Ogni sezione nelle tavole è disegnata della stessa dimensione, abbastanza alta per la più grande; quando non entra nella pagina con la propria esagerazione, CivilCraft usa la più grande che entra e lo dice. La striscia del titolo riporta il tracciato, le progressive di quella pagina, le scale e "Foglio 1 di 3".

## A cosa sono misurati sterro e riporto

Un corridoio può avere strati sotto la pavimentazione: strati di pavimentazione, componenti di modelli, binario. Il menu **Volumi misurati fino a** nella barra della sezione sceglie fino a cosa arrivano sterro e riporto:

- **Superficie di fondo** (il punto di partenza): fino al fondo di quei componenti, quindi lo sterro include la profondità della stratigrafia della pavimentazione. Il fondo degli strati di un modello di terreno conta allo stesso modo (terreno superficiale su un piazzale, base sotto un parcheggio), e anche i totali dei movimenti di terra lo seguono.
- **Superficie superiore**: fino alla parte superiore del solo progetto, come prima che i componenti contassero.

Le aree nell'intestazione, i volumi sotto, il CSV e il diagramma delle masse seguono questa scelta, ed è salvata con il progetto.

## Volumi con il metodo delle aree medie

Tra due sezioni vicine, il volume è la media delle loro due aree per la distanza tra le loro progressive. La barra mostra i totali del tracciato, e {{ui:CSV}} scarica le aree e i volumi di ogni sezione con i totali progressivi (yard cubi per progetti in piedi, metri cubi per quelli metrici).

Le **Proprietà** mostrano gli stessi totali accanto ai volumi con il metodo a griglia di [Volumi di movimento di terra](topic:volumes). I due sono approssimazioni diverse: sezioni più vicine li avvicinano, e su una strada rettilinea in piano coincidono.

:::note
Sterro e riporto sono contati solo dentro le aree sistemate (le linee di intersezione di un corridoio o di un piazzale), come fa il metodo a griglia. Senza corridoio o piazzale il progetto è il terreno, quindi una sezione non mostra sterro né riporto.
:::

## Diagramma delle masse

**Diagramma delle masse** sotto **Linee di campionamento** disegna il diagramma delle masse dagli stessi volumi per aree medie: lungo le progressive, il totale progressivo di sterro meno riporto.

- **Ritiro (−) o rigonfiamento (+) dello sterro** dice cosa diventa un yard cubo di sterro una volta posato come riporto: −10 % (il valore di partenza, un segnaposto) significa che si riduce a 0.9; la roccia che rigonfia potrebbe essere +5 %. Usare il dato della propria relazione geotecnica.
- Dove la linea sale la strada è in sterro; dove scende, in riporto. Sopra lo zero (ombreggiato in arancione) la terra si muove verso progressive crescenti; sotto lo zero (verde), verso progressive decrescenti.
- I **punti di compensazione** sono dove la linea attraversa lo zero: tra due di essi sterro e riporto si bilanciano. La tabella elenca ogni tratto bilanciato, il volume spostato (il suo punto più alto o più basso) e la distanza media di trasporto (l'area ombreggiata divisa per quel volume).
- Dove la linea finisce fuori dallo zero, ciò che resta è **discarica** (sopra) o **prestito** (sotto). In quell'ultimo tratto conta come spostata solo la terra oltre il livello su cui finisce.

**CSV** salva l'ordinata di massa a ogni sezione, i tratti e il fattore.

## Sezioni trasversali in un file proprio

Le linee di campionamento appartengono al file in cui si è, anche su un tracciato referenziato da un altro file (vedi Corridoi). Un file fatto per le sezioni trasversali ottiene il suo terreno e il suo corridoio referenziando il tracciato con **Porta anche il terreno del file di origine** e **Porta anche i corridoi su quel tracciato** spuntati (vedi Corridoi): il pannello dice allora che le sue sezioni tagliano il terreno e i corridoi portati, e le aree sono uguali a quelle del file di origine. Senza di essi il file ha bisogno di un proprio terreno (aprire o importare i punti di rilievo o una superficie) e di un corridoio sul tracciato; il pannello Linee di campionamento dice quando manca il terreno.
