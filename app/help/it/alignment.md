---
title: Impostare un tracciato orizzontale
summary: Disegnare un tracciato in base ai suoi PI, impostare i raggi delle curve e la progressiva iniziale, spostare i PI e leggere i dati delle curve e la progressiva e l'offset.
keywords: tracciato, nessuna soluzione, curva non entra, raggio massimo, raggio minimo, raggio di progetto, velocità di progetto, sovrapposizione, asse, pi, curva orizzontale, raggio, progressive, rettifilo, pc, pt, crea tracciato, disposizione del tracciato, progressiva offset
from: 81f61339
---

Un tracciato in CivilCraft è una catena di rettifili che passano per i punti di intersezione (PI), con una curva circolare in ogni PI interno che ha un raggio. È progressivato a partire da una progressiva iniziale scelta. Un progetto può contenere molti tracciati.

## Disegnare il tracciato

1. Premere {{key:A}}, oppure fare clic su {{ui:Tracciato}} nel gruppo **Progetto**.
   Il suggerimento dice "Tracciato: fare clic sui PI in ordine. Invio o doppio clic termina, Backspace elimina l'ultimo, Esc annulla."
2. Fare clic sul primo PI (l'inizio del tracciato).
3. Fare clic su ogni PI successivo in ordine. Una linea rossa segue il puntatore e mostra la lunghezza e la direzione del rettifilo che si sta disegnando, per esempio "212.40 ft  N 63°12'05" E".
4. Fare clic sull'ultimo PI (la fine del tracciato).
5. Premere {{key:Enter}}.
   Il tracciato viene disegnato con la progressiva ed è selezionato. La barra di stato dice, per esempio, "Tracciato 1: 386.36 ft, curve di raggio 100 ft dove entrano. Modificare i raggi in Proprietà; Profilo (R) per progettarne la pendenza."

Mentre si disegna: {{key:Backspace}} rimuove l'ultimo PI, {{key:Esc}} annulla, e trascinare su uno spazio vuoto sposta la vista senza aggiungere un PI.

:::warning
Terminare con {{key:Enter}}. Il doppio clic termina anche, ma in questa versione elimina il PI su cui si è fatto doppio clic. Fare clic una volta sull'ultimo PI, poi premere {{key:Enter}}.
:::

Ogni PI interno riceve una curva di 100 ft (30 m in un progetto in metri), oppure il raggio intero massimo che entra in metà di ciascun rettifilo se 100 ft non entrano. I PI molto acuti o diritti non ricevono alcuna curva.

## Impostare raggi e coordinate

Con il tracciato selezionato, il pannello destro mostra **Tracciato**:

1. **Nome** e **Progressiva iniziale**. Digitare una progressiva come `10+00` (piedi) o `0+500` (metri), oppure come numero semplice. Vedi [Unità, progressive e formati dei numeri](topic:units-and-stations).
2. **Lunghezza** e **Progressiva finale** sono calcolate automaticamente.
3. La tabella **PI** elenca per ogni PI **Est** e **Nord**, e un **Raggio** per ogni PI interno. Digitare un nuovo valore e premere {{key:Enter}}.
   - Un raggio di 0 crea un punto d'angolo senza curva.
   - Il primo e l'ultimo PI non hanno mai un raggio.
   - La piccola x alla fine di una riga rimuove quel PI (un tracciato mantiene almeno due PI).
4. Leggere l'elenco **Curve**: per ogni curva, le progressive di PC e PT, il raggio R, la deviazione Δ e il verso (sinistra o destra), la lunghezza L, il rettifilo T, l'esterna E e la corda.
5. La riga sotto le curve dà la direzione del primo rettifilo.

## Quando una curva non entra

Se le curve richiedono più rettifilo di quanto ce ne sia tra i loro PI, il tracciato non ha soluzione: non è disegnato correttamente finché non lo si corregge, ed è escluso dalle esportazioni LandXML. Un riquadro rosso dice il motivo, con i numeri, e propone ciò che entrerebbe:

- "Le curve al PI 2 e al PI 3 richiedono 240.00 ft di rettifilo tra loro (130.00 + 110.00), ma i PI distano 180.00 ft." — oppure, quando una sola ha una curva, "La curva al PI 2 richiede 240.00 ft di rettifilo verso il PI 1 …".
- Un pulsante per ogni PI imposta **il raggio massimo che entra** lì, lasciando invariata l'altra curva (deve entrare anche nell'altro rettifilo del PI). Dove entrambi i PI hanno una curva, **Entrambi** riduce i due raggi in proporzione finché si toccano appena.
- Quando una sola curva è più lunga del rettifilo, il riquadro dice che nessuna curva all'altro PI può entrare finché è così grande.
- Un PI che torna indietro di colpo non può avere una curva; il riquadro propone **Nessuna curva al PI n**.

Ogni pulsante è un solo passo: {{key:Mod+Z}} riporta i raggi com'erano. I raggi proposti sono arrotondati per difetto a 0.01, così entrano sempre.

### Un raggio minimo di progetto

Digitare un **Raggio minimo di progetto** (per esempio dalla velocità di progetto) per far verificare ogni curva; lasciarlo vuoto se non serve. Una curva sotto il minimo è elencata con un pulsante per **il raggio più piccolo che rispetta il minimo**, quando quel raggio entra. Quando non entra, il riquadro lo dice e dà il raggio massimo consentito dai rettifili, così si sa che bisogna spostare un PI o abbassare il minimo.

