---
title: Lavorare con il layout a casella degli strumenti e riquadro informazioni
summary: Passare l'app a una colonna di strumenti a sinistra con spazi per i propri, un riquadro informazioni in alto che segue lo strumento in corso o ciò che è selezionato, un navigatore a destra, una scheda per ogni vista, opzioni rapide e una tavolozza di modifica, e tornare al layout classico quando si vuole.
keywords: stile dell'interfaccia, layout, area di lavoro, casella degli strumenti, colonna degli strumenti, riquadro informazioni, barra informazioni, navigatore, mappa di progetto, barra rapida, opzioni rapide, tavolozza di modifica, tavolozza a comparsa, strumenti personali, strumenti preferiti, schede delle viste, finestra della casella degli strumenti, layout classico, cambia layout, passa a un altro layout
from: 0d11b511
---

**Casella degli strumenti e riquadro informazioni** è uno degli stili dell'interfaccia dell'app. Gli strumenti di disegno stanno in colonna a sinistra, un riquadro informazioni in alto mostra ciò che lo strumento in corso richiede o ciò che è selezionato, ogni vista ha una scheda, e una barra rapida sotto il disegno raccoglie alcune opzioni di uso quotidiano. Gli strumenti sono quelli dell'app: tutto ciò che si può fare nel layout classico funziona anche qui, e il disegno, lo stile dei menu e i tasti restano come sono.

## Sceglierlo

1. Aprire {{ui:Impostazioni}} (l'ingranaggio, oppure {{key:Mod+,}}).
2. Scegliere la scheda {{ui:Globali}}, quindi andare a {{ui:Stile dell'interfaccia}} › {{ui:Scegli uno stile}}.
3. Scegliere {{ui:Casella degli strumenti e riquadro informazioni}}.

Il layout cambia subito. La scelta vale per ogni app in questo browser: ogni app si apre in questo layout da quel momento, ed è già in posizione prima che la pagina venga disegnata, quindi non si vede mai prima il layout classico.

## Cosa c'è dove

- **Barra degli strumenti:** la barra dell'app resta in alto nell'area del disegno, con i suoi menu.
- **Riquadro informazioni:** sotto la barra degli strumenti. Mentre uno strumento è in esecuzione mostra lo strumento e ciò che richiede. Quando si sceglie qualcosa, mostra le sue impostazioni principali (per un muro: tipo, spessore, lunghezza, linea di posizione e altezza), e si possono modificare lì: una modifica è la stessa che in Proprietà, e {{key:Mod+Z}} la annulla. Senza nulla selezionato dice "Nessun oggetto selezionato". Ogni app vi aggiunge i propri riquadri, come il layer o il piano corrente, oppure il documento aperto.
- **Casella degli strumenti:** la colonna a sinistra, con gli strumenti dell'app in gruppi. Fare clic sul nome di un gruppo per ridurlo o riaprirlo. Lo strumento in corso è acceso.
- **Strumenti personali:** il primo gruppo della casella degli strumenti, con otto slot vuoti per gli strumenti più usati. Fare clic su uno slot vuoto per scegliere qualsiasi strumento o comando dell'app; oppure fare clic destro su uno strumento nella casella e scegliere {{ui:Aggiungi a Strumenti personali}}; oppure trascinare uno strumento su uno slot. Fare clic destro su uno slot per cambiarlo o svuotarlo. Gli slot restano salvati per ogni app in questo browser.
- **Navigatore:** il pannello destro. In alto c'è il browser di progetto dell'app (piante, sezioni, prospetti, viste 3D, abachi, tavole, secondo quanto l'app prevede): fare clic su una voce per aprirla. Sotto, {{ui:Proprietà}} e una scheda con gli altri contenuti del pannello destro.
- **Schede delle viste:** una scheda per ogni vista del file aperto (una tavola, una pianta, una scena…), sopra il disegno.
- **Barra rapida:** sotto il disegno, le impostazioni della vista e le opzioni di uso quotidiano disponibili nell'app, come scala, livello di dettaglio, intervallo di vista, adatta, pianta, divisione o 3D, snap e unità.
- **Tavolozza di modifica:** fare clic su qualcosa nel disegno e accanto al puntatore compare una piccola tavolozza con i comandi di modifica dell'app per quell'oggetto, come sposta, copia, ruota, specchia, duplica o elimina, e {{ui:Proprietà}}. {{key:Esc}}, la rotellina del mouse, un altro clic oppure il suo pulsante di chiusura la fanno sparire.

Uno strumento che non può essere eseguito in questo momento appare in grigio, e il suo suggerimento spiega il motivo. Fare clic su di esso, oppure premere {{key:Enter}} su di esso, per leggere il motivo in una casella.

{{key:Esc}} chiude prima lo strumento in corso, come nel layout classico, e ogni scorciatoia e {{key:Ctrl+Shift+F}} (modalità schermo) funzionano come prima.

## Dare alla casella degli strumenti una finestra propria

Il pulsante {{ui:Sposta la casella degli strumenti}} in cima alla casella ha {{ui:Sposta in una nuova finestra}}: la casella si apre in una finestra stretta propria, che si può mettere accanto all'app o su un secondo monitor. I tasti premuti lì raggiungono l'app. {{ui:Riporta la casella degli strumenti al suo posto}}, oppure chiudere quella finestra, la riporta a casa.

Le impostazioni della barra degli strumenti valgono anche per la casella: {{ui:Impostazioni}} › {{ui:Globali}} › {{ui:Barra degli strumenti}} › {{ui:Icone ed etichette}}, {{ui:Solo icone}} oppure {{ui:Solo etichette}}, e {{ui:Mostra i nomi dei gruppi (File, Disegna, …)}}.

## I propri pannelli restano propri

I pannelli sinistro e destro conservano tutto ciò che è descritto in [Disporre i pannelli](common:arrange-panels): ancorare, rendere mobile, fissare, nascondere, schede, {{ui:Sposta in una nuova finestra}} e {{ui:Reimposta layout}}.

## Tornare al layout classico

Aprire {{ui:Impostazioni}} › {{ui:Globali}} › {{ui:Stile dell'interfaccia}} › {{ui:Scegli uno stile}} e scegliere {{ui:CadCraft classico}}. Ogni barra, scheda e pannello torna dove era.

:::note
Su un telefono, o in una finestra larga 760 pixel o meno, l'app usa il suo layout da telefono qualunque sia la scelta. Una finestra più larga ripristina il proprio layout.
:::

Per provare un'altra disposizione, vedere [il layout con barra multifunzione e browser di progetto](common:layout-ribbon).

Per cambiare ciò che questo layout mostra, vedere [Modificare un layout sullo schermo](common:layout-edit); per una disposizione scura con barra dei menu e barra multifunzione vedere [il layout Drafting](common:layout-drafting).
