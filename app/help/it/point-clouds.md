---
title: Nuvole di punti da drone o scanner
summary: Con l'add-on Nuvole di punti, aprire un file LAS, LAZ, E57 o PLY (o un altro formato di scansione) di milioni di punti, guardarlo per intero, ripulirlo, separarlo in terreno, vegetazione ed edifici, costruire da esso il terreno, le curve e i volumi, e inviare il terreno a BimCraft come terreno modificabile.
keywords: nuvola di punti, las, laz, e57, ply, pcd, ptx, xyz, pts, invia terreno a bimcraft, terreno, drone, fotogrammetria, recap, lidar, scansione, terreno, classificare, rumore, cumulo, volume, sterro e riporto, curve, linea caratteristica, eye-dome, ortomosaico, ortofoto, sovrapporre, layer di mappa, esporta las, esporta laz, comprimere
from: ea014091
---

La maggior parte delle persone non ha mai bisogno di questo, quindi è un add-on. Attivare {{ui:Nuvole di punti}} in Impostazioni › Add-on; compare una scheda {{ui:Nuvole di punti}} nel pannello di destra. Il file viene letto nel browser e tagliato in riquadri conservati nello spazio di archiviazione del browser stesso (o in una cartella scelta). **Nulla viene caricato.**

:::warning
Tutto ciò che questa scheda riporta è un numero dai propri dati, non un certificato. È stata provata su un sito inventato, non ancora su un vero rilievo con drone: leggere i primi risultati con cautela e riferire cosa si trova. Il professionista iscritto all'albo decide quanto valgono il terreno, le curve e i volumi.
:::

## Aprire una nuvola

Sotto {{ui:Apri una nuvola}} scegliere un file di nuvola di punti o di scansione: LAS, LAZ, E57, PLY, OBJ, USDZ, GLB, PCD, PTX, XYZ o PTS. Un file E57 viene letto pagina per pagina e tutti i suoi punti sono conservati, nessuno sfoltito; un file PLY (ASCII o binario) è letto allo stesso modo degli altri. Un formato a mesh (OBJ, USDZ, GLB) è letto come mesh, con punti posati sulla sua superficie, e la scheda dice quanto sono distanti. La scheda dice quanti punti contiene, il suo sistema di coordinate e le unità, e quanto spazio serve per una costruzione; premere {{ui:Costruisci la nuvola}}. Una costruzione può essere interrotta e continua con {{ui:Riprendi}} (scegliere di nuovo lo stesso file). Il file non viene mai modificato. Un file da 100 milioni di punti si costruisce in minuti su una workstation e occupa circa lo spazio del file stesso.