## Spostare i PI sulla pianta

1. Con {{ui:Seleziona}} attivo, fare clic sul tracciato per selezionarlo. Compaiono maniglie quadrate sui suoi PI.
2. Trascinare una maniglia. Il tracciato, la sua progressivazione, il profilo e il corridoio seguono.
3. Rilasciare. Lo spostamento è un solo passo di annullamento.

Aggiungere un PI tra due esistenti non è ancora disponibile: rimuovere il tracciato e disegnarlo di nuovo, oppure digitare nuove coordinate per i PI che si hanno.

## Leggere progressiva e offset

Spostare il puntatore sulla pianta. La barra di stato mostra il tracciato più vicino (o quello selezionato) con la progressiva e l'offset, **L** o **R** guardando verso la progressiva crescente, per esempio "Tracciato 1: Prog. 2+15.30, offset 18.42 R". Oltre una delle due estremità aggiunge "(oltre la fine)".

## Cosa viene disegnato

Sulla pianta, in DXF e in PDF: l'asse (rettifili come linee, curve come veri archi), una tacca ogni 50 ft (20 m) con una tacca più lunga e un'etichetta di progressiva ogni 100 unità, e tacche PC e PT etichettate con le loro progressive.

## Eliminare un tracciato

Selezionarlo e premere {{key:Delete}}, oppure fare clic su {{ui:Elimina}} nella barra degli strumenti o in fondo al pannello destro. Il suo profilo e il suo corridoio vanno con lui. {{key:Mod+Z}} lo riporta.

:::mac
Su una tastiera Mac, il tasto etichettato **delete** è {{key:Backspace}} per il browser e non elimina una selezione. Premere {{key:Delete}} (Fn e delete), oppure usare il pulsante {{ui:Elimina}}.
:::

## Avanti

- [Progettare un profilo verticale](topic:profile).

## Velocità e classe di progetto

Nelle Proprietà del tracciato, **Velocità di progetto** (km/h o mph) e **Classe di progetto** sono conservate con il tracciato, salvate nel progetto e scritte in IFC (Pset_RoadDesignCriteriaCommon). Non vengono verificate da sole: per verificare un tracciato rispetto a una norma nazionale, usare **Verifica con una norma nazionale** (sezione successiva), oppure impostare **Raggio minimo** dalla propria norma di progetto.

## Clotoidi

Una curva può avere una clotoide a ciascuna estremità: rettifilo, clotoide, curva, clotoide, rettifilo. Nella tabella dei PI, digitare una lunghezza in **Clotoide in ingresso** e **Clotoide in uscita** per un PI che ha un raggio. Il PI resta dov'è; la curva si sposta verso l'interno per fare spazio, quindi la distanza di tangente cresce dell'offset della clotoide. Le due lunghezze possono differire, e un PI con una sola lunghezza riceve una clotoide solo da quell'estremità.

L'elenco delle curve riporta poi TS, SC, CS e ST (rettifilo-clotoide, clotoide-curva, curva-clotoide, clotoide-rettifilo) con l'angolo della clotoide θs, le distanze di tangente e la distanza esterna. Le progressive scorrono lungo le clotoidi come ovunque. Le clotoidi che insieme ruotano più della curva sono rifiutate con il PI indicato; una clotoide più lunga di quanto consenta il rettifilo è una sovrapposizione, come per qualsiasi curva. La sopraelevazione usa la clotoide come tratto di transizione (vedi [Corridoio](topic:corridor)).

## Verifica con una norma nazionale

Nelle Proprietà del tracciato, **Verifica con una norma nazionale** permette di scegliere una norma e una delle sue categorie. CivilCraft verifica allora la planimetria e il profilo di progetto del tracciato ed elenca ogni rilievo in Problemi e in quel blocco, indicando il numero e dove è stampato (documento, edizione, pagina, tabella o sezione).

Cosa si verifica, dove la norma fornisce un valore: un raggio sotto il minimo, una curva sotto la soglia di transizione senza transizione o con una transizione troppo corta, il rapporto dei raggi e la lunghezza del rettifilo tra curve successive, la pendenza massima, e i raggi delle curve di cresta e di sella (un raggio sotto il raggio normale è una nota, sotto il minimo un avviso).

Fonti, ciascuna inserita dal documento pubblicato dal suo editore, al 2026-11-25:

- **ICTAAL**, edizione 2015 con l'aggiornamento 2021 (Cerema): categorie L1 e L2 per la carreggiata principale, e le classi di diramazioni e rampe del capitolo 5.
- **ICTAVRU**, ristampa di marzo 2009 (Certu, ora Cerema): categorie A 80, A 100, U 60 e U 80.
- **ARP 1994**: nessun valore inserito. L'edizione 1994 non è disponibile come documento dal suo editore, e i valori non vengono mai presi da altre copie.

Il blocco elenca anche ogni numero usato per la categoria scelta con la sua pagina, e ciò che non è stato inserito. Ogni norma dichiara di essere stata inserita dal documento pubblicato e di **non essere ancora stata verificata da un ingegnere stradale**. Questa è una verifica su tabelle inserite, non una dichiarazione di conformità: decide il professionista iscritto all'albo, con la norma stampata in mano. La rotazione trasversale nei termini della norma serve solo a dimensionare le transizioni. La struttura contiene tabelle di altri paesi nella stessa forma.
