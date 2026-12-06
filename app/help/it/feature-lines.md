---
title: Linee caratteristiche
summary: Disegnare linee 3D da quotare vertice per vertice, farne offset a gradini con un salto in alto o in basso, e usarle come linee di discontinuità del terreno o come piazzali inclinati nel progetto.
keywords: comandi linee caratteristiche, esegui poi scegli, ribbon, aggiungi al terreno, aggiungi al gruppo di feature, scarpata fino alla superficie, elemento longitudinale, linee di team, FLTRIM, FLEXTEND, FLBREAK, FLJOIN, FLREVERSE, FLTERRAIN, FLGROUP, FLOFFSET, FLSLOPE, FLLONG, FLTEAM, elemento di costruzione, linea di costruzione, linea di controllo, linea nascosta, linea di controllo del fosso, diritto di passaggio, allargamento, obiettivo, curva tangente, PI, punto di intersezione, curva a gomito, non tangente, raccordo, taglia, estendi, spezza, unisci, inverti, arco, curva, raggio, arco 3D, elica, cordolo curvo, sovrapposizione di pendenza, sovrapposizione di quota, frecce di pendenza, linea caratteristica, pendenza, scarpata, quota, offset a gradini, offset, linea di discontinuità, cordolo, fosso, banchina, piazzale inclinato, intersezione con il terreno, sistemazione, polilinea 3D
from: 801453b9
---

Una linea caratteristica è una linea con una quota in ogni vertice: un cordolo, una linea di flusso di un fosso, la sommità di una banchina, il bordo di un piazzale inclinato. Se ne impostano le quote per numero o per pendenza, la si copia di lato con un salto in alto o in basso, e si sceglie cosa fanno le superfici con essa.

## Disegnarne una

1. Scegliere **Superficie** › {{ui:Altro}} › {{ui:Linea caratteristica}}, oppure premere {{key:L}}.
2. Fare clic sui suoi vertici nella pianta. Un clic su un punto di rilievo prende la posizione e la quota del punto; altrove il vertice prende la quota del terreno esistente lì.
3. Premere {{key:Enter}} per finire una linea aperta, oppure fare clic di nuovo sul primo vertice per chiuderla.

La nuova linea è selezionata e inizia come linea di discontinuità del terreno esistente, appoggiata sul terreno.

## Curve

Una curva in una linea caratteristica è una **curva tangente**: un arco che lascia la linea prima di sé e la raggiunge dopo senza uno spigolo. Si colloca con il suo **PI**, l'angolo in cui si incontrano le sue due tangenti, come nello strumento Tracciato. Le sue estremità stanno alle loro quote, la sua pendenza scorre in modo uniforme lungo l'arco, e la sua lunghezza si misura lungo la curva.

**Durante il disegno**

1. Con lo strumento Linea caratteristica attivo, una barra in alto a sinistra della pianta mostra {{ui:Curva}}, {{ui:Raggio}} e {{ui:Raggio da un punto}}.
2. Premere {{key:C}} (oppure {{ui:Curva}}) per attivare le curve. Digitare il raggio nella barra e premere {{key:Enter}}.
3. Fare clic sui vertici. Ogni vertice cliccato mentre le curve sono attive è un PI: appena la linea prosegue oltre di esso, viene arrotondato con una curva di quel raggio, tangente alla linea su entrambi i lati. La pianta mostra la curva come sarà, e i PI uniti da una linea tratteggiata sottile.
4. Per prendere il raggio dal disegno, mettere il vertice dopo il PI, premere {{key:R}} (oppure {{ui:Raggio da un punto}}), e fare clic su un punto per cui la curva deve passare. Ci si può agganciare.
5. Premere di nuovo {{key:C}} per tornare alle tangenti rettilinee. Le curve già posate restano, e i vertici cliccati dopo sono semplici angoli. Si possono attivare e disattivare le curve quante volte si vuole in una stessa linea.

Se una curva non entra (la sua lunghezza di tangente è maggiore della linea accanto, o andrebbe a sbattere sulla curva successiva), la linea è mostrata tratteggiata nel colore di avviso e {{key:Enter}} dice quale vertice. Usare un raggio più piccolo o avanzare di più prima del vertice successivo.

**Dopo**, selezionare la linea. Le **Proprietà** hanno una tabella **Curve (per PI)** con una riga per ogni angolo e per ogni curva:

- Digitare un **raggio** per cambiare una curva. Il PI e le due tangenti restano dove sono; le estremità della curva scorrono lungo le tangenti, alle pendenze proprie delle tangenti.
- Digitare un raggio su un semplice angolo per arrotondarlo.
- Svuotare la casella per togliere la curva. L'angolo torna al PI.
- Il mirino sposta il PI in un punto cliccato. Il bersaglio prende il raggio da un punto per cui la curva deve passare.
- Sulla pianta, trascinare un PI (il piccolo triangolo) e la curva segue, sempre tangente.

La tabella riporta anche la deviazione di ciascuna curva, la lunghezza di tangente e la lunghezza d'arco. Nella tabella **Vertici** una curva è elencata per il suo **PI** (il vertice disegnato, dove si incontrano le due tangenti), con il suo PC e PT sulle righe accanto per le loro quote e pendenze. Digitare un **Raggio** su qualsiasi vertice interno per arrotondarlo con una curva tangente, il vertice essendo il PI, esattamente come nelle proprietà della curva del tracciato; cambiare il raggio di una curva esistente nella riga del suo PI; svuotare la casella per toglierla, tornando al vertice. Un raggio che non entra viene rifiutato con lo stesso messaggio della tabella qui sopra. Il primo e l'ultimo vertice non hanno casella del raggio. Un solo annullamento riporta indietro qualsiasi cosa di questo tipo.

:::note
Una curva **non** tangente (una curva a gomito) può ancora arrivare da un file, oppure da una linea disegnata prima della versione 0.12 (la tabella **Vertici** non ne crea più una: un raggio lì è sempre una curva tangente nel vertice). Le **Proprietà** dicono allora quanti giunti non sono tangenti e li cerchiano sulla pianta. {{ui:Rendi tangente}} mette una curva dello stesso raggio nel PI dove si incontrano le due linee. Dove un arco incontra un altro arco con un angolo non c'è una sola risposta, quindi quel caso resta a chi lavora.
:::

Le curve dei tracciati non sono ancora costruite: le curve di una linea caratteristica sono archi circolari.

La linea selezionata mostra il raggio di ciascun arco accanto alla sua pendenza. **Lunghezza** è lungo gli archi in pianta; **Lunghezza 3D** conta anche la salita e la discesa. Gli offset a gradini mantengono gli archi: un arco sul lato esterno di una curva cresce, uno sul lato interno si riduce, e un offset oltre il centro di un arco è rifiutato.

Le superfici, la vista 3D, DXF e DWG prendono ogni arco come brevi pezzi rettilinei che restano entro 0.01 dalla curva. LandXML li conserva come archi (vedi **Archi in altri file** più sotto).

## I comandi delle linee caratteristiche

Gli strumenti che lavorano su una linea caratteristica sono comandi che si eseguono prima e poi si punta una linea, come fanno gli altri programmi di progettazione civile. Sono nel gruppo **Linee caratteristiche** della scheda {{ui:Sito}} della barra civile (accanto a {{ui:Piazzale}}, {{ui:Linea caratteristica}} e {{ui:Gruppi di feature}}; il pulsante grande è {{ui:Aggiungi al terreno}}, gli altri sono sotto la freccia del gruppo), in **Superficie** › {{ui:Altro}} nella barra degli strumenti, nella scheda {{ui:Sito}} anche in Disegno classico, e digitati nella riga di comando:

| Comando | Digitato | Sceglie | Poi |
|---|---|---|---|
| {{ui:Rifila linea}} | FLTRIM | una linea | la linea contro cui rifilare, poi la parte da togliere |
| {{ui:Estendi linea}} | FLEXTEND | una linea | la linea a cui estenderla |
| {{ui:Spezza linea}} | FLBREAK | una linea | il punto in cui spezzarla |
| {{ui:Unisci linee}} | FLJOIN | una linea | la linea da unirle |
| {{ui:Inverti linea}} | FLREVERSE | una linea | niente: viene girata |
| {{ui:Aggiungi al terreno}} | FLTERRAIN, ADDTOTERRAIN | una o più linee | un piccolo pannello: un terreno a cui aggiungerle, oppure un nuovo terreno |
| {{ui:Aggiungi al gruppo di feature}} | FLGROUP, ADDTOGROUP | una o più linee | un piccolo pannello: un gruppo, oppure un nuovo gruppo |
| {{ui:Offset a gradini}} | FLOFFSET, STEPOFFSET | una o più linee | un piccolo pannello: distanza, salto o pendenza |
| {{ui:Scarpata fino alla superficie}} | FLSLOPE, SLOPETOSURFACE | una o più linee | un piccolo pannello: lato, pendenza, superficie; ogni linea sull'intera sua lunghezza quando ne sono scelte più d'una |
| {{ui:Elemento longitudinale}} | FLLONG, LONGITUDINAL | una linea | un piccolo pannello: un offset che cambia lungo la linea |
| {{ui:Linee di team}} | FLTEAM, TEAMLINES | una linea | un piccolo pannello: condividere, inviare, ottenere la versione del team, interrompere |

