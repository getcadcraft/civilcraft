---
title: Primi passi con CivilCraft
summary: Cos'è CivilCraft, come aprirlo e i primi dieci minuti con il sito di esempio, dai punti alle curve di livello, a una strada e a un progetto salvato.
keywords: inizio, primo avvio, sito di esempio, introduzione, avvio rapido, guida, iniziare, nuovo progetto
from: 644186c2
---

CivilCraft è l'app di progettazione civile e di sistemazione dei siti della famiglia CadCraft. Prende punti di rilievo e li trasforma in una superficie (un TIN) con curve di livello, poi permette di impostare tracciati con profili di progetto, far scorrere una semplice sezione tipo stradale in un corridoio, sistemare piazzali di edifici fino al terreno, verificare una rete di tubazioni a gravità con le proprie regole e vedere i volumi di sterro e riporto. Legge e scrive LandXML, esporta la pianta in DXF e la stampa in PDF.

Se si è usato Civil 3D, le idee saranno familiari: punti, gruppi di punti, linee di discontinuità, tracciati per PI, profili per PVI, corridoi, sistemazione, reti di tubazioni. Il modo di lavorare è diverso, e molto più piccolo: non c'è riga di comando, né stili, né file di disegno. Leggere una volta [Provenienza da altri software civili](topic:coming-from) prima del primo lavoro vero.

## Cosa serve

