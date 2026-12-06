---
title: Provenienza da altri software civili
summary: Come i flussi di lavoro di progettazione civile conosciuti corrispondono a CivilCraft, e le differenze che colgono di sorpresa gli utenti esperti nella prima ora.
keywords: passaggio, migrazione, conosciuto, differenze, flusso di lavoro, comandi, corrispondenza, cogo, corridoio, sistemazione, rete di tubazioni, stili, riga di comando
from: 90bbcab0
---

Se si è usato Civil 3D, si conoscono già le idee di CivilCraft: punti e gruppi di punti, superfici TIN con linee di discontinuità e contorni, tracciati per PI, profili per PVI, sezioni tipo unite in corridoi, sistemazione fino al terreno, reti di tubazioni a gravità, LandXML. Ciò che è diverso è quasi tutto ciò che li circonda: non c'è un file di disegno, non c'è una riga di comando (a meno di scegliere lo stile di menu {{ui:Disegno classico}}), non ci sono stili, né Prospector, né finestre delle impostazioni. CivilCraft è uno strumento piccolo e mirato in un browser, e in questa versione fa una frazione di ciò che fa un pacchetto civile completo. Questa pagina associa ciò che si conosce a ciò che c'è qui.

:::tip
Se si preferisce la barra multifunzione di Civil 3D, scegliere lo stile di menu {{ui:Barra civile}} in {{ui:Impostazioni}} › {{ui:CivilCraft}} › {{ui:Menu, tasti e mouse}}: le schede Home, Geometria, Superfici, Sito, Corridoi, Drenaggio e servizi, Modifica, Geolocalizzazione, Vista e Uscita (strumenti del terreno su Superfici, piazzole e linee caratteristiche su Sito, corridoi e strumenti per strade e ferrovie su Corridoi, tubazioni, vasche e tratte di servizi su Drenaggio e servizi), il pulsante centrale sposta la vista, e {{key:Shift}} con il pulsante centrale ruota la vista 3D. Se si digitano comandi, {{ui:Disegno classico}} aggiunge una riga di comando (ALIGNMENT, PAD, PROFILE, ZOOM …). Vedi [Menu, tasti e mouse](topic:menus-keys-and-mouse).
:::

## Mappa dei flussi di lavoro

| Cosa si vuole fare | Modo conosciuto | In CivilCraft |
|---|---|---|
| Importare punti di rilievo | Importare punti con un formato di file di punti | {{ui:Apri}}, poi controllare l'ordine delle colonne in **Importa punti** ([Importare punti di rilievo](topic:import-points)) |
| Ordinare i punti | Gruppi di punti, chiavi di descrizione | Gruppi automatici per la prima parola della descrizione; nessuna chiave di descrizione |
| Modificare un punto | Editor dei punti, maniglie | Fare clic e digitare in Proprietà, oppure trascinarlo ([Modificare un punto di rilievo](topic:edit-points)) |
| Costruire il terreno esistente | Creare una superficie, aggiungere gruppi di punti come dati | Automatico: la superficie si ricostruisce ogni volta che cambiano i suoi input |
| Aggiungere linee di discontinuità | Aggiungere linee di discontinuità da polilinee o linee caratteristiche | Impostare un gruppo di punti su {{ui:Linea di discontinuità}}, oppure fare clic sui punti con lo strumento {{ui:Linea di discontinuità}} ({{key:B}}) |
| Tagliare la superficie | Contorno esterno, contorno nascosto, lunghezza massima del triangolo | {{ui:Contorno}} ({{key:O}}, solo esterno) e **Lato esterno più lungo** |
| Mostrare le curve di livello | Stile della superficie | **Visualizzazione** nel pannello di sinistra: intervallo, principale ogni, etichette, fasce, frecce di pendenza |
| Impostare l'asse | Strumenti di creazione dell'allineamento, impostazioni di curve e clotoidi | {{ui:Tracciato}} ({{key:A}}): fare clic sui PI, {{key:Enter}}; raggi e lunghezze delle clotoidi nella tabella dei PI |
| Creare una vista del profilo | Procedura guidata della vista del profilo, fasce | {{ui:Profilo}} ({{key:R}}): una vista del profilo sotto la pianta, sempre adattata |
| Progettare la pendenza | Strumenti di tracciamento del profilo | {{ui:Inizia dal terreno}}, {{ui:Aggiungi PVI}} ({{key:I}}), trascinare i PVI, digitare **Curva L** |
| Costruire una strada | Sezione tipo, sottosezioni, corridoio, obiettivi, regioni | Spuntare **Sweep di una sezione tipo lungo il profilo di progetto** sotto il tracciato; una corsia, una banchina e una scarpata per lato, oppure ciascun lato costruito da elementi (cunetta, cordolo, marciapiede …) |
| Sistemare un piazzale | Linee caratteristiche, gruppi di sistemazione, criteri di sistemazione | {{ui:Piazzale}} ({{key:G}}): un piazzale piano con scarpate di sterro e riporto fino al terreno |
| Calcolare i movimenti di terra | Superfici di volume, cruscotto dei volumi | **Movimenti di terra** nel pannello destro, metodo a griglia, si aggiorna in tempo reale |
| Progettare fognature o acque meteoriche | Rete di tubazioni con elenco delle parti, regole | {{ui:Tubazioni}} ({{key:P}}): fare clic sui manufatti a valle; tre regole da impostare; quote di fondo automatiche |
| Scambiare con altri | Importazione ed esportazione LandXML | {{ui:Apri}} un file LandXML; {{ui:LandXML}} per esportare ([Scambiare LandXML](topic:landxml)) |
| Inviare linee al CAD | Esportazione in DWG | {{ui:DWG}} (formato da 2000 a 2018) oppure {{ui:DXF}} (R12) |
| Stampare | Layout, viewport, set di tavole | {{ui:PDF}}: una tavola orizzontale della pianta a una scala scelta; tavole di pianta e profilo e tavole delle sezioni in PDF |
| Condividere lavoro tra file | Collegamenti dati, riferimenti | Non disponibile: un progetto per file |
| Annullare | Annulla | {{key:Mod+Z}} e {{key:Mod+Y}}, 200 passi; le impostazioni di visualizzazione non sono passi di annullamento |

