---
title: Novità della 0.9 (precedente)
summary: Modelli di corridoio e di terreno, aggancio e pulsanti di scelta mentre si disegna, analisi GIS con una tabella degli attributi, studi di ombra, resa solare, comfort e vento per un sito, una vista di Render 3D, e gli add-on Nuvole di punti e WaterWorks.
keywords: novità 0.9, versione precedente, novità, note di rilascio, modelli di corridoio, modelli di terreno, editor dei modelli, sezione tipo, più corridoi, aggancio, agganci, scegli, sposta, copia, ruota, tangente, render, render 3d, analisi gis, buffer, sovrapposizione, unione spaziale, tabella degli attributi, stile per attributo, studio dell'ombra, resa solare, utci, comfort esterno, studio del vento, openfoam, nuvole di punti, las, laz, waterworks, portata antincendio, idrante, età dell'acqua, cloro, domande, suggerimenti, layout, novità, note di rilascio, registro delle modifiche, modifiche, 0.8, 0.8.1, versione, nuove funzioni, pioggia, pluviale, ristagno, tracimazione, movimenti di terra, compensazione, sterro e riporto, trasporto, percorso migliore, minimo costo, tracciato, vasca di laminazione, scarico, svuotamento, franco, avanzamento, rilievo, drone, cumulo, indirizzo al sito, particella, suolo, alluvione, stabilità dei pendii, bishop, cedimento, incrocio, segnaletica, segnali, distanza di visibilità, compensazione, minimi quadrati, poligonale, cava a cielo aperto, modello a blocchi, collegamento radio, fresnel, deviatoio, scambio, lingue, problemi, live, dwg
from: e3cdb109
---

Questo è ciò che è cambiato in CivilCraft 0.9, rispetto alla 0.8.1. CivilCraft 0.9 fa parte di CadCraft Studio 0.9 e delle sue otto app. Le parti principali sono i modelli di corridoio e di terreno, gli agganci mentre si disegna, l'analisi GIS, gli studi del sole di un sito, la resa solare, il comfort e il vento, e due add-on: Nuvole di punti e WaterWorks.

## Novità

### Modelli di corridoio e di terreno

- **Modelli di corridoio.** Aprire {{ui:Superficie}} › {{ui:Altro}} › {{ui:Modelli di corridoio…}} (oppure digitare {{cmd:TEMPLATES}}). Un modello è una piccola sezione trasversale con componenti, offset, pendenze, materiali e codici di punto. Conservarli nel progetto, in {{ui:La mia libreria}} oppure come file `.cctemplates.json`. L'editor dei modelli mostra un disegno in scala reale ed elenca i problemi mentre si digita.
- **Costruire da modelli per progressiva.** Selezionare un tracciato e attivare {{ui:Costruisci da modelli per progressiva}} nelle sue Proprietà. Ogni lato di ogni regione ha il proprio elenco di pavimentazione e la propria condizione finale. {{ui:Aggiungi un corridoio}} sotto {{ui:Corridoi su questo allineamento}} mette più corridoi su un tracciato.
- **Modelli di terreno.** {{ui:Superficie}} › {{ui:Altro}} › {{ui:Modelli di terreno…}} (oppure digitare {{cmd:TERRAINTEMPLATES}}) stende materiali a strati come il terreno superficiale o la pavimentazione e la base su un terreno, con area e volume per strato. Vedi [Modelli di corridoio e modelli di terreno](topic:corridor-templates).

### Disegno

- **Agganci.** Gli strumenti Tracciato, Piazzale, Particella, Volume, Linea caratteristica, Misura, Contorno e Bacino si agganciano a punti di rilievo, PI, angoli, vertici e manufatti, con un'etichetta accanto al segno. Tenere premuto {{key:Alt}} per un punto libero.
- **Pulsanti Scegli, tangente e sposta, copia, ruota.** Gli angoli di piazzale, particella e linea caratteristica hanno caselle Est e Nord digitabili e un pulsante Scegli a mirino. Le Proprietà hanno anche {{ui:Tangente da due punti}} per i tracciati e {{ui:Sposta, copia e ruota}} per tracciati, piazzali, particelle e linee caratteristiche. Vedi [Disegnare con agganci, angoli scelti e sposta, copia, ruota](topic:draft-with-snaps).
- **Vista Render in 3D.** Il pulsante {{ui:Render}} sulla barra 3D disegna il terreno con colori naturali, cielo, foschia e ombre morbide. Non cambia il modello. Il menu {{ui:Sole}} ha ora i pulsanti {{ui:Applica}} e {{ui:Chiudi}}. Vedi [Vedere il sito in 3D](topic:site-3d).
- **Pannelli che si aprono una sezione alla volta.** Il pannello di sinistra e il pannello Proprietà aprono una sezione e chiudono le altre, e i riquadri della barra Paesaggio che contengono più strumenti sono pulsanti divisi.

