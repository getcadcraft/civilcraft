---
title: Importare punti di rilievo
summary: Aprire un file di punti CSV o di testo, verificare l'ordine delle colonne nella finestra Importa punti, correggere le righe che non si possono leggere e ordinare i punti in gruppi.
keywords: importa punti, csv, txt, pnezd, penzd, file di punti, rilievo, punti cogo, gruppi di punti, colonne, nord est
from: 96460ef8
---

Un file di punti è un file di testo con un punto per riga: numero del punto, nord, est, quota e descrizione in un certo ordine, separati da virgole, tabulazioni, punti e virgola o spazi. CivilCraft lo legge nel browser e costruisce subito una superficie.

## Prima di cominciare

- Conoscere l'ordine delle colonne, se possibile (PNEZD e PENZD sembrano uguali per il computer).
- Conoscere le sue unità. CivilCraft non converte: impostare **Unità** nel pannello di sinistra in modo che corrispondano al file (vedi [Unità, progressive e formati dei numeri](topic:units-and-stations)).
- Le coordinate possono essere grandi (nord ed est di sistemi di proiezione di stato nei milioni vanno bene).

## Importare il file

1. Fare clic su {{ui:Apri}} nella barra degli strumenti, oppure premere {{key:Mod+O}}, e scegliere il file. Lo si può anche trascinare sulla pianta.
   Si apre la finestra **Importa punti** con il nome del file, un elenco **Colonne** impostato su {{ui:Rileva}}, una riga di riepilogo e i primi sei punti.
2. Leggere la riga di riepilogo. Dice quanti punti sono stati letti, con quale ordine di colonne, come è stato trovato quell'ordine, e cosa separa le colonne. I tre modi in cui si trova l'ordine:
   - "dalla riga di intestazione": la prima riga nomina le sue colonne (Point, Northing, Easting, Elevation, Description, oppure X, Y, Z …). È il più sicuro.
   - "come scelto": si è scelto un ordine in **Colonne**.
   - "indovinato dal numero di colonne e dall'impostazione delle righe di punto (PNEZD)": non c'era un'intestazione utile. Se i propri file hanno di solito l'est prima, impostare **Righe di punto** su P, E, N, Z, D nelle [Impostazioni di CivilCraft](topic:settings).
3. Controllare la tabella di anteprima. Le sue colonne sono sempre **Punto**, **Nord**, **Est**, **Quota**, **Descrizione**, qualunque sia l'ordine del file. I nord e gli est di un sito reale sono di solito di grandezza chiaramente diversa: se sembrano scambiati, l'indovinare era sbagliato.
4. Se l'ordine è sbagliato, scegliere quello giusto in **Colonne** (per esempio {{ui:PENZD — punto, est, nord, quota, descrizione}}). Riepilogo e anteprima si aggiornano subito.
5. Guardare sotto l'anteprima **Righe non lette**. Ogni riga indica il numero di riga del file, il motivo e l'inizio della riga. Vedi [Righe non lette](topic:import-points#rows-that-are-not-read).
6. Fare clic su {{ui:Importa}}.
   I punti compaiono sulla pianta, la vista si adatta ad essi e la superficie viene costruita. La barra di stato dice, per esempio, "Importati 276 punti da site.csv; superficie: 546 triangoli."

Se il progetto non aveva ancora un nome, prende quello del file.

## Dare ai punti una seconda lettura

Se il file ha, dopo le colonne dei punti, una colonna che contiene un altro numero misurato in ciascun punto (una profondità, uno spessore, un livello), la finestra mostra **Seconda lettura (per il cokriging)** sotto **Colonne**. Parte da {{ui:Nessuna}}: nulla viene indovinato. Scegliere la colonna (nominata dalla prima riga del file, quando ne ha una) e il riepilogo aggiunge quanti punti hanno una lettura e quanti non ne avevano una che sia un numero (una cella vuota o una parola). La lettura è conservata con ogni punto e usata solo dal metodo di contornatura **Cokriging** ([Curve di livello](topic:contours)). Mettere la colonna dopo la descrizione, separata da virgole, tabulazioni o punti e virgola; con spazi tra le colonne la descrizione deve essere una sola parola.

## Verificare i gruppi

Ogni punto appartiene a un gruppo che prende il nome dalla **prima parola della sua descrizione**, in maiuscolo: "GRD", "FL 12" e "fl" sono gruppi GRD, FL e FL. I punti senza descrizione vanno in "(nessuna descrizione)".

1. Guardare la tabella sotto **Punti** nel pannello di sinistra: gruppo, numero di punti e una scelta di **Superficie**.
2. Ogni gruppo parte come {{ui:Punti}}. Cambiare su {{ui:Linea di discontinuità}} le linee di flusso, i bordi di carreggiata, le sommità e i piedi di scarpata, le creste e linee codificate simili. Impostare su {{ui:Esclusi}} i gruppi che non devono dare forma al terreno (punti di controllo, cime di alberi, pali di servizi rilevati in cima).
3. Fare clic su un punto sulla pianta (con {{ui:Seleziona}}) per vederne il numero, le coordinate, la quota, la descrizione e il gruppo nel pannello destro.

:::warning
Un gruppo di linee di discontinuità unisce **tutti** i suoi punti in **una** linea, in ordine di numero di punto. Funziona quando ogni linea codificata è stata rilevata in ordine con il proprio codice. Due linee di flusso separate entrambe codificate "FL" diventano una linea a zig-zag tra esse. Se i codici sono condivisi, usare lo strumento {{ui:Linea di discontinuità}} per cliccare i punti di ciascuna linea (vedi [Costruire e rifinire la superficie](topic:build-surface)).
:::

## Righe non lette

| Motivo indicato | Cosa significa | Cosa fare |
|---|---|---|
| "nord o est non è un numero" | Una colonna di coordinate contiene testo | Controllare l'ordine delle colonne, oppure una riga di testo fuori posto nel mezzo del file |
| "la quota non è un numero" | La colonna della quota contiene testo | Ordine di colonne sbagliato, oppure una descrizione nella colonna della quota |
| "nessun numero di punto" | La colonna del punto è vuota | Numerare il punto, oppure scegliere un ordine senza P (NEZD, NEZ …): i punti sono allora numerati 1, 2, 3 … |
| "il punto 12 compare due volte (si tiene il primo)" | Due righe condividono un numero | Rinumerare una delle due nel file se entrambe sono misure reali |
| "3 colonne, previste 5 (PNEZD)" | La riga è corta | Una riga rotta, oppure l'ordine di colonne sbagliato |

Un punto con quota vuota viene tenuto, ma non è usato nella superficie. I dati **Punti** mostrano quanti punti hanno una quota.

Le righe che iniziano con `#`, `;` o `//` sono commenti e vengono saltate. Le righe vuote vengono saltate.

## Sostituire o aggiungere punti

Importare di nuovo **sostituisce** tutti i punti; non li aggiunge. I tracciati, i piazzali, le tubazioni, le linee di discontinuità disegnate e il contorno restano. La cronologia di annullamento viene cancellata, quindi salvare prima il progetto se si potrebbero volere di nuovo i vecchi punti. Per combinare due file, unirli in un editor di testo o in un foglio di calcolo prima di importarli (attenzione ai numeri di punto ripetuti).

Non si possono ancora spostare, modificare o eliminare punti dentro CivilCraft. Correggerli nel file e importare di nuovo.

## Argomenti collegati

- [Formati dei file di punti](topic:point-file-formats): ogni ordine di colonne e come vengono riconosciute le intestazioni.
- [Costruire e rifinire la superficie](topic:build-surface).