Sotto {{ui:Nuvole su questo computer}} si apre o si rimuove una nuvola. {{ui:Conserva le nuvole in una cartella…}} (Chrome, Edge e l'app Studio) conserva i riquadri in una cartella scelta, per esempio una cartella di nuvole CadCraft in Documenti, così una nuvola da 10 GB non deve stare nello spazio del browser; le nuvole costruite prima restano dove sono state costruite. Dopo un riavvio il browser chiede di nuovo il permesso: premere {{ui:Usa di nuovo la cartella …}}.

## Guardarla

{{ui:Guardala in 3D}} disegna la nuvola da riquadri grossolani e la affina avvicinandosi, mai più di {{ui:Punti disegnati al massimo}} alla volta (2.5 milioni; 500 mila su un telefono). Colorare per il colore del file, altezza, classe, intensità o residuo. {{ui:Illuminazione eye-dome}} ombreggia i bordi per profondità così la forma si legge senza normali (disattivata su un telefono); {{ui:I punti si rimpiccioliscono con la distanza}} rende più piccoli i punti lontani e più grandi quelli vicini; {{ui:Dimensione del punto}} imposta la dimensione. La pianta mostra la nuvola come raster sotto il disegno e **si affina quando si ingrandisce** una sua parte.

## Ripulirla

Sotto {{ui:Pulisci}} disegnare un lazo, un riquadro o un poligono sulla pianta (oppure in 3D dalla vista dall'alto: in 3D il contorno è preso direttamente in basso, quindi è esatto solo dall'alto). La scheda mostra quanti punti sono dentro **prima** di applicare: {{ui:Elimina questi punti}}, {{ui:Cambia la loro classe}}, {{ui:Ripristina i punti eliminati}} oppure {{ui:Ritaglia su questo contorno}}. {{ui:Annulla}} e {{ui:Ripeti}} percorrono il registro delle modifiche; il file stesso non viene mai modificato. {{ui:Filtro del rumore…}} segna i punti isolati come punti bassi (classe 7) o rumore alto (classe 18).

## Separarla

{{ui:Trova il terreno}} lavora riquadro per riquadro e segna terreno (classe 2) e punti bassi; la tolleranza è di 0.15 m, oppure 0.08 m con l'interruttore di grado rilievo. Segnala le giunzioni tra riquadri che non concordano. {{ui:Classifica vegetazione ed edifici}} segna poi la vegetazione bassa, media e alta e gli edifici in base all'altezza sopra il terreno e a quanto sono piatti i dintorni. Non c'è apprendimento automatico, quindi un capanno con tetto piatto sotto gli alberi può essere sbagliato: controllare.

## Terreno, curve, linee di discontinuità

{{ui:Costruisci il terreno}} crea il terreno esistente dai punti di terreno e lo aggiunge al progetto nello stesso modo di un'importazione LAS (un passo di annullamento). Poi confronta i punti con esso: la media, l'RMS, il 95° percentile, la quota entro la tolleranza e i dieci punti che differiscono di più, ciascuno con {{ui:Vai lì}}. Colorare per {{ui:Residuo}} mostra dove terreno e nuvola non concordano. Il terreno esce uguale da un file E57 o PLY e da un file LAS degli stessi punti.

## Inviare il terreno a BimCraft

Dopo {{ui:Costruisci il terreno}}, compare il pulsante {{ui:Invia il terreno a BimCraft}}. Premerlo: il terreno del progetto va a BimCraft attraverso il collegamento del sito (avvia il collegamento e apre BimCraft se non esiste ancora, e invia il terreno più recente se esiste). BimCraft lo conserva come proprio terreno, che si può poi modificare lì: piazzali, pavimentazioni e regioni di terreno aggiunte in BimCraft si conservano quando arriva un terreno più recente. Gli altri oggetti del sito che si possono tenere allineati sono descritti in [Un sito in CivilCraft e BimCraft](topic:site-link). La parte del terreno propria di BimCraft è in [Terreno](app:bimcraft/terrain).

Una **linea di discontinuità** (un cordolo, un fosso o la sommità di una sponda) si sceglie sulla nuvola: {{ui:Scegli una linea di discontinuità sulla nuvola}} nella vista 3D prende ad ogni clic il punto disegnato più vicino, e {{ui:Scegli una linea di discontinuità nella pianta}} prende ad ogni clic il punto della nuvola più vicino (il terreno prima); doppio clic oppure {{key:Enter}} termina la linea. La prossima {{ui:Costruisci il terreno}} la usa. {{ui:Mostra le curve}} disegna le curve sopra la nuvola in una piccola immagine e imposta l'intervallo del progetto.

## Volumi

{{ui:Volume di cumulo…}} calcola il volume della superficie sopra una base dentro un contorno che si disegna. Disegnare il contorno su terreno piano intorno al cumulo e scegliere la base: il punto più basso del contorno, un piano, una base curva liscia, una superficie che passa per il contorno, oppure una quota che si digita. Su terreno in pendenza o curvo usare il piano o la base curva; il punto più basso legge troppo alto. I punti del contorno che stanno più in alto degli altri (un albero sulla linea) sono esclusi dalla base. {{ui:Da volo a volo}} dà sterro e riporto tra due nuvole. Entrambi possono essere salvati come CSV.

## Ortomosaico

Sotto {{ui:Ortomosaico (immagine dall'alto)}} scegliere l'ortomosaico del drone insieme al suo file di mondo e al suo `.prj` quando li ha: un GeoTIFF, oppure un PNG o JPEG. Diventa un **layer di mappa** del progetto, quindi la pianta lo mostra sotto il disegno, e la vista 3D (colore {{ui:Mappa}}) lo stende sul terreno costruito, quindi prima {{ui:Costruisci il terreno}}. La scheda dice quanta parte della nuvola copre l'immagine, e avvisa quando non ne copre nessuna: la causa più comune è un sistema di coordinate diverso, quindi fornire il file `.prj` insieme. Quando non c'è un `.prj`, il programma chiede dove sono le coordinate. L'immagine è conservata dentro il file di progetto; un GeoTIFF oltre 200 MB è rifiutato, e un mosaico molto grande viene ridotto a 16 megapixel, quindi per un grande rilievo tagliare prima il mosaico sul sito.

## Esportare

{{ui:Esporta}} scrive la nuvola ripulita e classificata come nuovo file (tutti i punti, le classi pulite, oppure solo il terreno). Sotto {{ui:Tipo di file}} scegliere:

- **LAS 1.4 (non compresso)**: formato di punto 6, oppure 7 con colore.
- **LAZ (compresso)**: gli stessi punti compressi senza perdita, quindi ogni punto torna esattamente. È scritto come formato di punto 0, oppure 2 con colore, in un file LAS 1.4. Sul sito inventato di 300 m il LAZ era circa un quinto delle dimensioni del file LAS 1.4. I formati LAZ 0 e 2 contengono solo le classi da 0 a 31: un punto con una classe più alta viene rifiutato con un messaggio, quindi esportare quella nuvola come LAS 1.4.

Il LAZ è scritto dal compressore proprio di CadCraft, costruito dalla specifica LAZ pubblicata. Abbiamo verificato che il nostro lettore e due lettori LAZ indipendenti (laz-perf, che l'app usa per aprire i file LAZ, e laspy con lazrs) rileggono ogni punto esattamente, e che i file LAZ fatti con laspy escono identici byte per byte quando riscriviamo i loro punti. Altri programmi non sono ancora stati provati, quindi se uno non apre un file, dirci quale.

Dove il browser può scrivere un file man mano, si sceglie prima il file e una nuvola molto grande viene scritta a riquadri invece di essere raccolta in memoria; altrimenti il file è raccolto e scaricato, il che va bene fino a poche centinaia di megabyte.

## Cosa non fa

Apre un file alla volta (più file di uno stesso volo non vengono uniti), non riproietta una nuvola (si presume il sistema del progetto e i metri), non legge i file RCP o RCS di Autodesk, non fa una superficie da fotografie, e non trova da sé pali, cordoli o tubazioni.