### Analisi GIS

- **Analizza.** {{ui:Superficie}} › {{ui:Altro}} › {{ui:Analizza}} offre buffer, sovrapposizione, unione spaziale, selezione per attributo o forma, e misura. Ogni strumento crea un nuovo layer in un passo di annullamento.
- **Tabella degli attributi.** Il menu a tre puntini di un layer ha {{ui:Tabella degli attributi…}} e {{ui:Stile per attributo…}}. Vedi [Analizzare i layer GIS](topic:gis-analysis) e [Lavorare con la tabella degli attributi di un layer](topic:gis-table).

### Il sito: sole, resa solare, comfort e vento

- **Sezione Ambiente.** Selezionare un volume: la sezione {{ui:Ambiente}} si trova sotto {{ui:Ore di sole}} nelle sue Proprietà. Ha uno studio dell'ombra (mappa, tabella, animazione, CSV), la resa solare da un file meteo di anno tipo (.epw) e il comfort esterno (UTCI).
- **Vento, solo per verifica.** {{ui:Esegui lo studio del vento}} colora il terreno da seduto a scomodo per ogni direzione del vento nel file meteo. Non è validato e il pannello lo dice.
- **Add-on Vento pedonale (OpenFOAM).** Disattivato finché non lo si attiva in {{ui:Impostazioni}} › {{ui:Add-on}}. OpenFOAM è un software che si installa da sé. Vedi [Ombra, resa solare e comfort esterno](topic:environment).

### Nuvole di punti (add-on)

- Attivare {{ui:Nuvole di punti}} in {{ui:Impostazioni}} › {{ui:Add-on}}; una scheda Nuvole di punti compare nel pannello di destra. Aprire un file LAS o LAZ, ripulirlo, separarlo in terreno, vegetazione ed edifici, costruire il terreno, le curve e i volumi, ed esportare LAS o LAZ. Vedi [Nuvole di punti da drone o scanner](topic:point-clouds).

### WaterWorks (add-on)

