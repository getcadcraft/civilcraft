---
title: Leggere curve di livello, quote e pendenze
summary: Impostare l'intervallo delle curve di livello e quelle principali, mostrare fasce di quota, frecce di pendenza e triangoli, e leggere le quote del terreno sotto il puntatore.
keywords: curve di livello, intervallo delle curve, curve principali, etichette, fasce di quota, frecce di pendenza, triangoli, quota puntuale, analisi della superficie, analisi delle quote, analisi delle pendenze
from: 41170ae7
---

La superficie è mostrata con curve di livello non appena esiste. Tutto ciò che è in questo argomento si imposta sotto **Visualizzazione** nel pannello di sinistra. Le impostazioni di visualizzazione cambiano solo ciò che si vede (e ciò che si esporta); non sono passi di annullamento.

## Impostare l'intervallo delle curve

1. Sotto **Visualizzazione**, scegliere un valore in **Curve di livello ogni**.
   - In piedi: 0.25, 0.5, 1, 2, 5, 10 o 20 ft.
   - In metri: 0.1, 0.25, 0.5, 1, 2, 5 o 10 m.
2. Scegliere **Principale ogni**: la 2ª, 4ª, 5ª o 10ª curva.
   Le curve principali sono disegnate più spesse ed etichettate con la loro quota. Cadono su multipli interi della spaziatura principale (con curve da 1 ft e ogni 5ª principale: 245, 250, 255 …).
3. Disattivare {{ui:Etichette delle curve di livello}} se le etichette affollano una stampa piccola.

Un progetto nuovo parte da 1 unità con ogni 5ª curva principale. Le curve si piegano alle linee di discontinuità; se tagliano dritte una linea di flusso o una cresta, quella linea non è ancora una linea di discontinuità (vedi [Costruire e rifinire la superficie](topic:build-surface)).

:::note
Le curve sono disegnate solo quando ci sono al massimo 2,000 livelli tra il punto più basso e quello più alto. Su un sito con molto rilievo e un intervallo molto piccolo, la pianta non mostra alcuna curva: scegliere un intervallo più grande.
:::

## Lisciare le curve

Le curve sono tracciate come pezzi rettilinei, uno attraverso ciascun triangolo della superficie, quindi fanno un piccolo angolo a ogni spigolo del triangolo. **Lisciatura delle curve** sotto **Visualizzazione** arrotonda quegli angoli:

- **Nessuna (pezzi rettilinei)**: le linee tracciate così come sono. È ciò che mostra un disegno nuovo o più vecchio.
- **Leggera**: angoli arrotondati un po'. Una linea non si sposta mai più del 10% della distanza verso la curva successiva, e mai più lontano dal suo pezzo rettilineo di un sesto della lunghezza di quel pezzo.
- **Forte**: una curva fluida. Una linea non si sposta mai più del 25% della distanza verso la curva successiva, e mai più lontano dal suo pezzo rettilineo di un terzo della lunghezza di quel pezzo.

Con entrambe le scelte una curva lisciata incrocia ancora ogni spigolo del triangolo nello stesso punto di quella tracciata, resta dentro il triangolo che ogni pezzo attraversa, e quindi non può incrociare né toccare un'altra curva. Dove una curva incrocia una linea di discontinuità o il contorno, mantiene la sua piega netta. Le linee lisciate sono quelle disegnate ed esportate (DXF, DWG, PDF, GIS e 3D), con più vertici delle linee tracciate.

La lisciatura cambia solo le linee disegnate. Quote, volumi, profili e sezioni continuano a essere letti dalla superficie stessa. Una curva che passa esattamente per punti di rilievo (un punto a 250.00 sulla curva 250) mantiene una piccola piega in ciascuno di quei punti.

## Come è costruita la superficie dietro le curve

Le curve seguono la superficie, e la superficie segue il **Metodo di contornatura** sotto **Superficie** nel pannello di sinistra. Il predefinito, **Triangolazione con interpolazione lineare**, unisce i punti in triangoli e mantiene ogni punto e ogni linea di discontinuità esattamente. Gli altri metodi adattano prima una griglia regolare ai punti (kriging, curvatura minima, vicino naturale, distanza inversa e altri), il che dà curve più tonde tra i punti ma non passa esattamente per ogni punto; il rapporto della superficie sotto **Superficie** dice quanto il risultato si discosta nei propri punti.

**ABOS (approssimazione basata sulla lisciatura)** è uno dei metodi a griglia. Ha due impostazioni proprie: **Lisciatura** (0.5 per iniziare; più bassa è più liscia) e **Precisione** (1 per iniziare: la superficie viene portata entro l'1% dell'intervallo di quota del sito nei propri punti; digitare un numero più piccolo per un adattamento più stretto). Se non può raggiungere la precisione sulla griglia che ha, il rapporto della superficie lo dice: digitare una **Spaziatura della griglia** più piccola.

