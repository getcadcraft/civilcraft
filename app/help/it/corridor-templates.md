---
title: Modelli di corridoio e modelli di terreno
summary: Creare piccoli modelli riutilizzabili (cordolo e cunetta, marciapiede, muro, fosso), costruire un corridoio con essi per progressiva con sinistra e destra separate, dividere un tracciato in più corridoi e stendere materiali a strati su un terreno.
keywords: modello, modelli, libreria dei modelli, creazione modello, sezione tipo, assieme, sottoassieme, componenti, codici di punto, condizione finale, intersezione con il terreno, fosso, muro di sostegno, cordolo, cunetta, marciapiede, regioni, intervallo di progressive, più corridoi, sinistra e destra, modello di terreno, strato superficiale, pavimentazione, base, stendere, materiali, quantità
from: be942855
---

Un **modello** è una piccola sezione trasversale che si disegna una volta e si riusa: punti con offset, pendenze e codici di punto, e componenti con materiali. Un corridoio può essere costruito da modelli per progressiva, con su ciascun lato i propri modelli di pavimentazione e la propria condizione finale, e gli stessi modelli possono essere stesi su un terreno.

:::warning
I modelli di esempio sono segnaposto da cui partire. I loro numeri non sono presi da alcuna norma o ente. Un ingegnere deve verificare ogni modello, e ogni valore che gli si dà, prima di usarlo per un progetto.
:::

## Aprire i modelli

Aprire {{ui:Superficie}} › {{ui:Altro}} › {{ui:Modelli di corridoio…}} (in una barra multifunzione: la scheda {{ui:Corridoi}}; oppure digitare {{cmd:TEMPLATES}}). La finestra ha tre elenchi:

- **In questo progetto**: i modelli che usano i corridoi e i modelli di terreno di questo progetto. Sono salvati nel file di progetto.
- **La mia libreria**: modelli conservati in questo browser e offerti in ogni progetto. Usare {{ui:Salva nella Mia libreria}} su un modello di progetto per conservarlo.
- **Esempi**: due corsie con strati, cordolo e cunetta, marciapiede, intersezione con il terreno, fosso, muro di sostegno, terreno superficiale sotto il terreno, e pavimentazione sul terreno. Ciascuno è contrassegnato "Da verificare da un ingegnere".

{{ui:Usa in questo progetto}} copia un modello della libreria o di esempio nel progetto. {{ui:Esporta i modelli di questo progetto}} li salva come file `.cctemplates.json`, e {{ui:Importa un file}} ne legge uno nel progetto e nella Mia libreria. Usare il file per condividere modelli o spostarli su un altro computer.

## Creare un modello

{{ui:Nuovo modello}} (oppure {{ui:Modifica}} su un modello di progetto) apre l'editor dei modelli. Disegnare il lato destro, verso l'esterno a partire dal punto 0,0 del modello; il lato sinistro usa lo stesso modello verso l'esterno a sinistra.

1. Dare un nome e un tipo: **Pavimentazione** (il modello successivo si attacca alla sua fine), **Condizione finale** (incontra il terreno) oppure **Modello di terreno**.
2. Aggiungere i **valori**: numeri con nome, come una larghezza `w` o una pendenza `s`. Una casella numerica in qualsiasi punto del modello accetta un numero o il nome di un valore; `-t` è il valore `t` reso negativo. Un corridoio può dare a ciascun uso del modello i propri valori, così un solo modello di cordolo serve ogni altezza di cordolo.
3. Aggiungere i **punti** in ordine. Ciascuno è posizionato a partire da un punto precedente (o dal punto 0,0) secondo il suo vincolo:

| Vincolo | Posiziona il punto |
|---|---|
| Offset a pendenza | Un offset verso l'esterno e una pendenza (salita per scorrimento; −0.02 scende del 2%) |
| Offset e salita | Un offset e una salita |
| Dritto in su o in giù | Solo una salita |
| Scarpata fino al terreno | Verso l'esterno dal suo punto fino al terreno, al rapporto di sterro dove il terreno è più alto e al rapporto di riporto dove è più basso |
| Fino al terreno | Un offset, poi dritto in su o in giù fino al terreno |
| Muro di sostegno | Un muro dello spessore indicato: in sterro il suo bordo superiore incontra il terreno sul fronte della strada; in riporto la strada passa sopra e la sua faccia esterna scende fino al terreno |

   Spuntare **Superiore** per i punti che la superficie finita attraversa. L'ultimo punto superiore è dove inizia il modello successivo su quel lato. Un **Obiettivo** permette a un corridoio di spostare il punto: il suo offset o la sua quota viene da una linea.
4. Aggiungere i **componenti**: forme chiuse attraverso codici di punto (`0` è il punto 0,0), ciascuna con un nome, un materiale e un tipo. Le loro aree danno i volumi.

Il disegno segue ogni modifica in scala reale, e l'elenco sotto dice cosa non va (un punto che incontra il terreno prima della fine, un valore che il modello non ha, un componente senza area). {{ui:Aggiungi a questo progetto}} o {{ui:Salva}} lo mantiene, come un solo passo di annullamento.