- Attivare {{ui:WaterWorks}} in {{ui:Impostazioni}} › {{ui:Add-on}}; compare una scheda WaterWorks. Ha le domande dei clienti, la portata antincendio a ogni idrante, quale interruzione della condotta conta di più, e l'età dell'acqua e il cloro, ciascuno salvato come CSV. Vedi [WaterWorks: domande, portata antincendio, interruzioni ed età dell'acqua](topic:waterworks).

### Lavorare insieme

- In una sessione Live vedete i cursori e i nomi degli altri sulla pianta. Piante di libreria: l'area di lavoro Paesaggio di CivilCraft parte dalla sua raccolta predefinita della Libreria, {{ui:Paesaggio di CivilCraft}}.

## In ogni app

- I suggerimenti si mostrano come descrizioni a comparsa di Bootstrap, e il suggerimento d'avvio può essere chiuso.
- La striscia delle schede di un pannello che non entra scorre invece di essere tagliata.
- I titoli delle schede del browser riportano `<documento> - CivilCraft | CadCraft`.
- {{ui:Impostazioni}} ha una sezione Layout dove le disposizioni sono un menu a discesa di scelte a due righe.
- Le unità di peso e temperatura sono in {{ui:Impostazioni}} › {{ui:Globali}} › {{ui:Unità}}.
- L'elenco delle lingue mostra le lingue per cui la versione ha dei file. Le lingue diverse dall'inglese sono bozze automatiche.

## Corretto

- Gli add-on di ricerca dell'indirizzo e di verifica EnergyPlus non si potevano attivare; ora sì.
- La guida ora dice che l'add-on Nuvole di punti scrive una nuvola ripulita come LAS 1.4 o LAZ.
- Un clic sulla maniglia dell'oggetto selezionato non avvia più un trascinamento della maniglia che interrompeva una scelta in attesa.

## Limiti dichiarati

- I modelli di corridoio di esempio sono segnaposto che non provengono da alcuna norma; un ingegnere deve verificarli. I modelli di terreno non aggiungono alcuna superficie e non sono disegnati in 3D né nella vista delle sezioni. Il secondo corridoio su un tracciato non è nell'esportazione IFC. Non c'è alcuna rastremazione tra due modelli per progressiva.
- Le nuvole di punti sono state provate su file inventati, non su un vero rilievo con drone. Vengono lette solo LAS e LAZ.
- L'analisi GIS è stata provata su layer inventati.
- Ombra, sole e comfort sono stime di pianificazione; il vento è uno screening non validato. Niente di tutto ciò è un valore di progetto.
- WaterWorks è un ausilio di calcolo verificato su reti inventate. Un ingegnere idraulico decide quanto valgono i numeri.
- Le lingue oltre l'inglese sono bozze automatiche.
- I programmi di installazione per Windows non sono firmati con codice, e l'immagine disco per macOS non è notarizzata.

## Precedenti: 0.8 e 0.8.1

Questo è ciò che è cambiato in CivilCraft 0.8 (2026-11-01) e 0.8.1 (2026-11-02), rispetto alla 0.7. Le parti nuove più grandi sono strumenti che verificano la sistemazione e il sito (pioggia, movimenti di terra, percorsi, vasche, avanzamento) e sei finestre di calcolo per terreno, strade, rilievo, miniere, collegamenti e ferrovia.

### Novità

**Verificare la sistemazione**

- **Fai piovere.** {{ui:Fai piovere…}} (sotto {{ui:Superficie}}) fa cadere un temporale sul terreno sistemato. Si guarda l'acqua scorrere via dai piazzali, ristagnare negli angoli bassi e tracimare dalle vasche troppo piccole. La simulazione è animata e dà i volumi, la portata di picco in uscita e un CSV di ogni vasca. La cella predefinita è grossolana, così una prima occhiata è rapida; una cella più fine è più lenta. Le vasche che tracimano compaiono anche nel pannello Problemi.
- **Bilanciatore dei movimenti di terra.** {{ui:Bilanciatore dei movimenti di terra…}} alza o abbassa un piazzale finché lo sterro è uguale al riporto, e mostra la tabella dei trasporti tra essi.
- **Percorso migliore.** {{ui:Percorso migliore…}}: scegliere un inizio e una fine, e CivilCraft trova il percorso più economico attraverso il terreno che resta entro i propri limiti di pendenza e di curva, poi ne fa un tracciato.
- **Vasche di laminazione.** {{ui:Vasche di laminazione…}} calcola stadio e volume dal proprio terreno, accetta dispositivi di scarico (orifizio, stramazzo, a V, sfioratore), instrada un temporale attraverso la vasca e verifica la portata di picco trattenuta, il tempo di svuotamento e il franco.
- **Avanzamento dai rilievi.** {{ui:Avanzamento dai rilievi…}} confronta superfici da drone o scansione di date diverse con il terreno com'era e con il progetto: percentuale completata in volume, aree scavate in eccesso e riempite in eccesso, cumuli, e quando finisce il lavoro a questo ritmo (segnato come stima).

**Conoscere il sito**

- **Dall'indirizzo al sito.** {{ui:Dall'indirizzo al sito…}} allinea dati aperti di particelle, edifici, zonizzazione, suolo, alluvione e terreno su un unico sito. Si può conservare il sito nel file di progetto: l'indirizzo digitato, ciascuna fonte con il giorno in cui è stata scaricata e la sua licenza, e ciò che è tornato. Riaprire o condividere il progetto e il sito è ancora lì, senza richiedere nulla di nuovo. Lo si può anche salvare come file di sito o inviare a BimCraft. Vedi [Dall'indirizzo al sito](topic:address-to-site).

**Terreno, strade, rilievo, miniere, collegamenti e ferrovia**

- **Suoli e pendii.** {{ui:Suoli e pendii…}} disegna il profilo del suolo tra i sondaggi che si digitano. Il metodo di Bishop cerca poi il cerchio critico sul proprio terreno, con una falda, un sovraccarico e un coefficiente sismico; il cedimento di una fondazione ottiene consolidazione, cedimento immediato e tempo.
- **Incroci e segnaletica.** {{ui:Incroci e segnaletica…}} unisce rami con raccordi d'angolo (un raggio per ramo, oppure raccordi a tre centri), la distanza di visibilità per la velocità di progetto, una verifica dei triangoli di visibilità, attraversamenti pedonali, linee d'arresto, segnaletica e segnali con un abaco dei segnali. Sono disegnati sulla pianta e salvati come .dxf con layer con nome.
- **Compensazione del rilievo.** {{ui:Compensazione del rilievo…}} esegue una compensazione ai minimi quadrati di una poligonale o di una rete: coordinate compensate, ellissi d'errore, il test del chi quadrato e un segnale sulla misura che non si adatta. Sono incluse reti libere, la chiusura di una poligonale con la regola di compasso e i file di campagna RW5, GSI, JobXML o CSV, e i punti compensati si salvano come CSV.
- **Cave a cielo aperto.** {{ui:Cave a cielo aperto…}} trasforma campioni di sondaggio in un modello a blocchi e nella cava finale entro il proprio angolo di scarpata, con il rapporto di sterile, una tabella per gradone e una curva di tenore e tonnellaggio. Ci sono anche cave annidate secondo il fattore di ricavo e un programma di produzione con un flusso di cassa scontato.
- **Collegamenti radio.** {{ui:Collegamenti radio…}} verifica la linea di vista sul proprio terreno con il rigonfiamento della terra, la prima zona di Fresnel, il bilancio del collegamento, il margine di attenuazione e l'interruzione per cammini multipli, e dà l'altezza del palo che libererebbe il percorso. Fa anche i bilanci di perdita della fibra, le quantità del tracciato e il vento su un traliccio.
- **Deviatoi ferroviari.** {{ui:Deviatoi ferroviari…}} crea un deviatoio dal suo numero di cuore, gli scambi tra binari paralleli e una sagoma libera tracciata inclinata dal sopralzo e allargata su una curva. Un deviatoio può trovarsi a una progressiva di un tracciato.