**Cokriging (la quota aiutata da una seconda lettura)** è anch'esso un metodo a griglia. È per un terreno con un secondo numero misurato su alcuni punti (una profondità, uno spessore, un livello) che segue la quota: quando si aggiungono punti dai blocchi di un disegno, si può conservare un attributo del blocco come **Seconda lettura** del punto (vedi [Aprire un disegno DWG o DXF](topic:open-dwg-dxf)). Un punto può avere una seconda lettura senza alcuna quota; tale punto aiuta solo la stima e non è mai un punto di terreno. Il metodo usa una sola struttura sferica per le quote, per la seconda lettura e per il modo in cui le due variano insieme, e dà la correlazione incrociata del rapporto della superficie e il numero di punti che hanno una seconda lettura. Richiede una seconda lettura su almeno 8 punti e almeno 8 di quelli con una quota; con meno, o nessuno, è kriging e il rapporto della superficie lo dice. Un punto riceve una seconda lettura da un attributo di blocco (vedi sopra), da una colonna del file che si importa ([Importare un elenco di punti](topic:import-points#give-points-a-second-reading)), oppure digitata nella sua casella **Seconda lettura** sotto **Proprietà** ([Modificare i punti](topic:edit-points#change-a-points-values)). I punti da un file di rilievo senza tale colonna, da una nuvola o generati da uno strumento di progettazione non ne hanno. Se la seconda lettura non segue la quota, il cokriging non è migliore del kriging e può essere leggermente peggiore: confrontare l'RMS nel rapporto della superficie.

## Costruire un'area con un proprio metodo

Un metodo per tutto il sito è il punto di partenza. Per costruire una parte del terreno in modo diverso (kriging in uno stagno, distanza inversa su un pendio), disegnare o scegliere un contorno chiuso, poi, con nulla selezionato, aprire **Proprietà** e **Unisci e ritaglia** e fare clic su {{ui:Aggiungi un'area di terreno}}. Scegliere la **Forma**, poi, sotto **Metodo del terreno all'interno**, il metodo per quell'area e la sua **Potenza** o **Lisciatura** e **Precisione** dove il metodo le prevede (vedi [Unisci e ritaglia](topic:merge-and-clip#build-the-ground-inside-a-shape-a-different-way)).

La superficie è costruita con il metodo di tutto il sito ovunque e di nuovo con il metodo dell'area; dentro il bordo dell'area le due si fondono su due passi di griglia, quindi non c'è alcun gradino della superficie al bordo. La spaziatura della griglia è quella dell'intera superficie. Il rapporto della superficie ha una riga per ogni area, con il metodo usato. Il primo elemento, {{ui:Uguale a tutta la superficie}}, costruisce l'area come il resto.

## Leggere una quota in qualsiasi punto

Spostare il puntatore sulla pianta. La barra di stato mostra:

- **E** e **N** sotto il puntatore
- **Terreno** e la quota del terreno esistente, interpolata sul triangolo sotto il puntatore
- **Sistemato** e la quota di progetto, dove un piazzale o un corridoio ha modificato il terreno
- "Fuori dalla superficie" al di fuori della superficie

Per leggere esattamente un punto di rilievo, scegliere {{ui:Seleziona}} e fare clic sul punto: il pannello destro mostra il suo numero, est, nord, quota, descrizione e gruppo.

## Mostrare le fasce di quota

1. Spuntare {{ui:Fasce di quota}}.
   La superficie è riempita di colore dal basso (verde-azzurro) all'alto (ocra-marrone). Una legenda sotto le caselle elenca l'intervallo di quota di ogni fascia.
2. Scegliere quante fasce in **Fasce**: 5, 8, 10 o 12. Le fasce dividono l'intervallo dal livello più basso al più alto in passi uguali.

Le fasce servono solo a guardare. Non vengono esportate in DXF né stampate in PDF.

## Mostrare le frecce di pendenza

Spuntare {{ui:Frecce di pendenza}}. Una freccia corta su ogni triangolo abbastanza grande da contenerne una punta verso il basso. I triangoli piatti non hanno freccia. Le frecce servono a controllare rapidamente la direzione di drenaggio; il valore della pendenza non è ancora riportato.

## Mostrare triangoli, punti e spigoli

- {{ui:Triangoli}} disegna gli spigoli del TIN. Attivarlo per controllare come la superficie collega i punti, specialmente lungo le linee di discontinuità e al perimetro.
- {{ui:Punti}} disegna ogni punto di rilievo; {{ui:Etichette dei punti}} aggiunge il suo numero, la quota e la descrizione (o meno: vedi **Etichette dei punti** in [Impostazioni di CivilCraft](topic:settings)).
- {{ui:Linee di discontinuità}} disegna le linee di discontinuità (e il contorno) in arancione.
- {{ui:Bordo della superficie}} disegna il contorno della superficie.

## Esistente o di progetto

Quando un piazzale o un corridoio si sistema senza problemi, **Superficie** sotto **Visualizzazione** offre {{ui:Di progetto (sistemato)}}. Le curve, le fasce e le frecce mostrano allora la superficie sistemata, così si vede il nuovo terreno e l'intersezione con il terreno intorno. Tornare a {{ui:Terreno esistente}} per vedere il rilievo.

## Cosa viene esportato

L'output DXF e PDF segue queste impostazioni: ciò che è disattivato non viene scritto, e le curve sono quelle della superficie mostrata. Le fasce di quota non vengono mai esportate.
