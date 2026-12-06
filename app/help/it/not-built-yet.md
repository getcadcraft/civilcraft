---
title: Non ancora implementato
summary: Ciò che questa versione di CivilCraft non fa ancora, e cosa fare invece oggi.
keywords: mancante, limiti, roadmap, non disponibile, clotoidi, allargamento, dwg, dxf, caditoie, laminazione, sezioni trasversali, in arrivo, limiti
from: cebb4395
---

CivilCraft è agli inizi. Questa pagina elenca ciò che la versione attuale non fa, perché non lo si cerchi. Nulla qui ha una data promessa.

## Punti

| Non ancora implementato | Invece, oggi |
|---|---|
| Aggiungere un secondo file di punti al primo | Unire prima i file in un editor di testo o in un foglio di calcolo |
| Esportare un file di testo dei punti | Esportare LandXML (i punti escono come CgPoints), usare {{ui:Esporta}} del GIS (punti con i campi P, N, E, Z e D), oppure {{ui:Copia}} i punti in un foglio di calcolo |
| Stili delle etichette dei punti, simboli per chiave di descrizione, curve (archi) dai codici di linea, un file di chiavi di descrizione da condividere tra progetti | Le etichette mostrano numero, quota e descrizione, o meno ([Impostazioni di CivilCraft](topic:settings)); le chiavi sono conservate nel file di progetto |
| Conversione di unità | Convertire il file prima di importarlo; **Unità** cambia solo l'etichetta |

## Superfici

| Non ancora implementato | Invece, oggi |
|---|---|
| Più di una superficie costruita da punti | Un progetto per superficie |
| Nascondere contorni interni | Usare **Lato esterno più lungo** o un contorno esterno |
| Selezionare o modificare una sola linea di discontinuità disegnata | {{key:Mod+Z}}, oppure {{ui:Rimuovi le linee di discontinuità disegnate}} e ridisegnare |
| Modificare una superficie letta da LandXML (linee di discontinuità, contorno) | {{ui:Ricostruisci la superficie dai punti}} |
| Modificare una superficie fatta da una griglia di quote | Importare di nuovo la griglia con altre scelte |
| Convertire una superficie letta da LandXML quando cambia il sistema di coordinate | Prima {{ui:Ricostruisci la superficie dai punti}} |
| Quote puntuali etichettate e valori di pendenza | Leggerli nella barra di stato, oppure colorare la superficie per pendenza con **Analisi delle pendenze** nell'area di lavoro Paesaggio ([Sistemazione per il paesaggio](topic:landscape-grading#grading-checks)) |

## Tracciati e profili

| Non ancora implementato | Invece, oggi |
|---|---|
| Clotoidi diverse dalla clotoide; una clotoide tra due curve (transizioni composte) | Sono disponibili clotoidi alle estremità di una curva; le altre sono indicate e saltate nell'importazione LandXML |
| Inserire un PI tra altri due | Ridisegnare il tracciato, oppure riscrivere le coordinate dei PI |
| Tracciati da oggetti, offset, allargamenti | Disegnare per PI |
| Digitare K per una curva verticale | Digitare L (K è mostrato) |
| Curve verticali circolari e non simmetriche | Solo curve paraboliche simmetriche |
| Più di un profilo di progetto per tracciato | Un tracciato per variante |
| Zoom della vista del profilo, fasce di profilo sotto il profilo | La vista del profilo si adatta all'intero tracciato; stamparla su [tavole di pianta e profilo](topic:plan-profile-sheets) |
| Sezioni in DWG o LandXML | Tavole delle sezioni in PDF; {{ui:CSV}} delle aree e dei volumi |
| Linee di campionamento inclinate, o di larghezze diverse lungo la strada | Una larghezza per ciascun lato, per tutto il tracciato |

## Corridoi