Vedi [Suoli, incroci, compensazione del rilievo, cave, collegamenti radio e deviatoi](topic:soils-roads-survey-mines-links).

### In ogni app

- **Lingue.** 54 lingue, dieci delle quali nuove. Le lingue diverse dall'inglese sono bozze automatiche finché un madrelingua non le legge. Gli argomenti della guida sono ancora per lo più in inglese.
- **Righe della barra degli strumenti.** {{ui:Impostazioni}} › {{ui:Generali}} › {{ui:Righe della barra degli strumenti}}: A capo (come prima), 2 righe oppure 1 riga. La barra multifunzione di CivilCraft mostra lo strumento più usato in grande, i successivi in piccolo, e il resto dietro la freccia del nome del gruppo.
- **Dispositivi di input.** Trackpad, penna, mouse 3D, controller e MIDI possono guidare le app.
- **Problemi.** Un pannello Problemi che avvisa in ogni app, con verifiche che leggono i pacchetti di regolamenti.
- **Live.** Una vista di chi è dove in una sessione Live.
- **Add-on.** Un elenco di add-on, con add-on di illuminazione.
- **Collega la tua IA.** Qualsiasi assistente che si collega può guidare gli strumenti di CivilCraft. Viene fornito con una nota che il collegamento con un clic dentro CadCraft Studio e il connettore ospitato non sono ancora pronti. Vedi [Lasciare che un assistente IA lavori con il sito](topic:assistants).

### Corretto nella 0.8.1

- **Sezione delle classi DWG.** Veniva letta come tipo sbagliato (GitHub cadcraft#5). Corretto in CivilCraft insieme a CadCraft, BimCraft, ModelCraft e TakeoffCraft.
- **Cambio di lingua durante l'esecuzione.** CadCraft Studio e le edizioni confezionate possono cambiare lingua a runtime. Prima erano solo in inglese. Non ancora provato su ogni piattaforma: segnalare se la lingua non cambia.

### Non ancora in questa versione

- **Sono ausili di calcolo.** Ogni risultato delle nuove finestre richiede la verifica di un ingegnere. Le resistenze dei suoli partono da valori tipici per il gruppo di suolo, e la finestra lo dice.
- **Fai piovere.** Una simulazione sul sito di esempio può richiedere oltre due minuti nel browser con una cella fine. È stata verificata con casi a mano e con un bacino a V, non ancora su un sito reale sistemato.
- **Dall'indirizzo al sito.** Legge file di dati aperti che si portano, ed è stato provato solo sui nostri file. Gli alberi non sono una fonte. Il reperimento delle fonti al posto dell'utente attende la formulazione sulla privacy.
- **Avanzamento dai rilievi.** Provato solo su rilievi inventati. Non sono costruiti l'avanzamento su tavole e annotazioni (MarkupCraft) e la scansione rispetto al modello (BimCraft).
- **Suoli e pendii.** Solo superfici circolari: nessuna ricerca a cuneo o a blocco e nessuna fessura di trazione.
- **Incroci.** Un raggio per ramo, nessun percorso di sweep dei camion, e non entrano ancora nel corridoio.
- **File di campagna.** I lettori sono stati scritti dalle descrizioni pubbliche dei formati e provati su file fatti da noi. Si cercano file reali degli strumenti.
- **Collegamenti e ferrovia.** Collegamenti radio: solo perdita in spazio libero e cammini multipli (nessuna attenuazione per pioggia né diagrammi d'antenna), e nessuno standard ferroviario: ogni limite ferroviario è un segnaposto, con numeri di bozza che nessun ingegnere ferroviario ha verificato.
- **Windows e macOS.** La 0.8 non è firmata con codice. Windows può avvisare, e macOS chiede il clic destro e poi Apri.

Tutto il resto è in [Non ancora implementato](topic:not-built-yet). Per la versione precedente, vedi [Novità della 0.7](topic:whats-new-0-7).
