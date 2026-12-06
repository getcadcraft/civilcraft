---
title: Far scorrere un corridoio stradale
summary: Attivare un corridoio per un tracciato, impostare i valori di corsia, banchina e scarpata laterale, e leggere le sezioni, le linee di intersezione e i movimenti di terra che produce.
keywords: incrocio, raccordo d'angolo, raggio del raccordo, corsia di svolta, incrocio obliquo, intersezione, strada che incontra strada, strada laterale, incrocio a T, attraversamento, quota del piazzale, giunzione, raccordo, sopraelevazione, super, inclinazione, rampa, tabella dei tassi, pendenza trasversale, rotazione, corridoio, sezione tipo, sottosezione, strada, corsia, banchina, scarpata laterale, scarpata, intersezione con il terreno, sterro, riporto, sezioni, obiettivo, obiettivi, obiettivo di larghezza, obiettivo di quota, obiettivo di offset, allargamento, margine della carreggiata, seguire un altro corridoio
from: b2f49c27
---

Un corridoio fa scorrere una sezione tipo semplice lungo un tracciato e il suo profilo di progetto, la sistema nel terreno esistente e aggiunge il risultato alla superficie di progetto. Un tracciato può avere più corridoi su intervalli di progressive diversi, e un corridoio può essere costruito da modelli riutilizzabili per progressiva ([Modelli di corridoio](topic:corridor-templates)). La sezione tipo semplice qui sotto è la stessa su entrambi i lati; per dare a ciascun lato le proprie parti, vedi [Costruire ciascun lato da parti](topic:corridor#build-each-side-from-parts).

## La sezione tipo

Dall'asse verso l'esterno, su ciascun lato:

1. una **corsia** di una data larghezza, che scende dalla cresta con la **pendenza della corsia**
2. una **banchina** di una data larghezza alla **pendenza della banchina**
3. una **scarpata laterale** dal bordo della banchina fino a dove incontra il terreno: la **scarpata di sterro** dove il terreno è più alto, la **scarpata di riporto** dove è più basso

I valori di partenza sono segnaposto, non una norma di progetto:

| Valore | Piedi USA | Metri |
|---|---|---|
| Larghezza corsia | 12 ft | 3.6 m |
| Pendenza corsia | 2% | 2% |
| Larghezza banchina | 4 ft | 1.2 m |
| Pendenza banchina | 4% | 4% |
| Scarpata di sterro | 2 : 1 | 2 : 1 |
| Scarpata di riporto | 3 : 1 | 3 : 1 |
| Sezione ogni | 10 ft | 5 m |

Le pendenze delle scarpate laterali sono orizzontali su verticali (O:V): 3 : 1 significa 3 in orizzontale per 1 in verticale.

## Costruire il corridoio

Occorrono un tracciato senza errori e un profilo di progetto con almeno due PVI e senza errori.

1. Selezionare il tracciato.
2. Nel pannello destro, sotto **Corridoio - offset di elementi della sezione**, spuntare **Sweep di una sezione tipo lungo il profilo di progetto**.
   I campi compaiono e il corridoio viene costruito subito. La pianta mostra i bordi di corsia e banchina e le linee di intersezione; con {{ui:Di progetto (sistemato)}} scelto sotto **Visualizzazione**, le curve mostrano il nuovo terreno.
3. Modificare un valore: **Larghezza corsia**, **Pendenza corsia**, **Larghezza banchina**, **Pendenza banchina**, **Scarpata di sterro**, **Scarpata di riporto**, **Sezione ogni**. Premere {{key:Enter}} dopo ciascuno. Sterro, riporto e spaziatura delle sezioni devono essere maggiori di 0.
4. Leggere la riga sotto i campi, per esempio "39 sezioni da 0+00.00 a 3+86.36; sterro 240.2 cu yd, riporto 556.0 cu yd."

Le sezioni sono tagliate ad ogni passo di **Sezione ogni**, agli estremi, e all'inizio e alla fine di ogni curva orizzontale e verticale. Ogni sezione e le linee che la attraversano (asse, bordi di corsia e banchina, intersezione con il terreno) diventano linee di discontinuità della superficie di progetto.

Per spegnere il corridoio, deselezionare la casella. I suoi valori restano per la volta successiva.

## Quando non si costruisce

Un riquadro rosso sotto i campi dice perché:

| Messaggio | Cosa fare |
|---|---|
| "Il corridoio richiede un profilo di progetto senza errori." | Aggiungere PVI, oppure correggere le curve verticali sovrapposte (vedi [Progettare un profilo verticale](topic:profile)). |
| "Il profilo di progetto non si sovrappone al tracciato." | Spostare i PVI nell'intervallo di progressive del tracciato. |
| "Il corridoio richiede almeno due sezioni sulla superficie." | La maggior parte del corridoio è fuori dal terreno esistente. |
| "4 scarpate laterali escono dalla superficie prima di incontrare il terreno." | Vicino al bordo della superficie la scarpata non può raggiungere il terreno. Tenere la strada lontana dal bordo, oppure abbassare lì l'altezza di riporto o di sterro. |
| "Le linee di intersezione del corridoio si incrociano (le sezioni si sovrappongono, per esempio sul lato interno di una curva stretta). Usare un raggio maggiore o una sezione tipo più stretta." | Le sezioni sul lato interno di una curva stretta si sovrappongono. Aumentare il raggio o restringere la sezione tipo. |

Un corridoio con un problema non viene sistemato e non entra nei movimenti di terra.

## Corridoi e piazzali insieme

La superficie di progetto è costruita in ordine: prima ogni corridoio, poi ogni piazzale. Dove la sistemazione di un piazzale si sovrappone a un corridoio, vince il piazzale. Dove un elemento successivo si sovrappone a una strada, viene sostituita solo la parte di strada dentro la linea di intersezione dell'elemento successivo; il resto della strada, e ogni linea di discontinuità di terreno che la strada attraversa, mantiene la sua forma. I volumi sono calcolati dentro tutte le linee di intersezione insieme; vedi [Volumi di movimento di terra](topic:volumes).

## Sopraelevazione

In una curva la strada può inclinarsi verso l'interno, così il traffico è spinto meno verso l'esterno. Spuntare **Sopraelevare le curve** sotto **Sopraelevazione** nelle **Proprietà** del tracciato:

- Ogni curva circolare riceve un tasso **e** dalla tabella dei tassi: la prima riga che il raggio della curva raggiunge (una riga con un tasso vuoto mantiene la pendenza normale). La tabella e la **Pendenza relativa massima** (0.5 % per iniziare) sono segnaposto, non una norma: impostarli dai propri criteri di progetto. Aggiungere o rimuovere righe come serve.
- Le corsie ruotano attorno all'asse. Prima della curva la corsia esterna si appiattisce sulla **rampa** (pendenza normale ÷ e × transizione), poi sulla **transizione** (larghezza corsia × e ÷ la pendenza): la corsia esterna continua a ruotare finché tutta la strada scende di e verso l'interno; due terzi della transizione stanno prima della curva e un terzo su di essa. Dopo la curva accade lo stesso al contrario.
- Una banchina sul lato basso non è mai più piatta della sua corsia; sul lato alto mantiene la propria pendenza (ruota).
- La tabella sotto elenca il raggio, il tasso, la transizione e la rampa di ciascuna curva e dove inizia e finisce la sopraelevazione piena. Il **diagramma della sopraelevazione** disegna le pendenze trasversali di entrambe le corsie lungo le progressive (la corsia sinistra continua, la destra tratteggiata).
- Una curva troppo corta per raggiungere la sopraelevazione piena, o due curve le cui transizioni si sovrappongono, sono segnalate in un riquadro sopra la tabella.

Sezioni, volumi, vista 3D e tavole mostrano tutti la strada inclinata. Ogni modifica è un passo: {{key:Mod+Z}} lo annulla.

## Obiettivi

Un obiettivo sposta un punto di un lato della strada verso una linea: il **Bordo della carreggiata** o il **Bordo della banchina**, sul **Sinistra** o sul **Destra**. Ogni sezione incontra la linea perpendicolarmente all'asse, andando verso l'esterno solo su quel lato, quindi un obiettivo a destra non sposta mai il lato sinistro.

| Imposta | Cosa succede dove una sezione incontra la linea |
|---|---|
| **Larghezza** | Il punto sta sulla linea: la corsia (o la banchina) si allarga o si restringe fino a essa, mantenendo la sua pendenza trasversale. |
| **Quota** | Il punto assume la quota della linea lì, al proprio offset: la pendenza trasversale della corsia (o della banchina) segue. |

La linea può essere una linea caratteristica (qualunque sia il suo **Uso**) o una linea di un altro corridoio: il suo asse, i bordi della carreggiata, i bordi della banchina o le linee di intersezione. La linea di un corridoio segue quel corridoio: se si cambia l'altra strada, questa segue. CivilCraft costruisce prima l'altro corridoio; due corridoi che si puntano a vicenda in un anello sono rifiutati da un lato, e la tabella dice quale.

1. Selezionare il tracciato e attivare il suo corridoio.
2. Sotto **Obiettivi**, fare clic su {{ui:Aggiungi un obiettivo}}.
3. Scegliere il **Lato**, il **Punto**, cosa **Imposta** e la **Linea di riferimento**. Ogni modifica è un passo di annullamento.

**Risultato** dice a quante sezioni la linea è stata raggiunta. Le sezioni che non la raggiungono (oltre le sue estremità, o dove è dietro l'asse) mantengono i valori della sezione tipo. Una linea eliminata lascia il corridoio com'era prima dell'obiettivo, e la tabella lo dice. Un lato può avere un obiettivo di larghezza e uno di quota per ciascun punto.

## Costruire ciascun lato da parti

Attivare **Costruire ciascun lato da parti** sotto le impostazioni del corridoio. Ogni lato ha allora il proprio elenco, dall'asse verso l'esterno: corsie, una banchina, una cunetta, un cordolo, una fascia alberata, un marciapiede e, per ultima, la scarpata laterale fino al terreno (con le proprie proporzioni di sterro e riporto). Partire da {{ui:Strada extraurbana}} o {{ui:Strada urbana}}, aggiungere e rimuovere parti, spostarle con le frecce, e {{ui:Copia}} un lato sull'altro. Ogni modifica è un passo di annullamento.

Una pendenza trasversale è la caduta che si allontana dalla strada, quindi un marciapiede che scarica verso la strada è negativo. Un cordolo è una faccia dell'altezza indicata, una sommità della larghezza indicata e un eventuale dislivello sul retro. La sopraelevazione inclina ogni corsia nella prima riga; la cunetta, il cordolo, la fascia e il marciapiede pendono dal bordo delle corsie così come costruite. Gli obiettivi spostano ancora la fine delle corsie e l'ultima parte. Le sezioni trasversali segnano la linea di scorrimento della cunetta, la sommità e il retro del cordolo, e il resto. Su una curva con clotoidi la transizione è la clotoide: colmo di livello alla TS, sopraelevazione piena alla SC.

## Strati di pavimentazione

Una corsia, una banchina, una cunetta, una fascia alberata o un marciapiede possono avere la propria stratigrafia: sotto la parte, {{ui:Aggiungi uno strato}} aggiunge uno strato con un nome, un materiale, uno spessore e il suo tipo (superficie, binder, base, sottobase, copertura o altro), dall'alto in basso. Gli strati non spostano la superficie della strada (la sua sommità è la superficie di progetto); ciascuno sta sotto la sua parte, con la profondità misurata dritta in giù. Le sezioni trasversali disegnano il fondo di ciascuno strato come linea tratteggiata, e {{ui:Strati della pavimentazione: quantità}} elenca l'area in pianta e il volume di ogni strato (area lungo il corridoio dalle sue sezioni, volume = area × spessore). L'esportazione IFC scrive ogni strato come elemento proprio con il suo spessore e materiale (vedi [Esportazione e importazione IFC](topic:ifc)). Lo spessore che si digita è proprio: CivilCraft non dimensiona le pavimentazioni.

## Dove le strade incontrano strade, piazzali e percorsi

Con {{ui:Unisci le strade e i piazzali che incontra}} attivo (lo è per ogni corridoio), CivilCraft unisce un corridoio a ciò che incontra in pianta:

- **Una strada che finisce su un'altra strada** (la fine del suo tracciato sta sull'altra strada, o entro circa la metà della larghezza della propria carreggiata dal bordo di quella strada) è la strada laterale di un incrocio. La strada incontrata apre il proprio bordo per la carreggiata della strada laterale: attraverso la bocca, la banchina, il cordolo, la fascia e il marciapiede sono posati sulla pendenza trasversale della corsia e disegnati come pavimentazione. La strada laterale è posata sulla superficie della strada principale dove le due si sovrappongono, e raccordata ad essa in salita o in discesa sull'accesso.
- **Due strade che si incrociano** sono unite allo stesso modo da entrambi i lati. La strada elencata per prima sotto Tracciati è la strada principale; l'altra segue la sua superficie attraverso l'incrocio.
- **Una strada che finisce su un piazzale** (dentro di esso, o entro circa la metà della larghezza della sua carreggiata dal suo bordo) arriva alla quota del piazzale ed è raccordata ad essa sull'accesso.
- **Un percorso** (Paesaggio › Pavimentazioni) si ferma al bordo esterno di una strada, alla quota del marciapiede o della banchina lì, invece di stare sopra la strada. Un percorso che attraversa una strada diventa due pezzi. Una fine disegnata un po' prima di una strada (entro il doppio della larghezza del percorso) viene prolungata fino al suo bordo.

Le Proprietà dicono cosa ha unito ciascun corridoio, di quanto è stato alzato o abbassato lì e per quale lunghezza. Quella lunghezza è il maggiore tra 10 m (30 ft) e venti volte la variazione, e mai più del 45% del corridoio. **Il profilo di progetto non cambia**: la vista del profilo mostra ancora la linea di pendenza disegnata, e le sezioni, la superficie di progetto, i volumi e la vista 3D mostrano la strada come unita. Per rendere l'unione esatta per progetto, spostare l'ultimo PVI al livello che le Proprietà riportano.

Spegnere l'interruttore su un corridoio lo lascia esattamente come dicono il suo profilo e la sua sezione tipo; allora non prende parte a nessun incrocio, né come strada laterale né come strada principale. Le strade che si incontrano quasi in linea (sotto circa 20°) non vengono toccate, così come le piste.

### Raccordi d'angolo, corsie di svolta e incroci obliqui

I raccordi d'angolo di un incrocio sono arrotondati. Sotto **Incroci** nelle Proprietà di una strada, ogni incrocio che incontra (come strada laterale o come strada principale) ha un **Raggio del raccordo**, poi un raggio per ogni angolo. Il raccordo di un angolo è l'arco circolare tra il bordo di carreggiata della strada laterale e quello della strada principale: la lunghezza di tangente è il raggio diviso per tan(ψ/2) per l'angolo ψ tra i due bordi, quindi su un incrocio obliquo l'angolo acuto riceve un raccordo più lungo di quello ottuso. Lasciato vuoto, il raggio segue l'intersezione in pianta vicina (Suoli, strade, rilievo, miniere e collegamenti), oppure è di 9 m (30 ft) quando non c'è. Un raggio che non entra nella strada viene accorciato e le Proprietà lo dicono.

La superficie dentro ciascun raccordo è sistemata a partire dal bordo di carreggiata della strada principale, dal bordo di carreggiata della strada laterale e dall'arco tra loro (la sua quota raccordata da un punto di tangenza all'altro), quindi le curve di livello, le sezioni trasversali, i volumi e la vista 3D seguono l'angolo arrotondato. Le parti di cordolo e cunetta non sono portate attorno al raccordo: esso è sistemato alla quota di corsia della strada, prolungato con la pendenza trasversale della corsia.