| Non ancora implementato | Invece, oggi |
|---|---|
| Spartitraffico, barriere e una sopraelevazione che ruota i modelli | Disegnarli come modelli ([Modelli di corridoio](topic:corridor-templates)); i modelli per progressiva non prendono ancora la sopraelevazione |
| Un cambiamento graduale tra i modelli di due regioni (transizioni, rastremazioni) | Cambiare il modello a una progressiva, oppure dare a un punto un obiettivo di larghezza verso una linea disegnata come rastremazione |
| Rotazione attorno a un bordo, sopraelevazione in LandXML | La sopraelevazione ruota attorno all'asse sulle curve circolari; allargare una corsia con un obiettivo di larghezza verso una linea caratteristica |
| Obiettivi per le scarpate laterali (intersezione con una linea o una superficie), superfici di corridoio proprie | Gli obiettivi spostano i bordi di carreggiata e delle banchine ([Corridoi](topic:corridor)); il corridoio è sistemato nella superficie di progetto |
| Raccordi d'angolo, corsie di svolta e isole sistemate in un incrocio; la fine di una strada laterale tagliata alla bordo della strada principale su un incrocio obliquo; un percorso unito a una strada in pianta, nella sua lunghezza e area | Le strade che si incontrano sono unite ad angolo retto, con il bordo della strada principale aperto e la strada laterale raccordata ad esso ([Dove le strade si incontrano](topic:corridor#where-roads-meet-roads-pads-and-paths)); un percorso si ferma al bordo della strada nella superficie di progetto e in 3D |
| Corridoi esportati come strade in LandXML; un secondo corridoio su un tracciato nell'esportazione IFC | Viene esportata la superficie di progetto |
| Modelli di terreno che cambiano la superficie di progetto | Danno aree e volumi di ogni strato e sono disegnati nelle sezioni e in 3D ([Modelli di terreno](topic:corridor-templates#terrain-templates), [Tagliare una sezione attraverso il modello](topic:model-cut)) |
| Percorsi di sweep con velocità, scorrimento dei pneumatici, tempo di sterzata, rimorchi o ingombro della carrozzeria; una libreria di veicoli di progetto standard; un percorso di sweep disegnato trascinando il veicolo | Percorsi di sweep a bassa velocità lungo una linea caratteristica o un tracciato, con le proprie dimensioni dei veicoli ([Percorsi di sweep dei veicoli](topic:swept-paths)) |

## Sistemazione e volumi

| Non ancora implementato | Invece, oggi |
|---|---|
| Gradoni, linee caratteristiche aperte sistemate nel progetto, sistemazione verso una linea caratteristica di un'altra parte | Chiudere la linea caratteristica ([Linee caratteristiche](topic:feature-lines)), oppure usarla come linea di discontinuità del terreno esistente |
| Inserire o rimuovere un vertice di linea caratteristica | Disegnare di nuovo la linea, oppure farne un offset a gradini |
| Archi nelle linee di discontinuità disegnate (attraverso i punti di rilievo), clotoidi nelle linee caratteristiche | Disegnare una linea caratteristica con archi e usarla come linea di discontinuità del terreno esistente |
| Sistemazione fino a una distanza, una quota o un'altra superficie | Solo intersezione con il terreno esistente |
| Aggiungere o rimuovere un angolo di piazzale | Eliminare il piazzale e ridisegnarlo |
| Volumi TIN-TIN (prismatici), scelta della dimensione della cella della griglia | Metodo a griglia, dimensione della cella scelta per l'utente |
| Rigonfiamento e ritiro, scotico, spessori di pavimentazione | Applicare i fattori ai numeri riportati da sé |
| Costi di trasporto gratuito e di trasporto oltre distanza, trasporto tra tracciati diversi, cave di prestito e discariche collocate sulla pianta | Il diagramma delle masse con i punti di compensazione, i volumi spostati e le distanze medie di trasporto |

## Reti di tubazioni

| Non ancora implementato | Invece, oggi |
|---|---|
| Più di una rete per progetto | Progetti separati per acque meteoriche e nere |
| Condotte d'acqua: qualità e età dell'acqua, controlli basati su regole, altri tipi di valvole (controllo di portata, strozzamento, di mantenimento), pompe date per potenza, domanda che dipende dalla pressione, un'opzione Darcy–Weisbach, un catalogo di tubi con spessori di parete e classi di pressione. Il resto delle reti in pressione è in laboratorio: [Condotte d'acqua](topic:water-mains) | Verificare quelle nel software di distribuzione idrica; le portate di progetto delle acque nere sono in [Portate di progetto delle acque nere](topic:sanitary-design) |
| Portate in fognatura nel tempo (idrogrammi, instradamento dinamico, invasi, pompe, sfioratori) | [Portate di progetto delle acque nere](topic:sanitary-design) fornisce la portata di punta costante che usa una tabella di progetto |
| Capacità delle caditoie, diffusione in cunetta, instradamento nelle vasche di laminazione, idrogrammi, perdite di energia diverse da un coefficiente per confluenza | Verificarle in altro software; portate, dimensioni e linee piezometriche sono in [Drenaggio delle acque meteoriche](topic:storm-drainage) |
| Bacini scolanti nel disegno PDF, DWG, DXF o LandXML; bacini ricavati dalla superficie (spartiacque) | Disegnare i bacini a mano; sono salvati nel file di progetto |
| Cataloghi di tubi, tubi non circolari, manufatti che non sono scatole o cilindri verticali (coni, gradini, rinfianchi), una categoria di drenaggio nella libreria | Tipi di manufatto da parametri ([Rete di tubazioni](topic:pipe-network)); tubi con un diametro |
| Tubazioni nella vista del profilo, tubazioni curve | Leggere le quote di fondo e la copertura nel pannello destro |

## Particelle

| Non ancora implementato | Invece, oggi |
|---|---|
| Disporre lotti per area o fronte, particelle dalle linee che le circondano, diritto di passaggio | Disegnare ogni particella dai suoi angoli, oppure inserirne le misure |
| Tabelle delle curve e tabelle delle linee sulla pianta; etichette spostate a mano | Ogni tratto è etichettato lungo se stesso |
| Particelle nel LandXML | Le particelle sono salvate nel file di progetto e vanno in PDF, DWG e DXF |

## Poligonali

| Non ancora implementato | Invece, oggi |
|---|---|
| Compensazione ai minimi quadrati, regola del transito, pesatura degli angoli rispetto alle distanze | La regola di Bowditch |
| Angoli di deviazione, angoli zenitali e distanze inclinate, quote per livellazione trigonometrica | Ridurre correttamente alle distanze orizzontali e agli angoli, oppure alle direzioni |
| Stazioni laterali, file di dati grezzi dai registratori di campagna | Importare i punti come file di punti |

## Picchettamento

| Non ancora implementato | Invece, oggi |
|---|---|
| Picchetti di offset (punti di riferimento arretrati rispetto al picchetto), picchetti di scarpata nel punto di intersezione | Picchettare agli offset che servono, anche oltre la banchina |
| Mandare i picchetti direttamente nel formato proprio di un registratore di campagna | Il CSV si apre nel software d'ufficio della maggior parte dei registratori |
| Picchettare tubazioni, piazzali e particelle | Usare punti di rilievo vicino a un tracciato, oppure i corsi della particella |

## File e output

| Non ancora implementato | Invece, oggi |
|---|---|
| Testi, tratteggi e quote da DWG o DXF; spazio carta; disegni collegati (riferimenti esterni); DXF binario | Si apre il disegno lineare dallo spazio modello ([Aprire un DWG o DXF come disegno lineare](topic:open-dwg-dxf)); aprire i disegni collegati da soli |
| Spostare più punti insieme trascinandoli | Tagliarli e incollarli, oppure modificarli uno alla volta |
| Tavole in verticale, cartigli propri, viewport da disporre, tavole di pianta e profilo in DWG | Una tavola di pianta orizzontale per PDF, oppure tavole di pianta e profilo lungo un tracciato (PDF) |
| Stampa delle fasce di quota e dei profili | Le fasce sono solo a schermo; fare una cattura dello schermo se servono |
| Cambiare nomi di layer, colori o stili di etichette | Cambiarli in un programma CAD dopo l'esportazione in DXF |
| Salvataggio nel cloud e cronologia delle versioni | Salvare i file `.civilcraft` e tenerli al sicuro con un backup; per lavorare insieme su un progetto, usare una sessione live in CadCraft Studio ([Progettare insieme un sito, in diretta](topic:work-live)) |
| CadCraft Studio per iPad e iPhone, e da Google Play | Usare CivilCraft nel browser sul dispositivo; su Android, CadCraft Studio si installa dal suo APK su getcadcraft.com/download |
| Aprire più file di punti o di progetto insieme | Un file per volta (i file GIS che appartengono insieme, come le parti di uno shapefile, si aprono insieme) |

## Area di lavoro Paesaggio

| Non ancora implementato | Invece, oggi |
|---|---|
| Teste e ugelli dei produttori | Teste generiche, oppure proprie teste da un file; i dati dei produttori arrivano man mano che danno il permesso |
| Lunghezze laterali massime per le linee a goccia, portate nel tempo, pompe, reti di tubazioni ad anello | Tenere i percorsi a goccia entro la lunghezza pubblicata dal produttore; la verifica richiede una rete ramificata |
| Il contorno esatto di un oggetto a forma libera concavo; il volume sotto terra misurato esattamente | Si sistema l'inviluppo convesso e il volume sotto terra è una stima (lo dicono le Proprietà) |
| Piante nel proprio Prendi dalla libreria di BimCraft e ModelCraft | Esportare l'IFC del paesaggio e aprirlo in BimCraft accanto all'edificio |
| Modelli di piante dettagliati (foglie, rami, stagioni) nella vista 3D; oggetti a forma libera e irrigazione nella vista 3D | Le piante si vedono in 3D come forme semplici dimensionate dall'elenco delle piante ([Vedere il sito in 3D](topic:site-3d)); lo scatter di ModelCraft crea le immagini di piantumazione |
| Muri di area dura che trattengono un livello sistemato dietro di essi sulla superficie | Dare a una piattaforma o a un piazzale lati verticali: sono muri di sostegno sulla superficie ([Sistemazione](topic:grading)) |
| Trasformazioni SVG nei propri simboli; texture e colori dei propri modelli di pianta GLB; geometria GLB compressa | Appiattire le trasformazioni nel programma di disegno prima; i modelli sono disegnati nel colore della pianta; esportare il GLB senza compressione ([Grafiche delle piante](topic:plant-graphics)) |
| Il proprio elenco di piante conservato nel proprio account della Libreria (modificato nell'app) | Modificare l'elenco proprio del progetto nella tabella delle piante e salvarlo come file di piante |
| Gli strumenti del paesaggio per gli assistenti senza la finestra (il server file e la riga di comando) | Funzionano con la finestra di CivilCraft aperta ([Lasciare che un assistente IA lavori con il sito](topic:assistants)) |

## Linee elettriche

| Non ancora implementato | Invece, oggi |
|---|---|
| Lo standard di un paese integrato (ipotesi di carico, distanze, coefficienti) | Impostare i valori del proprio standard in {{ui:Ipotesi di carico e limiti…}} e salvarli, con la propria libreria, come pacchetto da riusare e condividere ([Pacchetti](topic:sag-and-tension#packs-rules-and-a-library-for-a-country)) |
| La distanza laterale da un conduttore alla chioma di un albero o a un muro accanto alla linea | La distanza verticale libera sopra le piante e i muri che la linea attraversa ([Verifiche delle linee elettriche](topic:power-line-checks#clearances)) |
| Scorrimento del conduttore e allungamento di un conduttore nuovo | Tenerne conto con le temperature nella tabella di tesatura |
| Portata termica dei cavi interrati (portata di corrente dal modo di posa) | Inserire la portata di corrente del fornitore nella voce del cavo |
| Studi di corto circuito, protezione e messa a terra | Usare un programma elettrico dedicato; CivilCraft fornisce le lunghezze e i cavi della rete |
| Tralicci a traliccio progettati asta per asta, e tiranti di ancoraggio nel terreno | I sostegni sono verificati per il loro carico nominale; i tiranti per il loro carico nominale |
| Un file di studio `.DON` verificato nel programma che lo legge | Verificare il file lì; mandarci un campione per provarlo su uno reale |
| Linee elettriche nella vista 3D e in IFC | La pianta, il profilo di linea, le tavole e i livelli GIS |
| Gli strumenti per linee elettriche per gli assistenti senza la finestra | Funzionano con la finestra di CivilCraft aperta ([Lasciare che un assistente IA lavori con il sito](topic:assistants)) |

## Volumi edificati

| Non ancora implementato | Invece, oggi |
|---|---|
| Una libreria di codici urbanistici o le regole di una città qualsiasi | Digitare i limiti dal proprio regolamento ([Limiti urbanistici](topic:zoning-limits)) |
| Luce del cielo sulle pareti (luce diurna della facciata), vento | [Ore di sole](topic:sun-hours) conta solo il sole diretto |
| Ombra da alberi, piante o qualsiasi cosa non disegnata come massa | Disegnare gli edifici vicini come masse |
| Forme di tetto sulle masse | Masse con copertura piana |
| Aperture, tetti e tipi di muro quando una massa è sviluppata in BimCraft | BimCraft costruisce muri esterni semplici a ogni piano e un solaio; aggiungere il resto lì |

## GIS e sistemi di coordinate

| Non ancora implementato | Invece, oggi |
|---|---|
| File Geodatabase; stili KML, icone, sovrapposizioni a terra e collegamenti di rete | Convertire prima in GeoPackage, shapefile o GeoJSON; i segnaposto KML sono letti senza i loro stili |
| Modificare elementi GIS o i loro attributi | Modificarli in un programma GIS e importare di nuovo. Il pannello Analizza crea nuovi layer (buffer, sovrapposizione, unione, selezione) e aggiunge campi di area e lunghezza, ma non modifica un elemento sul posto |
| Analisi di rete e raster, buffer con estremità piatte o squadrate e buffer su un solo lato, aggiungere o eliminare righe e cambiare il tipo di un campo nella tabella degli attributi, colori di classe manuali, una legenda degli stili nelle stampe | Usare Seleziona per scegliere gli elementi e creare un layer da essi; le estremità piatte non sono offerte. Colorare per attributo e la tabella degli attributi sono costruiti: vedi [Stile di un layer per attributo](topic:gis-symbology) e [Lavorare con la tabella degli attributi di un layer](topic:gis-table) |
| Stili delle etichette (dimensione, posizionamento) ed etichette che si evitano a vicenda | Le etichette hanno una sola dimensione e possono sovrapporsi dove gli elementi sono fitti |
| Datum verticali e modelli di geoide | Le quote sono usate come le dà il file; verificare da sé il datum verticale |
| Spostamenti di griglia diversi da NAD83 da NAD27 suggeriti per area (OSTN15, NTv2 per altri datum funzionano quando si aggiunge il file), più griglie insieme, griglie verticali | Aggiungere il file della griglia per il proprio datum; una griglia per progetto |
| Layer di mappa nelle esportazioni DXF o 3D | I layer di mappa vanno nel disegno PDF, e accanto al DWG come immagine |
| Server di mappe che richiedono accesso, chiave o token | Usare servizi pubblici, oppure un file immagine georeferenziato |
| Scrivere file LAS o LAZ da una superficie, dal modello del terreno o dagli strumenti di griglia di quote e LiDAR | Esportare le superfici come griglia di quote GeoTIFF. L'add-on [Nuvole di punti](topic:point-clouds) scrive una nuvola ripulita come LAS 1.4 o LAZ |
| Intensità, colore e ritorni LiDAR; griglie di quote con più bande; file di griglia o LiDAR oltre 200 MB | Il LiDAR è filtrato solo per classe, le griglie usano la prima banda; tagliare prima i file grandi in riquadri |

## Input

| Non ancora implementato | Invece, oggi |
|---|---|
| Selezione a riquadro al tocco (richiede {{key:Shift}}) | Tenere premuto ogni punto di rilievo per aggiungerlo |
| Coordinate o distanze digitate mentre si disegna | Disegnare grossolanamente, poi digitare le coordinate esatte dei PI nella tabella dei PI del tracciato |
| Digitare coordinate per gli angoli dei piazzali e i manufatti | Trascinare le loro maniglie; ingrandire per precisione e controllare E e N nella barra di stato |
| Agganciarsi agli oggetti (diversi dai punti di rilievo per le linee di discontinuità) | Ingrandire e controllare la barra di stato |

## Vista 3D

| Non ancora implementato | Invece, oggi |
|---|---|
| Disegnare o modificare nella vista 3D | Disegnare e modificare nella pianta; la vista 3D segue ogni modifica |
| Selezionare linee caratteristiche di corridoio o elementi GIS cliccando in 3D | Cliccarli nella pianta |
| Esportare la vista esagerata o in piedi | Le esportazioni sono in scala reale in metri; vedi [Esportare il sito in 3D](topic:export-3d) |
| Etichette nelle esportazioni GLB o OBJ, dimensioni e stili delle etichette in 3D | Le etichette si vedono solo nella vista 3D, di una dimensione; vedi [Vedere il sito in 3D](topic:site-3d) |
| Texture da foto, registrazione di un percorso come video, ombre da oltre il sito, ore di sole mostrate nella vista 3D | Layer di mappa stesi sulle superfici; percorso e posizione del sole in un momento; [ore di sole](topic:sun-hours) per un giorno o una stagione sulla pianta |
