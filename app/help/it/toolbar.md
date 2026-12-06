---
title: Riferimento della barra degli strumenti
summary: Ogni pulsante della barra degli strumenti di CivilCraft, cosa fa, il suo tasto e quando è disattivato (grigio) o rifiuta.
keywords: barra degli strumenti, pulsanti, comandi, strumenti, file, esporta, superficie, progetto, modifica, vista, menu
from: 5f38e52c
---

La barra degli strumenti corre in alto nell'app in sette gruppi: {{ui:File}}, {{ui:Modifica}} e {{ui:Vista}} per primi, poi {{ui:Esporta}}, {{ui:Superficie}}, {{ui:Progetto}} e {{ui:GIS}}. Ogni pulsante mostra il suo suggerimento e il suo tasto quando ci si passa sopra. In un layout con righe di strumenti, una cassetta degli strumenti o insiemi di strumenti, File, Modifica, Vista e un gruppo {{ui:Area di lavoro}} (Civile, Paesaggio, Linee elettriche) vengono per primi, e dopo di essi si mostrano solo gli strumenti dell'area di lavoro in cui si è.

## File

| Pulsante | Tasto | Cosa fa |
|---|---|---|
| {{ui:Nuovo}} | nessuno | Avvia un progetto vuoto. Chiede prima se ci sono modifiche non salvate. |
| {{ui:Apri}} | {{key:Mod+O}} | Apre un file di punti (CSV, TXT), LandXML oppure un progetto di CivilCraft. |
| {{ui:Salva}} | {{key:Mod+S}} | Scarica il progetto come `<nome>.civilcraft`. |

## Esporta

| Pulsante | Tasto | Cosa fa |
|---|---|---|
| {{ui:LandXML}} | nessuno | Scarica `<nome>.xml`: punti, superfici, tracciati, profili e la rete di tubazioni come LandXML 1.2. "Ancora niente da esportare." quando il progetto è vuoto. |
| {{ui:DXF}} | nessuno | Scarica `<nome>.dxf`: le linee della pianta come DXF R12. |
| {{ui:PDF}} | {{key:Mod+P}} | Apre **Stampa la pianta in PDF**. "Ancora niente da stampare." quando il progetto è vuoto. |

## Superficie

| Pulsante | Tasto | Cosa fa |
|---|---|---|
| {{ui:Linea di discontinuità}} | {{key:B}} | Fare clic sui punti di rilievo in ordine; {{key:Enter}} per terminare. La linea di discontinuità prende le quote dei punti. |
| {{ui:Contorno}} | {{key:O}} | Fare clic sugli angoli del contorno esterno; {{key:Enter}} per terminare. Sostituisce qualsiasi contorno. |

Entrambi dicono "Non c'è ancora una superficie: aprire prima i punti di rilievo." quando non c'è una superficie.

## Progetto

| Pulsante | Tasto | Cosa fa |
|---|---|---|
| {{ui:Tracciato}} | {{key:A}} | Fare clic sui PI in ordine; {{key:Enter}} per terminare. |
| {{ui:Piazzale}} | {{key:G}} | Fare clic sugli angoli del piazzale; {{key:Enter}} per terminare. Come gli strumenti di superficie, avvisa quando non c'è una superficie; un piazzale si sistema solo su una superficie. |
| {{ui:Tubazioni}} | {{key:P}} | Fare clic sui manufatti da monte a valle (fare clic su uno esistente per unirsi ad esso); {{key:Enter}} per terminare. |
| {{ui:Profilo}} | {{key:R}} | Mostra o nasconde la vista del profilo sotto la pianta. |

## Modifica

| Pulsante | Tasto | Cosa fa |
|---|---|---|
| {{ui:Annulla}} | {{key:Mod+Z}} | Annulla l'ultima modifica (fino a 200). Disattivato (grigio) quando non c'è nulla da annullare. |
| {{ui:Ripristina}} | {{key:Mod+Y}} | Ripete ciò che è stato annullato. Disattivato (grigio) quando non c'è nulla da ripristinare. |
| {{ui:Copia}} | {{key:Mod+C}} | Copia i punti di rilievo selezionati, e li mette negli appunti come righe di punti che un foglio di calcolo può accettare. Disattivato (grigio) finché non sono selezionati punti. |
| {{ui:Incolla}} | {{key:Mod+V}} | Incolla i punti: seguono il puntatore, e un clic li posa con numeri che nessun altro punto ha. Anche le righe di punti copiate in un foglio di calcolo si incollano. |
| {{ui:Altro}} | nessuno | Apre il menu qui sotto. |

Il menu {{ui:Altro}}:

| Voce | Tasto | Cosa fa |
|---|---|---|
| {{ui:Taglia}} | {{key:Mod+X}} | Copia i punti selezionati e li elimina (un passo di annullamento). |
| {{ui:Copia}} | {{key:Mod+C}} | Come il pulsante {{ui:Copia}}. |
| {{ui:Incolla}} | {{key:Mod+V}} | Come il pulsante {{ui:Incolla}}. |
| {{ui:Incolla nella stessa posizione}} | {{key:Mod+Shift+V}} | Incolla i punti alle loro coordinate proprie, con numeri che nessun altro punto ha. |
| {{ui:Duplica}} | {{key:Mod+D}} | Una copia dei punti selezionati segue il puntatore; fare clic dove va. Gli appunti restano intatti. |
| {{ui:Elimina}} | {{key:Delete}} | Elimina i punti di rilievo selezionati, oppure il tracciato, il piazzale, il manufatto (con le sue tubazioni), la tubazione o il PVI selezionati. |
| {{ui:Seleziona tutti i punti}} | {{key:Mod+A}} | Seleziona ogni punto di rilievo. |
| {{ui:Deseleziona tutto}} | {{key:Esc}} | Cancella la selezione. |

