---
title: Modificare un punto di rilievo
summary: Cambiare il numero, le coordinate, la quota o la descrizione di un punto, oppure trascinarlo in un altro punto della pianta.
keywords: modifica punto, sposta punto, cambia quota, rinumerare, numero punto, descrizione, trascina, nord, est, fissare un punto, errore di misura
from: 235d8727
---

Una misura sbagliata, un'altezza dell'asta errata, una descrizione scritta male: si corregge il singolo punto, e la superficie segue.

## Cambiare i valori di un punto

1. Con {{ui:Seleziona}}, fare clic sul punto nella pianta. **Proprietà** mostra il suo numero, est, nord, quota e descrizione in caselle.
2. Digitare il nuovo valore e premere {{key:Enter}} (oppure fare clic altrove). Lasciare **Quota** vuota per un punto senza quota.
3. La superficie, le curve di livello e tutto ciò che ne deriva si aggiornano subito.

Ogni modifica è un passo: {{key:Mod+Z}} lo annulla e {{key:Mod+Y}} lo ripete. Un valore che CivilCraft non può usare (un numero che un altro punto ha già, lettere in una coordinata) viene rifiutato: la casella è evidenziata e la barra di stato dice perché.

**Seconda lettura** è un numero facoltativo del punto (usato solo dal metodo di contornatura Cokriging, vedi [Curve di livello](topic:contours)). Digitarne uno, oppure lasciare la casella vuota per nessuno. Anche un punto creato da un blocco o letto da una colonna può averne uno.

Una nuova descrizione con un nuovo codice crea un nuovo gruppo di punti, come fa un'importazione (vedi [Costruire una superficie](topic:build-surface)).

## Spostare un punto sulla pianta

1. Selezionare il punto (riceve un anello).
2. Trascinare l'anello. La barra di stato mostra l'est e il nord dove andrà il punto.
3. Lasciare per spostarlo; la sua quota resta. Premere {{key:Esc}} prima di lasciare per rimetterlo a posto.

## Le linee di discontinuità seguono il punto

Una linea di discontinuità disegnata con lo strumento {{ui:Linea di discontinuità}} copia i punti per cui passa. Quando si sposta un punto o se ne cambia la quota, i vertici della linea di discontinuità su di esso si spostano con esso, nello stesso passo. I gruppi di linee di discontinuità creati da descrizioni sono sempre ricostruiti dai punti.

:::note
Una superficie letta da un file LandXML conserva i propri triangoli: le modifiche ai punti la cambiano solo dopo {{ui:Ricostruisci la superficie dai punti}}.
:::

## Punti di progetto

Un punto di progetto è un punto che si colloca da sé, non uno letto da un file di rilievo. Aprire la scheda **Geometria** (nel layout della barra degli strumenti: **Superficie**, **Altro**), scegliere **Punto di progetto** e fare clic sulla pianta: il clic si aggancia a punti di rilievo e di progetto, vertici e spigoli delle linee caratteristiche, e angoli di piazzali o tracciati (tenere premuto {{key:Alt}} per nessun aggancio). La sua quota è quella digitata nella barra, altrimenti quella dell'oggetto agganciato (la quota della linea caratteristica lì, o del punto stesso), altrimenti quella del terreno esistente. Il numero è il successivo libero, oppure il successivo dentro l'intervallo di progetto digitato nella barra (per esempio da 5000 a 5099). Ogni clic è un passo di annullamento.

I punti di progetto sono disegnati come rombi rossi con il loro numero, quota e descrizione. Si modificano, si spostano, si eliminano, si selezionano, si aggiungono a un terreno, si agganciano, si picchettano ed esportano esattamente come i punti di rilievo, e sono salvati nel file di progetto (una versione più vecchia li legge come punti di rilievo). Non vengono mai usati per costruire il terreno esistente.

## Gruppi di punti

**Superficie**, **Altro**, **Gruppi di punti...** conserva gruppi con nome di punti per rapporti, esportazioni e modifiche in blocco. Un gruppo si crea con regole (il codice di descrizione con `*` e `?`, la descrizione intera, i numeri dei punti come `1-100, 205`, rilievo o progetto, un intervallo di quote) più elenchi di punti da includere o escludere. I gruppi seguono i punti quando cambiano. Da un gruppo si possono mostrare o nascondere i suoi punti sulla pianta, selezionarne i membri, modificarli insieme (impostare, aggiungere o sostituire il testo della descrizione, alzare o abbassare la quota), aprire una tabella di rapporto, scaricarla come CSV, esportare i punti come PNEZD o aggiungerli a un terreno. I gruppi automatici per chiave di descrizione funzionano come prima.

## Scheda Geometria, pulsanti Scegli e pulsanti dei punti

Sulla barra multifunzione, la scheda **Geometria** contiene gli strumenti da cui parte ogni disciplina: **Punti** (Punto di progetto, Gruppi di punti), **Tracciati**, **Profili**, **Sezioni** e **Importa ed esporta** (LandXML, Importa dati GIS, Esporta dati GIS). I punti non sempre fanno parte di una superficie: vertici di proprietà, picchetti di servitù, punti di controllo del rilievo, punti come costruiti, segni di piena e punti di progetto provvisori stanno tutti qui.

Selezionare un punto e le sue Proprietà mostrano un pulsante **Scegli** accanto a **Est**, **Nord** e **Quota**. Premerlo, poi fare clic sulla pianta. Il clic si aggancia (tenere premuto {{key:Alt}} per nessun aggancio). Est e Nord prendono entrambi il punto agganciato. La quota prende quella dell'oggetto agganciato (un punto di rilievo, un vertice o un angolo, oppure una linea in quel punto), altrimenti quella del terreno lì; la riga di stato dice quale. Ogni scelta è un passo di annullamento.

Trascinare un punto sulla pianta si aggancia anch'esso, a punti, vertici, angoli e linee, ma mai al punto stesso.

Sotto i campi c'è una fila di pulsanti per le scorciatoie dei punti: aggiungere punti alla selezione, rimuoverli, selezione a riquadro, copia, duplica, elimina e deseleziona tutto. Aggiungi, rimuovi e riquadro restano attivi finché non si preme di nuovo il pulsante o {{key:Esc}}; mentre uno è attivo, un semplice clic (o un semplice trascinamento per il riquadro) fa ciò che fanno {{key:Shift}}+clic e {{key:Shift}}+trascinamento. Le scorciatoie funzionano comunque dopo aver fatto clic sulla pianta: {{key:Shift}}+clic, {{key:Shift}}+trascinamento di un riquadro, {{key:Mod+C}}, {{key:Mod+D}} (le copie seguono il puntatore finché non si fa clic per collocarle), {{key:Delete}} e {{key:Esc}}.