Una **corsia di svolta** allarga la carreggiata di una strada man mano che si avvicina a un incrocio. Per ogni accesso (traffico da un lato o dall'altro) scegliere nessuna corsia di svolta, una corsia di svolta a sinistra o una a destra, poi la sua larghezza, la lunghezza del raccordo di allargamento e la lunghezza di accumulo: niente prima del raccordo, il raccordo fino alla larghezza piena, la larghezza piena per la lunghezza di accumulo fino all'incrocio. Il bordo di carreggiata e tutto ciò che sta fuori si sposta verso l'esterno, sistemato alla pendenza trasversale della strada, e il raccordo d'angolo su quel lato parte dal bordo allargato.

Le strade che si incontrano con un angolo diverso da 90° sono unite lungo il bordo dell'altra strada a quell'angolo. Sotto **45°** non si può posare un raccordo d'angolo: le Proprietà lo dicono, gli angoli restano squadrati e le strade sono comunque unite.

Cosa un incrocio non fa ancora: nessuna isola, il cordolo e la cunetta non sono disegnati attorno a un raccordo, una corsia di svolta è solo l'allargamento (nessuna segnaletica), e un corridoio costruito da modelli apre il proprio bordo nel modo semplice (un fosso o un muro nella sua condizione finale viene livellato attraverso la bocca, senza tombino). Per i raccordi d'angolo in pianta, i triangoli di visibilità e la segnaletica orizzontale vedi [Suoli, strade, rilievo, miniere e collegamenti](topic:soils-roads-survey-mines-links).

## Non ancora implementato

Gli obiettivi per la scarpata fino al terreno non sono ancora disponibili. Per un corridoio che cambia lungo la strada, con sinistra e destra separate, usare [Modelli di corridoio](topic:corridor-templates). Vedi [Non ancora implementato](topic:not-built-yet).