Una voce che non può agire in questo momento è disattivata (grigia), e il suo suggerimento dice perché. Dettagli: [Selezionare, copiare e incollare punti di rilievo](topic:copy-paste-points).

L'annullamento copre le modifiche al progetto, alle impostazioni della superficie e ai punti di rilievo (incolla, taglia, duplica, elimina). Non copre le impostazioni di visualizzazione, e aprire o importare qualsiasi file lo cancella.

## GIS

| Pulsante | Tasto | Cosa fa |
|---|---|---|
| {{ui:Coordinate}} | nessuno | Apre la finestra **Sistema di coordinate**: dire in quale sistema è il progetto, oppure usare coordinate del terreno o locali. Vedi [Impostare il sistema di coordinate del progetto](topic:coordinate-systems) e [Coordinate del terreno e locali](topic:ground-and-local-coordinates). |
| {{ui:Importa}} | nessuno | Importa dati GIS: shapefile, GeoJSON, GeoPackage, griglie di quote e LiDAR. Vedi [Importare dati GIS](topic:gis-import). |
| {{ui:Esporta}} | nessuno | Esporta i dati as-built per un ufficio GIS. Vedi [Esportare dati as-built per il GIS](topic:gis-export). |
| {{ui:Analizza}} | nessuno | Apre il pannello di analisi GIS: buffer, sovrapposizione, unione spaziale, selezione per attributo, misura. Vedi [Analizzare i layer GIS](topic:gis-analysis). |
| {{ui:Tabella degli attributi}} | nessuno | In Superficie › Altro. Apre la tabella degli attributi di un layer GIS: ordinare, filtrare, selezionare, modificare, aggiungere campi, calcolare, salvare come CSV. Vedi [Lavorare con la tabella degli attributi di un layer](topic:gis-table). |
| {{ui:Mappa}} | nessuno | Apre la finestra **Layer di mappa**: un'immagine georeferenziata, oppure server di mappe che si aggiungono, disegnati sotto la pianta. Vedi [Mostrare i layer di mappa sotto la pianta](topic:map-layers). |

Gli strumenti GIS si caricano la prima volta che si usa uno di questi pulsanti, si apre un file GIS, oppure si apre un progetto che ha un sistema di coordinate o layer GIS.

## Vista

| Pulsante | Tasto | Cosa fa |
|---|---|---|
| {{ui:Seleziona}} | {{key:V}} oppure {{key:Esc}} | Fare clic per selezionare tracciati, piazzali, manufatti, tubazioni e punti ({{key:Shift}} e un clic o un trascinamento aggiungono punti); trascinare le maniglie per spostare PI, angoli di piazzale e manufatti. |
| {{ui:Adatta}} | {{key:F}} | Ingrandisce la pianta per mostrare superficie, punti, tracciati e piazzali (nella vista 3D: mostra tutto). |
| {{ui:3D}} | {{key:D}} | Mostra il sito in 3D sopra la pianta, oppure torna alla pianta. La barra sopra la vista 3D imposta la vista, l'esagerazione, i colori e cosa si vede, ed esporta GLB o OBJ. Vedi [Vedere il sito in 3D](topic:site-3d). |

## Pulsanti nei pannelli

| Pulsante | Dove | Cosa fa |
|---|---|---|
| {{ui:Apri il sito di esempio}} | La casella su una pianta vuota | Carica il rilievo di esempio (serve una connessione, salvo che CivilCraft sia salvato per l'uso offline) |
| {{ui:Rimuovi il contorno}} | Pannello di sinistra, Superficie | Toglie il contorno esterno |
| {{ui:Rimuovi le linee di discontinuità disegnate}} | Pannello di sinistra, Superficie | Rimuove ogni linea di discontinuità disegnata con lo strumento (non i gruppi di linee di discontinuità) |
| {{ui:Ricostruisci la superficie dai punti}} | Pannello di sinistra, Superficie (solo superficie LandXML) | Elimina il TIN LandXML e costruisce dai punti; non può essere annullato |
| {{ui:Inizia dal terreno}} | Pannello destro, Tracciato | Avvia un profilo di progetto con un PVI sul terreno a ciascuna estremità |
| {{ui:Vista del profilo}} | Pannello destro, Tracciato | Apre la vista del profilo per questo tracciato |
| {{ui:Aggiungi PVI}} | Barra del profilo | Mentre è premuto, un clic nel profilo aggiunge un PVI |
| {{ui:Imposta tutte le quote di fondo dalle regole}} | Pannello destro, Rete di tubazioni | Imposta le quote di fondo di ogni tubazione dalle regole |
| {{ui:Imposta le sue quote di fondo dalle regole}} | Pannello destro, Tubazione | Imposta le quote di fondo di questa tubazione dalle regole |