## Costruire un corridoio da modelli

Selezionare un tracciato con un corridoio e, nelle sue Proprietà, trovare il blocco **Corridoio - per modelli** e attivare {{ui:Costruisci da modelli per progressiva}}. Il corridoio parte con gli esempi a due corsie e intersezione con il terreno su entrambi i lati.

- **Regioni.** Ogni regione inizia a una progressiva e arriva a quella della regione successiva. {{ui:Aggiungi una zona}} ne aggiunge una; cambiare la sua progressiva iniziale nella sua casella.
- **Sinistra e destra separate.** Ogni lato di ogni regione ha il proprio elenco di **Pavimentazione**, dall'asse verso l'esterno, e la propria **Condizione finale**: intersezione con il terreno, fosso, muro, o qualsiasi modello che incontra il terreno. Senza condizione finale il lato interseca il terreno alle scarpate di sterro e riporto del corridoio. {{ui:Copia da sinistra a destra}} copia un lato.
- **Valori e obiettivi.** Sotto ogni modello su un lato, una casella per ogni valore (vuoto = il valore del modello) e, per un punto che accetta un obiettivo, la linea caratteristica o la linea di un altro corridoio che lo sposta.
- **Da** e **A** limitano il corridoio a una parte del tracciato.

Le sezioni, le linee in pianta per ogni codice di punto, la superficie di progetto, il picchettamento e i movimenti di terra seguono tutti. Le Proprietà elencano il volume di ogni componente per lato e per regione (metodo delle aree medie lungo l'asse). La sopraelevazione e gli obiettivi di bordo del corridoio non vengono usati mentre il corridoio è costruito da modelli.

## Più corridoi su un tracciato

Sotto **Corridoi su questo allineamento**, {{ui:Aggiungi un corridoio}} aggiunge un corridoio sul resto del tracciato: il primo corridoio riceve una progressiva finale a metà (o mantiene la sua), e il nuovo inizia lì con l'ultima regione di modelli del primo. Ogni corridoio ha il proprio nome, intervallo di progressive, modelli e movimenti di terra. Disattivarne uno con la sua casella {{ui:Attivati}}. Dove due intervalli si sovrappongono, il corridoio successivo sistema sopra il precedente.

## Modelli di terreno

Un modello di terreno stende gli strati di un modello su un terreno a partire dal suo punto 0,0: uno strato sotto il punto 0,0 entra nel terreno (terreno superficiale da asportare), uno strato sopra vi sta sopra il terreno (base e pavimentazione su un parcheggio). Larghezze e pendenze non contano, conta solo la profondità di ciascun componente sopra o sotto il punto 0,0.

Aprire {{ui:Superficie}} › {{ui:Altro}} › {{ui:Modelli di terreno…}} (in una barra multifunzione: la scheda {{ui:Superfici}}, gruppo {{ui:Terrains}}; oppure digitare {{cmd:TERRAINTEMPLATES}}); il blocco è anche nelle Proprietà del progetto. {{ui:Aggiungi un modello di terreno}} ne aggiunge uno con l'esempio del terreno superficiale. Per ciascuno scegliere:

- il **modello** (i suoi valori possono essere cambiati solo per questo),
- il **terreno**: il terreno esistente o la superficie di progetto,
- la **forma** che lo ritaglia: il terreno intero, una particella, un piazzale o una linea caratteristica chiusa. Più modelli di terreno possono usare forme diverse sullo stesso terreno.

Ogni strato elenca il suo spessore, l'area in pianta e il volume. Il volume è l'area in pianta per lo spessore, lo spessore misurato dritto in giù; l'area è misurata su una griglia, e viene data anche l'area stesa (inclinata). Le forme sono disegnate sulla pianta sul layer C-TOPO-TMPL. Gli strati sono disegnati nelle sezioni trasversali, in una sezione libera e nella vista 3D ([Tagliare una sezione attraverso il modello](topic:model-cut)). I modelli di terreno non cambiano la superficie di progetto, ma il fondo dei loro strati fa parte della superficie di fondo a cui si misurano sterro e riporto (vedi [Campionamento e sezioni trasversali](topic:sections)): uno strato di terreno superficiale di 0.5 ft su un piazzale toglie 0.5 ft dalla profondità del riporto, dal volume del piazzale e dai totali dei movimenti di terra allo stesso modo. Scegliere lì la superficie superiore per misurare solo fino alla parte superiore del progetto.

## Materiali e quantità

Il blocco Movimenti di terra del progetto elenca i **Materiali dai modelli**: ogni componente del corridoio e ogni strato di modello di terreno con il suo volume. {{ui:Invia a TakeoffCraft}} li scrive nel file delle quantità dopo sterro e riporto, una voce ciascuno, in yard cubi (progetti in piedi) o in metri cubi.

## File

Modelli, regioni, corridoi aggiuntivi e modelli di terreno sono salvati nel file di progetto. Un progetto che non ne usa nessuno viene salvato esattamente come prima, e le versioni precedenti di CivilCraft aprono un progetto che li usa (ignorano i modelli e costruiscono la sezione tipo propria del corridoio).