**Eseguire, poi scegliere.** Avviare il comando; la riga di stato dice dove fare clic. Se una linea caratteristica è già selezionata, viene usata e non si chiede altro. Per i comandi che prendono più linee, fare clic su ciascuna (viene cerchiata sulla pianta; farvi clic di nuovo per toglierla), poi premere {{key:Enter}}; {{key:Esc}} annulla. Ogni esecuzione è un passo per {{key:Mod+Z}}, indipendentemente da quante linee ha preso.

**Nelle Proprietà** una linea selezionata ha una riga compatta di pulsanti **Strumenti** che avviano gli stessi comandi con quella linea già scelta, e una riga che dice in quali terreni e gruppi di feature si trova.

## Rifilare, estendere, spezzare e unire

Eseguire {{ui:Rifila linea}}, {{ui:Estendi linea}}, {{ui:Spezza linea}}, {{ui:Unisci linee}} o {{ui:Inverti linea}} (oppure selezionare una linea e usare la riga **Strumenti**):

| Pulsante | Cosa fa |
|---|---|
| {{ui:Rifila linea}} | Fare clic sulla linea contro cui tagliare, poi sulla parte della linea selezionata da togliere. La linea finisce all'incrocio, alla propria quota lì. Una parte tolta dal mezzo lascia due linee. |
| {{ui:Estendi linea}} | Fare clic sulla linea da raggiungere. L'estremità più vicina della linea selezionata prosegue finché incontra quella linea: un'estremità dritta prosegue dritta, un arco prosegue sul proprio cerchio. La quota prosegue alla pendenza propria dell'estremità. |
| {{ui:Spezza linea}} | Fare clic dove tagliare la linea in due. Una linea chiusa viene aperta lì. |
| {{ui:Unisci linee}} | Fare clic sulla linea da aggiungere a questa. Le estremità più vicine vengono unite. Se non si incontrano, un segmento rettilineo colma il vuoto, e il messaggio dice quanto era largo il vuoto e quanto distavano le quote. |
| {{ui:Inverti linea}} | La linea va nell'altro verso: le progressive partono dall'altra estremità e le pendenze cambiano segno. |

Linee e archi si incontrano esattamente, non sui pezzi corti con cui è disegnato un arco. Ciascuno di questi è un passo per {{key:Mod+Z}}. Un pezzo tagliato via da una linea resta nei terreni in cui era la sua linea (vedi [Terreni da linee caratteristiche](topic:terrains)).

## Impostare quote e pendenze

Le **Proprietà** elencano i vertici con la loro distanza lungo la linea, la loro **Quota** e la **Pendenza al successivo** (in percento). Digitarne una delle due e premere {{key:Enter}}:

- Una quota sposta solo quel vertice.
- Una pendenza imposta la quota all'estremità lontana del suo segmento; i vertici dopo restano dove sono, quindi la pendenza del segmento successivo cambia.

Anche nelle **Proprietà**:

