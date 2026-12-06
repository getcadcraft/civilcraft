---
title: Disporre un layout proprio e salvare le configurazioni
summary: Scegliere quale pannello mostra il browser di progetto, Proprietà o il contenuto proprio del pannello, dove va la casella degli strumenti e cosa contengono le barre, salvarlo come layout personale e conservare intere configurazioni con un nome per passare dall'una all'altra.
keywords: layout, area di lavoro, disponi, personalizza, mio layout, layout proprio, pannelli, editor, browser di progetto, proprietà, casella degli strumenti, barra rapida, riquadro informazioni, ambiente di lavoro, configurazione, profilo, salva configurazione, passa a configurazione, esporta configurazione, importa configurazione, ccenv
from: 53e820be
---

Oltre ai tre layout integrati si può disporne uno proprio, e salvare l'intera configurazione con un nome, per tornarci con un solo passaggio.

## Disporre il proprio layout

1. Aprire {{ui:Impostazioni}} (l'ingranaggio, oppure {{key:Mod+,}}), scegliere {{ui:Globali}}, quindi {{ui:Layout}}.
2. Scegliere {{ui:Disponi un layout personale…}}. La finestra parte dal layout in uso adesso.
3. Assegnare un nome, quindi scegliere:
   - **Sopra il disegno:** la barra degli strumenti dell'app, una barra multifunzione oppure nessuna delle due; una barra del titolo; un riquadro informazioni e i controlli che contiene.
   - **Accanto al disegno:** la casella degli strumenti a sinistra, a destra o assente, con o senza {{ui:Strumenti personali}}; quale pannello contiene le tavolozze, quale sta in cima (il browser di progetto o Proprietà, ad esempio) e quali sono schede sotto di esso.
   - **L'area del disegno:** schede delle viste, una barra rapida e una barra delle viste con i controlli che si spuntano, la tavolozza di modifica, una barra di stato.
   - **Aspetto:** dimensione, contorni dei pulsanti e stile delle schede.
4. Scegliere {{ui:Usa questo layout}}. L'app vi passa subito, e ogni app che ha dei layout lo usa a sua volta.

Viene proposto solo ciò che ha questa app. Il layout compare in {{ui:Da add-on e file}}; {{ui:Esporta questo layout}} lo salva come file da dare a un collega, e il pulsante di rimozione lo elimina. I pannelli che riempie si ancorano, diventano mobili e passano nelle proprie finestre, come in [Disporre i pannelli](common:arrange-panels).

## La riga di comando solo sotto il disegno

Una riga di comando agganciata di norma occupa tutta la larghezza della finestra. Un file di layout (`.ccworkspace.json`) può impostare fino a dove arriva con `span` sul blocco della riga di comando:

```json
{ "block": "commandline", "place": "bottom", "span": "drawing" }
```

- `"drawing"` mette la riga agganciata (input e cronologia) in una striscia sotto il disegno soltanto. I pannelli laterali, come Layer e Proprietà, scendono accanto ad essa fino alla barra di stato.
- `"window"` è il valore predefinito: la riga occupa tutta la larghezza della finestra.

Il valore appartiene al layout, quindi resta al riavvio dell'app, all'apertura di un altro file o all'aggiornamento, e segue i pannelli che si ridimensionano, nascondono o raggruppano. Una riga di comando mobile o nascosta non è interessata. In CadCraft, una larghezza della riga di comando scelta nelle Impostazioni prevale su quella data dal layout. Gli altri valori della riga di comando nel file di layout (`history`, `log`, `width`, `mode`) sono nella guida al file di layout.

## Salvare la configurazione come ambiente di lavoro

Un ambiente di lavoro è l'intera configurazione per ogni app in questo browser: il layout, lo stile dei menu e i tasti, lo stile della barra degli strumenti, i pannelli e le loro dimensioni, e {{ui:Strumenti personali}}. Tema e lingua non ne fanno parte.

- **Salvare:** digitare un nome sotto {{ui:Ambienti di lavoro}} e scegliere {{ui:Salva la mia configurazione}}. Salvare con un nome esistente sostituisce quella configurazione.
- **Passare:** selezionare una configurazione nell'elenco e scegliere {{ui:Passa ad essa}}. L'app si ricarica in quella configurazione; se ci sono lavori non salvati, l'app chiede prima, come accade a ogni ricaricamento. Nel laboratorio, una configurazione che differisce dalla propria solo nei layout passa subito, senza ricaricare, e una configurazione conserva anche lo stile che ogni app ha per conto suo.
- **Condividere:** {{ui:Esporta}} salva la configurazione selezionata come file `.ccenv.json`; {{ui:Importa una configurazione…}} ne aggiunge una da un file. Un file imposta solo queste scelte, nient'altro.
- **Rimuovere:** selezionare una configurazione e scegliere {{ui:Rimuovi}}.

Si possono conservare fino a dodici configurazioni.

Per cambiare un layout senza aprire la finestra di dialogo (trascinare un blocco, fare clic destro su uno strumento), vedere [Modificare un layout sullo schermo](common:layout-edit). Per provare prima le disposizioni integrate, vedere [il layout con casella degli strumenti e riquadro informazioni](common:layout-toolbox), [il layout con barra multifunzione e browser di progetto](common:layout-ribbon) e [il layout Drafting](common:layout-drafting).