- Un browser desktop recente: Chrome, Edge, Firefox o Safari. Vedi [Browser](common:browsers).
- Un mouse o un trackpad e una tastiera, oppure uno schermo touch: il disegno ha i pulsanti sullo schermo {{ui:Fine}}, {{ui:Annulla punto}} e {{ui:Annulla}} (vedi [Mouse, trackpad e touch](topic:keyboard#mouse-trackpad-and-touch)).
- La pianta si disegna in 2D con la tela del browser. La [vista 3D](topic:site-3d) usa la grafica WebGL del browser; se non può avviarsi, la barra di stato dice perché e la pianta funziona comunque.
- Nessun account e nessun caricamento. I file si aprono sul computer e si salvano come download. Vedi [I tuoi file](common:your-files).

:::note
CivilCraft oggi gira come una versione sperimentale per browser ancora in costruzione. Le versioni desktop non sono ancora disponibili, e il salvataggio nel cloud nemmeno. Tutto ciò che si crea resta sul computer finché non lo si salva o esporta.
:::

## Aprire CivilCraft

1. Aprire CivilCraft nel browser.
2. Attendere che lo schermo si riempia: una barra degli strumenti in alto, un pannello a sinistra, la pianta al centro e un pannello **Proprietà** a destra.
3. Su una pianta vuota compare un riquadro intitolato **Inizia con i punti di rilievo**. Elenca i primi passi e ha un collegamento, {{ui:Apri il sito di esempio}}.

Per usare CivilCraft più tardi senza connessione, fare clic su {{ui:Salva per l'uso offline}} nella barra dell'app e attendere {{ui:Pronto per l'uso offline}}. Include questa guida, il sito di esempio e le librerie 3D e GIS. Vedi [Offline](common:offline). Premere {{key:F1}} oppure fare clic su {{ui:Guida}} in qualsiasi momento per aprire questa guida accanto all'app.

## I primi dieci minuti: il sito di esempio

Il sito di esempio è un piccolo rilievo in piedi USA: 276 punti in coordinate di proiezione di stato, una cresta, una depressione con una linea di flusso e due orli di sponda. Viene con l'app, quindi si può seguire senza un file proprio.

1. Fare clic su {{ui:Apri il sito di esempio}} nel riquadro sulla pianta.
   Si apre la finestra **Importa punti**. Dice "276 punti letti come PNEZD (dalla riga di intestazione), separati da virgole." e mostra le prime righe.
2. Fare clic su {{ui:Importa}}.
   La pianta si riempie di punti, curve di livello e del bordo della superficie. La barra di stato in basso dice che i punti sono stati importati e quanti triangoli ha la superficie (546).
3. Guardare sotto **Punti** nel pannello di sinistra. I punti sono raggruppati per la prima parola della loro descrizione: CP, FL, GRD, RIDGE, TBN, TBS e TREE.
4. Nella colonna **Superficie** di quella tabella, impostare **FL**, **RIDGE**, **TBN** e **TBS** su {{ui:Linea di discontinuità}}.
   La superficie si ricostruisce subito. I dati **Superficie** ora dicono "Linee di discontinuità: 4", e le curve si piegano bruscamente lungo la linea di flusso e la cresta invece di tagliarle.
5. Spostare il puntatore sulla pianta. La barra di stato mostra l'est e il nord sotto il puntatore e la quota del terreno lì.
6. Sotto **Visualizzazione**, impostare {{ui:Curve di livello ogni}} a 0.5 ft e attivare {{ui:Fasce di quota}}. Compare una scala di colori con una legenda sotto le caselle. Disattivare di nuovo le fasce quando si è finito.

Ora si ha una superficie di terreno esistente. Poi, una strada.

## Impostare una strada corta

1. Premere {{key:A}} (oppure fare clic su {{ui:Tracciato}} nel gruppo **Progetto**).
2. Fare clic su tre punti attraverso il sito, uno dopo l'altro. Una linea rossa segue il puntatore e mostra lunghezza e direzione del rettifilo successivo.
3. Premere {{key:Enter}} per terminare.
   Il tracciato compare con la progressiva. Il pannello destro mostra **Tracciato**: la sua lunghezza, la tabella dei PI e la curva al PI centrale (raggio di 100 ft, o più piccolo se 100 ft non entrano).
4. Nel pannello destro, sotto **Profilo di progetto**, fare clic su {{ui:Inizia dal terreno}}.
   La vista del profilo si apre sotto la pianta con il terreno esistente e una pendenza di progetto rettilinea da un'estremità all'altra.
5. Premere {{key:I}} per attivare {{ui:Aggiungi PVI}}, poi fare clic una volta nella vista del profilo vicino al centro. Compare un PVI.
6. Nella tabella dei PVI a destra, digitare una lunghezza di curva (per esempio 100) nella casella **Curva L** del PVI centrale e premere {{key:Enter}}. Il profilo ora ha una curva verticale, con il suo valore K etichettato.
7. Sotto **Corridoio**, spuntare **Sweep di una sezione tipo lungo il profilo di progetto**.
   La strada viene sistemata nel terreno: corsie, banchine e scarpate fino all'intersezione con il terreno. Il blocco **Movimenti di terra** mostra sterro e riporto.

Non preoccuparsi dei valori esatti. Ogni numero si può cambiare nel pannello destro, e {{key:Mod+Z}} annulla l'ultima modifica.

## Salvare il lavoro

1. Digitare un nome in **Nome**, in alto nel pannello di sinistra.
2. Premere {{key:Mod+S}} (oppure fare clic su {{ui:Salva}}).
   Il browser scarica un file con il nome del sito, che termina con `.civilcraft`. Contiene i punti, le impostazioni della superficie, i tracciati, i profili, i corridoi, i piazzali e le tubazioni.
3. Per continuare più tardi, fare clic su {{ui:Apri}} (oppure premere {{key:Mod+O}}) e scegliere quel file, oppure trascinarlo sulla pianta.

:::warning
Non c'è salvataggio automatico. Se si chiude la scheda con modifiche non salvate, il browser chiede se uscire; se si esce, le modifiche si perdono. Salvare spesso.
:::

## Dove andare dopo

- [Importare punti di rilievo](topic:import-points) con i propri file.
- [Costruire e rifinire la superficie](topic:build-surface) con linee di discontinuità e un contorno.
- [Lo schermo, parte per parte](topic:workspace).
- [Tasti e mouse](topic:keyboard).
