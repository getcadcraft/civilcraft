---
title: Lavorare con il layout a barra multifunzione e browser di progetto
summary: Passare l'app a una barra multifunzione a schede sopra il disegno, con Proprietà e un browser di progetto a sinistra e una scheda per ogni vista aperta, e tornare al layout classico quando si vuole.
keywords: stile dell'interfaccia, layout, area di lavoro, barra multifunzione, schede della barra multifunzione, browser di progetto, browser, tavolozze, tavolozza proprietà, schede delle viste, barra di stato, accesso rapido, comprimi barra multifunzione, finestra barra multifunzione, layout classico, cambia layout, passa layout, ancorato
from: b2410f4c
---

**Barra multifunzione e browser di progetto** è uno degli stili dell'interfaccia dell'app. Una barra multifunzione a schede corre in alto, Proprietà e un browser di progetto condividono il pannello a sinistra, ogni vista aperta ottiene una scheda sopra il disegno, e in basso c'è una barra di stato. Gli strumenti sono quelli dell'app: tutto ciò che si può fare nel layout classico funziona anche qui, e il disegno, lo stile dei menu e i tasti restano come sono.

## Sceglierlo

1. Aprire {{ui:Impostazioni}} (l'ingranaggio, oppure {{key:Mod+,}}).
2. Scegliere la scheda {{ui:Globali}}, quindi andare a {{ui:Stile dell'interfaccia}} › {{ui:Scegli uno stile}}.
3. Scegliere {{ui:Barra multifunzione e browser di progetto}}.

Il layout cambia subito. La scelta vale per ogni app in questo browser: ogni app si apre in questo layout da quel momento, ed è già in posizione prima che la pagina venga disegnata, quindi non si vede mai prima il layout classico.

## Cosa c'è dove

- **Barra del titolo:** il nome dell'app, i pulsanti di accesso rapido (apri, salva, annulla, ripristina), il nome del file aperto, {{ui:Cosa fa ogni strumento qui}} (un elenco di tutti gli strumenti con una casella di ricerca, che indica quali sono pronti e perché gli altri no), schermo intero, {{ui:Guida}} e {{ui:Impostazioni}}. In questo layout la barra del titolo prende il posto della barra dell'app.
- **Barra multifunzione:** gli strumenti dell'app in schede, ogni scheda in gruppi. {{ui:File}} a sinistra apre, salva e il resto. Alcune app aggiungono una scheda propria mentre si lavora in una particolare modalità o area di lavoro; si accende finché vale e poi scompare.
- **Barra delle opzioni:** sotto la barra multifunzione, ciò che lo strumento in corso richiede, oppure ciò che è selezionato.
- **Pannello di sinistra:** {{ui:Proprietà}} sopra, e sotto di esso le tavolozze (il browser di progetto e il contenuto proprio del pannello) come schede. Trascinare la linea tra di esse per dividere lo spazio.
- **Schede delle viste:** una scheda per ogni vista aperta (una tavola, una pianta, una scena…). Chiudere una scheda con il suo pulsante di chiusura; il file resta aperto.
- **Barra delle viste e barra di stato:** sotto il disegno, i controlli propri della vista (scala, zoom); in fondo, i messaggi dell'app.

Uno strumento che non può essere eseguito in questo momento appare in grigio, e il suo suggerimento spiega il motivo (ad esempio "Apri prima un file", oppure che l'app non ha ancora quello strumento). Fare clic su di esso, oppure premere {{key:Enter}} su di esso, per leggere il motivo in una casella.

## Usare la barra multifunzione da tastiera

Con una scheda della barra multifunzione a fuoco, {{key:Left}} e {{key:Right}} passano tra le schede, e {{key:Home}} e {{key:End}} portano alla prima e all'ultima. {{key:Esc}} chiude prima lo strumento in corso, come nel layout classico, e ogni scorciatoia e {{key:Ctrl+Shift+F}} (modalità schermo) funzionano come prima.

## Ridurre la barra multifunzione o darle una finestra propria

- Fare doppio clic su una scheda della barra multifunzione per ridurla alle sole schede; un clic su una scheda mostra poi i suoi strumenti finché non ci si sposta altrove. Fare di nuovo doppio clic per tenerla aperta. Anche il pulsante {{ui:Sposta la barra multifunzione}}, all'estremità destra della barra, ha {{ui:Comprimi la barra multifunzione}} e {{ui:Mantieni aperta la barra multifunzione}}. Ogni app ricorda la scelta.
- {{ui:Sposta la barra multifunzione}} › {{ui:Sposta in una nuova finestra}} mette la barra multifunzione in una finestra propria, per esempio su un secondo monitor. I tasti premuti lì raggiungono l'app. {{ui:Riporta la barra multifunzione al suo posto}}, oppure chiudere quella finestra, la riporta a casa.

Le impostazioni della barra degli strumenti valgono per la barra multifunzione: {{ui:Impostazioni}} › {{ui:Globali}} › {{ui:Barra degli strumenti}} › {{ui:Icone ed etichette}}, {{ui:Solo icone}} (la barra multifunzione mostra allora due righe di piccole icone per gruppo) oppure {{ui:Solo etichette}}, e {{ui:Mostra i nomi dei gruppi (File, Disegna, …)}}.

## I propri pannelli restano propri

I pannelli sinistro e destro conservano tutto ciò che è descritto in [Disporre i pannelli](common:arrange-panels): ancorare, rendere mobile, fissare, nascondere, schede, {{ui:Sposta in una nuova finestra}} e {{ui:Reimposta layout}}.

## Tornare al layout classico

Aprire {{ui:Impostazioni}} › {{ui:Globali}} › {{ui:Stile dell'interfaccia}} › {{ui:Scegli uno stile}} e scegliere {{ui:CadCraft classico}}. Ogni barra, scheda e pannello torna dove era.

:::note
Su un telefono, o in una finestra larga 760 pixel o meno, l'app usa il suo layout da telefono qualunque sia la scelta. Una finestra più larga ripristina il proprio layout.
:::

Per provare un'altra disposizione, vedere [il layout con casella degli strumenti e riquadro informazioni](common:layout-toolbox).

Per cambiare ciò che questo layout mostra, vedere [Modificare un layout sullo schermo](common:layout-edit); per una disposizione scura con barra dei menu e barra multifunzione vedere [il layout Drafting](common:layout-drafting).
