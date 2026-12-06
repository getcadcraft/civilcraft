---
title: Impostazioni di CivilCraft
summary: Scegliere l'ordine delle colonne per le righe di punti copiate e incollate e per indovinare le colonne di un file, come sono numerati i punti incollati, cosa mostrano le etichette dei punti, l'indicatore d'angolo, l'esagerazione verticale in 3D, come si mostrano latitudine e longitudine, e se i layer di mappa arrivano da internet.
keywords: impostazioni, preferenze, pnezd, penzd, ordine delle colonne, righe di punti, rinumerare, numeri di punto, numero iniziale, etichette dei punti, etichette, descrizione, quota, cubo di vista, icona degli assi, indicatore d'angolo, bussola, esagerazione verticale, 3d, latitudine, longitudine, gradi sessagesimali, gradi decimali, layer di mappa, internet, privacy, cerca impostazioni, trova un'impostazione
from: d8c6532a
---

Aprire {{ui:Impostazioni}} con l'ingranaggio nella barra dell'app oppure con {{key:Mod+,}}. La prima scheda, {{ui:CivilCraft}}, contiene le impostazioni proprie di quest'app; {{ui:Generali}} contiene quelle che tutte le app di CadCraft condividono (tema, barra degli strumenti, pannelli). Le impostazioni di CivilCraft esistono solo nell'app: si cambiano qui, e questo browser le ricorda. {{ui:Ripristina le impostazioni di CivilCraft}} riporta ogni impostazione al suo valore iniziale.

## Righe di punti

**P, N, E, Z, D** (il punto di partenza) oppure **P, E, N, Z, D**: punto, nord, est, quota, descrizione, oppure est prima del nord. È usato in tre punti:

- **Copia**: le righe che CivilCraft mette negli appunti di sistema per un foglio di calcolo.
- **Incolla**: righe incollate da un foglio di calcolo o da un file di testo che non hanno una riga di intestazione.
- **Importa**: l'ipotesi della finestra **Importa punti** quando un file non ha una riga di intestazione (un file con quattro colonne è letto come PENZ, tre come ENZ). Vedi [Formati dei file di punti](topic:point-file-formats).

Una riga di intestazione che nomina le sue colonne prevale sempre, e così una scelta nell'elenco **Colonne** della finestra di importazione.

## Numeri per i punti incollati

- **Mantieni i numeri liberi** (il punto di partenza): un punto incollato mantiene il suo numero quando nessun punto lo ha; solo i punti in conflitto ricevono nuovi numeri.
- **Sempre nuovi numeri**: ogni punto incollato riceve un nuovo numero, anche se il suo è libero.

**I nuovi numeri partono da**: lasciarlo vuoto per contare a partire da uno in più del numero più alto in uso. Digitare un numero, per esempio 5000, per dare ai nuovi punti numeri a partire da 5000; i numeri già in uso vengono saltati. In entrambi i casi due punti non condividono mai un numero. Vedi [Selezionare, copiare e incollare punti di rilievo](topic:copy-paste-points#point-numbers-never-clash).

## Etichette dei punti

Cosa mostra un'etichetta di punto quando {{ui:Etichette dei punti}} è attivo sotto **Visualizzazione**: **Numero**, **Numero e quota**, oppure **Numero, quota e descrizione** (il punto di partenza). Le esportazioni DXF, DWG e PDF mostrano le stesse etichette dello schermo.

## Indicatore d'angolo

Cosa sta nell'angolo della pianta e della vista 3D: **Cubo di vista** (il punto di partenza), **Icona degli assi** oppure **Nessuno**.

- **Cubo di vista** (in alto a destra). Sulla pianta mostra la parte superiore, con l'anello della bussola: N è il nord di griglia (in alto nella pianta). Fare clic su qualsiasi altro lato, spigolo o vertice del cubo, oppure trascinarlo, e la [vista 3D](topic:site-3d) si apre guardando da lì. {{ui:Home}} sul cubo della pianta adatta la pianta.
- Nella vista 3D il cubo gira con la vista: fare clic su un lato, uno spigolo o un vertice per guardare da lì, trascinare il cubo per ruotare, trascinare l'anello della bussola per girare attorno alla verticale, fare clic su una lettera per guardare da quel lato, e usare {{ui:Home}} per la vista isometrica dell'intero sito. Guardando dritto un lato, le piccole frecce passano al lato successivo e le frecce curve fanno girare la vista di un quarto di giro.
- **Icona degli assi** (in basso a sinistra): un piccolo indicatore X (est) e Y (nord) sulla pianta, X, Y e Z (in alto) in 3D.

## Esagerazione verticale in 3D

Quanto la vista 3D allunga le quote: **1×**, **2×** (il punto di partenza), **3×**, **5×** o **10×**. L'elenco nella barra della vista 3D è la stessa impostazione, quindi cambiare l'uno cambia entrambi. Volumi, profili ed esportazioni 3D restano in scala reale.

## Latitudine e longitudine

Come la barra di stato mostra la latitudine e la longitudine del puntatore quando il progetto ha un sistema di coordinate: **gradi, primi e secondi** (il punto di partenza, per esempio `30°18′00.00″ N`) oppure **gradi decimali** (`30.300000° N`). Vedi [Impostare il sistema di coordinate del progetto](topic:coordinate-systems#latitude-and-longitude-in-the-status-bar).

## Layer di mappa da internet

**Disattivato** (il punto di partenza) oppure **Attivato**. Quando è attivo, CivilCraft chiede ai server di mappe che si aggiungono immagini dell'area sullo schermo. Il disegno resta su questo computer; il server vede l'area e il proprio indirizzo internet. Quando è disattivato, nessun server di mappe viene interrogato per nulla, anche quando un progetto aperto ne nomina uno; un'immagine georeferenziata da un file funziona in entrambi i casi. Vedi [Mostrare i layer di mappa sotto la pianta](topic:map-layers).

## Assistenti

**Consenti agli assistenti IA e agli script di usare CivilCraft** (disattivato all'inizio) permette a un assistente sul computer di raggiungere il sito aperto attraverso CadCraft Studio: **Lettura** descrive il sito e fornisce punti, quote di superficie, progressive, profili, volumi e particelle; **Modifica** permette di selezionare e aggiungere punti di rilievo; **Salva** ed **Esporta** permettono di salvare il progetto e scrivere LandXML o DWG. **Cartelle utilizzabili** (in Studio) sono dove può salvare ed esportare. **Attività** elenca le sue chiamate. Vedi [Lasciare che un assistente IA lavori con il sito](topic:assistants).

## Cercare nelle impostazioni

Scrivere nella casella **Cerca impostazioni** in cima a {{ui:Impostazioni}} (oppure premere {{key:Ctrl+F}} mentre Impostazioni è aperto) per trovare un'impostazione senza sapere in quale scheda o sezione si trova. La ricerca guarda il nome dell'impostazione, il suo testo di aiuto e il nome della sezione in cui sta, su entrambe le schede. Ogni parola che si digita restringe l'elenco; una sezione il cui nome corrisponde mostra tutto ciò che contiene. Durante la ricerca, l'elenco delle sezioni si mette da parte e ogni corrispondenza viene mostrata una dopo l'altra, con le parti ripiegate che contengono una corrispondenza aperte. Se nulla corrisponde, Impostazioni dice "Nessuna impostazione corrisponde". Premere {{key:Esc}} per svuotare la casella (premerlo di nuovo per chiudere Impostazioni), oppure scegliere una scheda per tornare alla vista normale.
