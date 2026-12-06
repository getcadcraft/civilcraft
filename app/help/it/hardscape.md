---
title: Pavimentazioni, muri e gradini
summary: Pavimentazioni con pendenze verso uno scarico o una pendenza trasversale, un disegno e la sua stratigrafia; percorsi che seguono il terreno; muri di sostegno e di recinzione con fondazioni a gradini; cordoli; rampe e gradini verificati rispetto ai loro limiti; esportazione IFC.
keywords: pavimentazione pavimentata, pavimenti, patio, terrazzo, pendenze, scarico, pendenza trasversale, spina di pesce, corsi sfalsati, percorso, vialetto, muro di sostegno, muro di giardino, fondazione, cordolo, bordatura, cordolo, rampa, accessibilità, gradini, scale, alzate, pedate, pianerottolo
from: cd9e2386
---

L'area dura viene rielaborata dal terreno ogni volta, quindi segue il terreno e si rigenera quando il terreno o la sua linea si muove. Si trascinano i suoi angoli sulla pianta come qualsiasi linea. Si apre da {{ui:Area dura}} nel gruppo Paesaggio.

## Pavimentazione

Fare clic sugli angoli e premere {{key:Enter}}. Nelle Proprietà:

- **Livello**: vuoto = la media del terreno sotto di essa.
- **Pendenze**: livello, una **pendenza trasversale** (una % verso una direzione) oppure **verso uno scarico**: CivilCraft chiede di fare clic dove va lo scarico, poi ogni angolo sale dallo scarico alla pendenza indicata. Frecce sulla pianta mostrano le pendenze.
- **Disegno** (a griglia, a corsi sfalsati, a spina di pesce, a corsi con terzo sfalsato, a cestino, a pietra squadrata a corsi con lunghezze casuali, a lastre irregolari, a masselli o ciottoli, a masselli esagonali) con la dimensione dell'elemento, il giunto e l'angolo. Quelli irregolari sono sempre uguali ogni volta che si disegnano. Nel cestino la lunghezza dell'elemento definisce il blocco quadrato; nei masselli esagonali è la larghezza tra gli angoli; lastre e masselli disegnano circa un'unità di larghezza; **Bordatura** di larghezza. Su un foglio, i giunti più stretti di un millimetro vengono omessi.
- La pavimentazione fa parte della superficie di progetto. I suoi strati (elementi, allettamento, base) entrano nell'IFC e nelle quantità.

## Percorsi

Fare clic lungo il percorso e premere {{key:Enter}}. Segue il terreno, con la sua **Pendenza trasversale** verso il lato destro. Un percorso più ripido del **Massimo consentito** è segnato con `!` sulla pianta dove si trova, e le Proprietà dicono quanto diventa ripido.

Dove un percorso incontra una strada costruita da un corridoio, si ferma al bordo esterno della strada, alla quota del marciapiede o della banchina lì, nella superficie di progetto e nella vista 3D. Un percorso che attraversa una strada è sistemato e mostrato come due pezzi, e una fine disegnata fino al doppio della larghezza del percorso prima della strada viene prolungata fino al suo bordo. La pianta mostra ancora il percorso come l'avete disegnato, e la sua lunghezza e area contano l'intera linea. Vedi [Sistemare una strada con un corridoio](topic:corridor).

## Muri

Fare clic lungo il muro e premere {{key:Enter}}. Un muro è **di sostegno** oppure **di recinzione**. Senza **Sommità**, si eleva della sua **Altezza** sopra il terreno per tutta la lunghezza; digitare una sommità per tenerlo a livello. La sua **fondazione** sta a una profondità fissa sotto il terreno e scende a gradini interi, così resta a livello tra un gradino e l'altro. Le Proprietà danno la sua lunghezza, le altezze, l'area della faccia e i gradini di fondazione; la pianta etichetta la sommità e il fondo del muro (TW / BW) a ciascuna estremità.

:::warning
Un muro di sostegno più alto di 1.2 m (4 ft) viene segnalato: lo progetta un ingegnere.
:::

## Cordoli

Fare clic lungo il cordolo e premere {{key:Enter}}; impostare la sua larghezza e l'altezza sopra il piano.

## Rampe

Fare clic dal basso verso l'alto e premere {{key:Enter}}. Le quote vengono dal terreno a ciascuna estremità, a meno che non le si digiti. Una rampa riceve un pianerottolo ogni dislivello di 750 mm (2.5 ft) ed è verificata rispetto a **Massimo consentito** (1:12 per iniziare) e a una larghezza minima; le Proprietà dicono quanto dovrebbe essere lunga.

## Gradini

Fare clic sul bordo frontale del primo gradino, poi dove i gradini raggiungono la sommità, e premere {{key:Enter}}. Il numero di alzate viene dall'altezza e dalla **Alzata massima**; la pedata dalla regola di comfort 2R + G ≈ 630 mm, mai sotto la **Pedata minima**; un pianerottolo ogni **Alzate per rampa al massimo**. Le Proprietà dicono se stanno tra i due punti o quanto più lunghi devono essere.

:::note
I limiti per rampe e gradini sono valori predefiniti etichettati. Impostare quelli richiesti dal regolamento edilizio.
:::

## Fuori da CivilCraft

- Altro › {{ui:Esporta IFC del paesaggio}}: pavimentazioni e percorsi come `IfcPavement`, muri come `IfcWall` (i muri di sostegno come RETAININGWALL) con i loro strati, cordoli come `IfcKerb`, rampe come `IfcRamp`, gradini come `IfcStair` con le loro alzate e pedate.
- Il **Invia a TakeoffCraft** dell'abaco delle piante porta le aree delle pavimentazioni e i volumi degli strati, le aree delle facce dei muri e le loro lunghezze, le lunghezze dei cordoli e i numeri dei gradini.
- La tavola dei dettagli disegna la sezione di ogni muro, lo stratigrafia di ogni pavimentazione e ogni rampa di gradini. Vedi [Tavole del paesaggio](topic:landscape-sheets).