## Differenze che fanno inciampare

**Non c'è una riga di comando**, a meno di scegliere lo stile di menu {{ui:Disegno classico}}. Gli strumenti sono pulsanti della barra e singole lettere: {{key:A}} tracciato, {{key:G}} piazzale, {{key:P}} tubazioni, {{key:B}} linea di discontinuità, {{key:O}} contorno, {{key:R}} profilo, {{key:I}} aggiungi PVI, {{key:V}} seleziona, {{key:F}} adatta. Negli altri stili di menu, digitare un nome di comando non fa nulla. Vedi [Tasti e mouse](topic:keyboard).

**Invio termina; il doppio clic è rischioso.** Fare clic una volta sull'ultimo punto, poi premere {{key:Enter}}. In questa versione anche il doppio clic termina, ma elimina il punto su cui si è fatto doppio clic. Il clic destro non termina né ripete; sposta la vista solo se trascinato.

**Tutto è dinamico, sempre.** Cambiare un gruppo di punti, un raggio, un PVI o la pendenza di un piazzale, e la superficie, le curve di livello, il corridoio, le linee di intersezione e i volumi si aggiornano subito. Non c'è nulla da ricostruire e nulla diventa obsoleto.

**Niente è un oggetto di disegno.** La pianta è una vista del progetto, non un disegno da modificare con comandi CAD. Non si possono aggiungere linee o testi propri, cambiare il colore di un layer o esplodere qualcosa. Esportare in DXF e completare il disegno in un programma CAD.

**Niente stili.** Colori, spessori di linea, dimensioni delle etichette e nomi dei layer sono fissi (vedi [Layer della pianta](topic:plan-layers)). Carta e Modello nella barra dell'app passano tra schermo chiaro e scuro.

**Uno per tipo.** Una superficie del terreno esistente, un risultato sistemato, una rete di tubazioni per progetto. Molti tracciati e piazzali vanno bene.

**Le unità sono etichette.** Scegliere {{ui:Piedi USA}} o {{ui:Metri}} non converte nulla. Non c'è una scala di disegno. Un sistema di coordinate è facoltativo: impostarlo in {{ui:Coordinate}} e nulla si sposta, dice solo cosa significano i numeri (vedi [Impostare il sistema di coordinate del progetto](topic:coordinate-systems)). I piedi vengono trattati come piedi USA di rilievo quando si scrive LandXML.

**I gruppi di linee di discontinuità si uniscono in ordine di numero di punto.** Un gruppo impostato su {{ui:Linea di discontinuità}} diventa una linea unica che passa per tutti i suoi punti, in ordine di numero. Codici condivisi (due linee di flusso codificate entrambe "FL") fanno una linea a zig-zag; disegnarle a mano.

**Le progressive sono uguali, i metri differiscono.** I piedi usano progressive di 100 ft (12+34.56); i metri usano progressive di 1000 m (1+234.567).

**Eliminare su un Mac.** Il tasto Mac etichettato delete è Backspace per il browser. Usare Fn e delete, oppure il pulsante {{ui:Elimina}}, per eliminare una selezione.

**I file sono download.** {{ui:Salva}} scarica ogni volta un file `.civilcraft`; non esiste un "salva sul file aperto". Una copia di ripristino del lavoro non salvato viene conservata in questo browser ([Recuperare il lavoro non salvato](common:recover)). Aprire un file di punti sostituisce i punti senza chiedere. Vedi [File che si possono aprire, salvare ed esportare](topic:files).

**Le regole sono proprie.** Le regole della rete di tubazioni e la sezione tipo del corridoio partono con valori segnaposto che non sono una norma. Impostare le proprie prima di fidarsi di una verifica.

**I volumi sono basati su griglia.** Sterro e riporto vengono da una griglia fine tra le due superfici, dentro le linee di intersezione, senza rigonfiamento né ritiro. Sono vicini, ma non uguali, a un volume TIN-TIN.

## Cosa manca

Curve a spirale diverse dalla clotoide, sezioni tipo che cambiano lungo la strada, piazzali inclinati, capacità delle caditoie e vasche di laminazione, cataloghi di parti, tubazioni nel profilo, disposizioni di particelle e dimensionamento dei lotti, compensazione ai minimi quadrati e banche dati di rilievo, apertura di DWG, e altro. L'elenco completo, con cosa fare invece oggi, è in [Non ancora implementato](topic:not-built-yet).