| Azione | Cosa fa |
|---|---|
| **Alza o abbassa tutti di** | Aggiunge l'altezza digitata a ogni vertice. |
| {{ui:Quote dal terreno}} | Rimette ogni vertice sul terreno esistente (i vertici fuori dalla superficie mantengono la loro quota, e sono elencati). |
| {{ui:Una sola pendenza, dal primo all'ultimo}} | Mantiene la prima e l'ultima quota e pone i vertici in mezzo su una pendenza uniforme. |

La linea selezionata mostra le quote ai vertici e le pendenze lungo i segmenti sulla pianta. Trascinare un vertice con {{ui:Seleziona}} per spostarlo; la sua quota resta.

## Offset a gradini

Eseguire {{ui:Offset a gradini}} e scegliere una o più linee. Nel suo pannello digitare una **Distanza** (positiva a destra della direzione della linea, negativa a sinistra), poi un'altezza (di quanto salire o scendere) oppure una pendenza in percento, e fare clic su {{ui:Crea la linea di offset}}. La copia è una nuova linea caratteristica: per esempio il dorso di un cordolo a 0.5 ft di lato e 0.5 ft più alto, oppure il bordo di un fosso a 6 ft in fuori al 2 %. Una distanza che ripiegherebbe la copia su sé stessa in una curva stretta viene rifiutata.

## Pendenza fino a una superficie

Eseguire {{ui:Scarpata fino alla superficie}} e scegliere una o più linee. Nel suo pannello scegliere il **Lato**, il tratto della linea e la pendenza (per esempio 3:1), e creare o la linea di intersezione con il terreno o il contorno chiuso della scarpata. Una scarpata corre perpendicolare alla linea, in salita dove la superficie è più alta e in discesa dove è più bassa, fino a incontrare la superficie.

In un angolo sul lato **esterno** di una curva, dove la linea si allontana dal lato scelto, la scarpata viene fatta scorrere attorno all'angolo: un ventaglio di linee di scarpata attorno al punto d'angolo, così la linea di intersezione è una curva arrotondata e non lascia punte vive né vuoti. Sul lato **interno** di una curva le due scarpate si tagliano nell'angolo e la linea di intersezione incontra sé stessa in modo netto. Una curva che ha già un raggio viene seguita lungo la sua curva come prima.

## Pendenze e quote sullo schermo

Premere {{key:E}}, oppure spuntare **Pendenze e quote sulle linee caratteristiche** sotto Visualizzazione, per vedere la pendenza di ogni linea caratteristica lungo ciascun segmento (con una piccola freccia che punta verso il basso) e la sua quota ai vertici. Compaiono solo sullo schermo: nulla viene aggiunto al disegno, e PDF, DXF e DWG restano come sono. I segmenti corti e i vertici affollati restano senza etichetta finché non si ingrandisce. La linea selezionata mostra sempre le proprie pendenze e quote.

## Nel profilo

Una linea caratteristica che attraversa un tracciato compare nella vista del profilo di quel tracciato, con il suo nome e la sua quota all'incrocio; si possono mostrare anche le linee che le corrono accanto. Vedi [Progettare un profilo verticale](topic:profile).

## Elementi di costruzione

Un **elemento di costruzione** è una linea usata solo per il progetto: una linea di controllo per il fondo di un fosso, il piede o la sommità di una scarpata, un limite del diritto di passaggio che la sistemazione deve rispettare, una linea che allarga una pavimentazione, oppure una forma su cui si ritaglia. Spuntare **Elemento di costruzione** nelle Proprietà della linea.

- È disegnato **tratteggiato nel suo colore** (viola) sul suo layer, C-GRAD-CONS.
- **Non sistema nulla**: non fa parte della superficie di progetto e non è mai una linea di discontinuità di un terreno, di un gruppo di feature o di un filtro del terreno (un filtro non lo sceglie, e aggiungerlo a un terreno non aggiunge nulla). I suoi volumi e le sue aree sono zero.
- **Funziona ancora** come forma di ritaglio, come forma di un modello di terreno, e come bersaglio di un corridoio o di un modello di sezione, ovunque si possa scegliere una linea caratteristica. Gli elenchi di scelta lo segnano "(elemento di costruzione)".
- Si può nasconderlo. Sotto **Mostra**, deselezionare {{ui:Elementi di costruzione}} per liberare la vista. Una linea nascosta controlla ancora ogni modello, bersaglio e ritaglio esattamente come prima; cambia solo lo schermo (e non si può cliccare mentre è nascosta, quindi riattivarla per selezionarla).
- Viene **lasciato fuori dalle tavole stampate, dal PDF, dal DXF, dal DWG e dal LandXML** per impostazione predefinita. Le finestre DXF/DWG e PDF hanno {{ui:Includi elementi di costruzione}}, disattivato finché non lo si spunta. LandXML non porta mai elementi di costruzione.
- Togliere la spunta alla casella e la linea torna una linea normale, con l'uso che aveva prima.
- Anche un **tracciato** può essere un elemento di costruzione: spuntare **Elemento di costruzione** nelle sue Proprietà. Viene disegnato solo come asse tratteggiato, e corridoi e obiettivi lo usano ancora.

Le versioni precedenti aprono il file e mostrano una linea di costruzione come semplice linea che viene disegnata.

Un corridoio del tipo **Corridoio - offset di elementi della sezione** (vedi [Corridoi come oggetti](topic:corridors#the-two-ways-to-build-a-corridor)) crea i suoi bordi di corsia, banchina e scarpata come linee caratteristiche in offset dal tracciato; un corridoio **per modelli** prende i suoi punti dai modelli e può usare una linea caratteristica come obiettivo.

## Cosa fanno le superfici

Scegliere **Uso**:

| Uso | Cosa succede |
|---|---|
| Linea di discontinuità del terreno esistente | Il terreno esistente passa per la linea alle sue quote, come una linea di discontinuità disegnata. |
| Sistemata nel progetto | Una linea **chiusa** diventa un piazzale inclinato: la superficie di progetto dentro di essa è sistemata fino al suo bordo. Attivare **Intersezione con il terreno** per far correre le scarpate di sterro e riporto (orizzontali su verticali di 1) dal suo bordo fino al terreno, come fa un piazzale; ogni scarpata parte dalla quota propria del bordo lì. |
| Solo disegnata | Resta sulla pianta ed esce in DXF, DWG e PDF (layer C-GRAD-FEAT, polilinee 3D), ma le superfici la ignorano. |

Volumi, sezioni e vista 3D includono le linee caratteristiche sistemate nel progetto, come i piazzali. Ogni modifica è un passo: {{key:Mod+Z}} lo annulla.

## Gruppi di feature

Una linea caratteristica può stare in un numero qualsiasi di [gruppi di feature](topic:feature-groups). Eseguire {{ui:Aggiungi al gruppo di feature}} e scegliere una o più linee per metterle in un gruppo, o per creare un nuovo gruppo con esse. Le Proprietà di una linea dicono in quali gruppi si trova. Lo stesso vale per i [terreni](topic:terrains): {{ui:Aggiungi al terreno}}.

## Elemento longitudinale

Eseguire {{ui:Elemento longitudinale}} e scegliere una linea. Nel suo pannello scegliere il **Lato**, il tratto della linea, l'offset a ciascuna estremità e come cambiano le quote (per pendenza, fino a quote, per pendenza da una quota, oppure per pendenza fino a una quota obiettivo). Il risultato è una nuova linea caratteristica la cui distanza dalla linea scelta e le cui quote cambiano lungo di essa.

## Passo di interpolazione ed etichette

Nelle Proprietà di una linea caratteristica:

- **Passo di interpolazione** aggiunge vertici nascosti lungo i segmenti rettilinei della linea, a quella distanza (vuoto = 10 ft, o 3 m in un progetto metrico; 0 = disattivato). Servono solo per triangolare dove la linea è una linea di discontinuità di un terreno o del terreno esistente, così una linea di 500 ft con due vertici accanto a una linea con un vertice ogni 5 ft non forma più triangoli lunghi e sottili che generano curve di livello sbagliate. I vertici nascosti non sono mai memorizzati come vertici della linea e non vengono mostrati, e le loro quote seguono la pendenza del segmento. Le curve sono già in pezzi brevi e restano così. Il valore viene salvato nel file; le versioni precedenti lo ignorano.
- **Etichetta** è testo libero, come *Vasca 1*. {{ui:Aggiungi con filtro…}} nel menu di un terreno sceglie linee per etichetta (vedi [Terreni da linee caratteristiche](topic:terrains)).

## Condividere linee con il team

In un disegno aperto dai propri file nel cloud di CadCraft Studio, con un piano per team, le Proprietà del progetto (senza nulla selezionato) hanno una sezione **Team** con {{ui:Linee di team…}}: le linee che il team ha condiviso, ciascuna con la sua revisione, senza dover prima selezionare una linea caratteristica. Per condividere una linea, eseguire {{ui:Linee di team}} (FLTEAM) e sceglierla; il suo pannello condivide, invia una nuova revisione, scarica quella del team, oppure interrompe la condivisione. Fuori da quell'impostazione il pannello dice cosa gli serve.

## Archi in altri file

| File | Cosa succede a una linea caratteristica con archi |
|---|---|
| Progetto di CivilCraft | Conservata esattamente. |
| LandXML | Scritta come elemento di pianta di linee e archi con le loro quote, e riletta con i suoi archi. Una linea caratteristica da un altro programma arriva come **Solo disegnata**: scegliere il suo **Uso** per metterla in una superficie. |
| DWG e DXF | Una polilinea 3D non può contenere un arco, quindi la linea viene scritta come brevi pezzi entro 0.01 da ciascun arco. CivilCraft annota anche nel disegno quali pezzi erano archi: quando si apre il disegno come linee, {{ui:Linee caratteristiche}} riporta le linee come linee caratteristiche con i loro archi. Gli altri programmi vedono una normale polilinea 3D. |
