---
title: Esportare la pianta in DXF
summary: Scrivere le linee della pianta come DXF R12 su layer con nome, con le curve alle loro quote e le linee di discontinuità in 3D, per qualsiasi programma CAD.
keywords: dxf, dwg, cad, esportazione, linee, r12, 2000, 2004, 2007, 2010, 2013, 2018, layer, curve di livello, scambio di disegni, mappa di base, sfondo
from: 34849cc2
---

{{ui:DXF}} scrive ciò che mostra la pianta come file DXF nel formato R12, la versione che ogni programma CAD apre. Se si è usato AutoCAD o Civil 3D, aprirlo o inserirlo come qualsiasi altro DXF.

## Esportare

1. Predisporre la pianta come si vuole il disegno: sotto **Visualizzazione**, scegliere la superficie (esistente o di progetto), l'intervallo delle curve di livello e cosa è attivo (curve, etichette, punti, etichette dei punti, triangoli, linee di discontinuità, bordo della superficie, tubazioni, frecce di pendenza).
2. Fare clic su {{ui:DWG/DXF}} nel gruppo **Esporta** e scegliere {{ui:DXF (R12, testo) — il file di scambio semplice}}, poi {{ui:Scarica}}.
3. Il browser scarica `<nome>.dxf`. La barra di stato dice, per esempio, "DXF R12 esportato: 2,140 oggetti; etichette dimensionate per 1" = 40'. Le fasce non sono esportate."

Le coordinate sono scritte nelle unità del progetto, con i valori reali (le coordinate del sistema di proiezione restano come sono). Nulla viene scalato o spostato.

## Cosa c'è nel file

| Elemento | Entità DXF | Layer |
|---|---|---|
| Curve di livello minori e principali | Polilinee 2D alla loro quota | C-TOPO-MINR, C-TOPO-MAJR |
| Etichette delle curve di livello | Testo | C-TOPO-TEXT |
| Triangoli | Polilinee | C-TOPO-TINN |
| Linee di discontinuità e contorno | Polilinee 3D | C-TOPO-BRKL |
| Bordo della superficie | Polilinee | C-TOPO-BNDY |
| Frecce di pendenza | Polilinee | C-TOPO-SLOP |
| Punti di rilievo ed etichette | Punti (con quota), testo | V-NODE, V-NODE-TEXT |
| Linee dai codici di linea | Polilinee 3D | V-NODE-LINE |
| Assi dei tracciati | Linee e archi | C-ROAD-CNTR |
| Tacche e etichette di progressiva | Polilinee, testo | C-ROAD-STAN |
| Bordi dei corridoi | Polilinee | C-ROAD-CORR |
| Linee di campionamento | Polilinee | C-ROAD-SCTN |
| Piazzali, linee di intersezione, linee di scarpata | Polilinee | C-GRAD-PADS, C-GRAD-DAYL, C-GRAD-SLOP |
| Linee caratteristiche | Polilinee 3D (archi in pezzi entro 0.01; vedi [Linee caratteristiche](topic:feature-lines)) | C-GRAD-FEAT |
| Percorsi di sweep | Polilinee, testo | C-ROAD-SWPT |
| Tubazioni, manufatti, etichette | Polilinee, testo | C-STRM-PIPE, C-STRM-STRC, C-STRM-TEXT |
| Tubazioni e manufatti con problemi | Polilinee | C-STRM-PROB |

Ogni layer ha un colore. L'elenco completo è in [Layer della pianta](topic:plan-layers).

## Dimensione del testo

Il testo deve avere una dimensione in unità di disegno. CivilCraft dimensiona le etichette per la scala alla quale l'intera pianta entra in un foglio Tabloid (piedi) o A3 (metri), e lo dice nel messaggio di stato. Se si stampa a un'altra scala nel programma CAD, scalare il testo lì.

## Cosa non viene esportato

- Le fasce di quota (solo a schermo).
- La vista del profilo. I profili escono come LandXML, non come disegno.
- La superficie stessa come oggetto 3D. Usare LandXML per il TIN, oppure attivare {{ui:Triangoli}} per averne gli spigoli come linee.
- Tutto ciò che è stato disattivato sotto **Visualizzazione**.
- Gli elementi di costruzione (linee di progetto tratteggiate), salvo che si spunti {{ui:Includi elementi di costruzione}} nella finestra di esportazione.

## DWG

{{ui:DWG/DXF}} scrive le stesse linee anche come disegno DWG. La sua finestra chiede il formato: DXF, oppure un DWG del 2000, 2004, 2007, 2010, 2013 o 2018. Il 2000 si apre in quasi tutti i programmi CAD, vecchi e nuovi; scegliere uno più recente quando lo chiede chi riceve il disegno. La scelta viene ricordata in questo browser.

1. Fare clic su {{ui:DWG}} nel gruppo **Esporta**.
2. Scegliere il **Formato** e fare clic su **Scarica DWG**.
3. Il browser scarica `<nome>.dwg`. La barra di stato dice cosa è stato inserito, per esempio "DWG esportato (formato 2018): 12 polilinee, 40 etichette su 9 layer".

Il DWG ha gli stessi layer, colori, curve (come polilinee alla loro quota), linee di discontinuità 3D, etichette e punti del DXF, nelle stesse coordinate. I nomi dei layer che un DWG non può contenere vengono cambiati, e il messaggio di stato lo dice. CivilCraft scrive il DWG con il proprio codice, quindi nulla lascia il computer.

### Layer di mappa nel DWG

Un disegno DWG non può contenere un'immagine al proprio interno: i programmi CAD mostrano un'immagine accanto al disegno. Quando i layer di mappa sono visibili, la finestra offre **Layer di mappa come immagine accanto al disegno**. Se è spuntato, il download è un `.zip` che contiene `<nome>.dwg`, `<nome>-map.png` (i layer di mappa su tutto il disegno, fino a 4,096 pixel di larghezza) e `<nome>-map.pgw` (il suo file di mondo, per i programmi GIS). Il disegno mostra l'immagine come figura sul layer G-MAP-IMAG, al suo posto. Estrarre i file in una cartella e tenerli insieme.
