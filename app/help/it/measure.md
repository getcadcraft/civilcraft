---
title: Misurare distanze, aree e pendenze
summary: Misurare sulla pianta cliccando punti — lunghezza e direzione di ogni lato, il totale progressivo, la lunghezza lungo il terreno, la pendenza, e area e perimetro di una forma chiusa — e tra due punti sul profilo di una linea elettrica.
keywords: misura, misurare, distanza, lunghezza, area, perimetro, direzione, pendenza, grado, righello, nastro, lungo il terreno, profilo, dislivello
from: 6735cff5
---

{{ui:Misura}} sta nella barra degli strumenti principale, nel gruppo {{ui:Vista}} (anche {{ui:Superficie}} › {{ui:Altro}} › {{ui:Misura}}, nel menu {{ui:Altro}} dell'area di lavoro Linee elettriche, oppure premere {{key:M}}), e misura senza aggiungere nulla al progetto. Il menu {{ui:Altro}} del gruppo {{ui:Vista}} contiene la [misura 3D](topic:measure#3d-measure-between-two-points), [progressiva e offset](topic:measure#station-offset-and-elevation) e le [etichette sulla pianta](topic:measure#labels-on-the-plan). Negli stili a barra multifunzione stanno in {{ui:Home}} › {{ui:Misura}}.

## Sulla pianta

1. Scegliere {{ui:Misura}}, poi cliccare dei punti. Un clic vicino a un punto di rilievo ne prende la posizione e la quota.
2. La riga di stato indica il numero di punti e la lunghezza totale, la lunghezza e la direzione dell'ultimo lato, la sua pendenza dove il terreno è noto a entrambe le estremità, e la lunghezza lungo il terreno. Accanto al puntatore, il lato in disegno e il totale progressivo.
3. Fare clic di nuovo sul primo punto per chiudere la forma: la riga di stato aggiunge la sua **area** e il suo **perimetro**. Il clic successivo inizia una nuova misura.
4. {{key:Enter}} termina la misura e mantiene i suoi numeri nella riga di stato; {{key:Backspace}} toglie l'ultimo punto; {{key:Esc}} la cancella, e {{key:Esc}} di nuovo torna a {{ui:Seleziona}}.

Le lunghezze sono nell'unità del progetto e le aree nella sua unità quadrata. La pendenza e la lunghezza lungo il terreno usano la superficie di progetto dove c'è, altrimenti il terreno esistente; fuori dalla superficie vengono omesse.

## Sul profilo di una linea elettrica

Nel [profilo della linea](topic:overhead-line#the-line-profile), {{ui:Misura}} nella barra del profilo richiede due clic e legge la distanza in orizzontale, il dislivello, la distanza in linea retta e la pendenza tra di essi. Un clic vicino al terreno, al conduttore o alla sommità di un sostegno vi si aggancia. Fare clic di nuovo su {{ui:Misura}} per fermarsi.

## Misura 3D tra due punti

1. Scegliere {{ui:Vista}} › {{ui:Altro}} › {{ui:Misura 3D}}, poi cliccare il primo punto e il secondo. Ogni clic si aggancia (a un punto di rilievo, un angolo, un vertice o una linea); {{key:Alt}} disattiva l'aggancio e {{key:Esc}} annulla.
2. Si apre una piccola finestra accanto alla pianta con la **distanza orizzontale**, la **distanza in pendenza**, la **pendenza** come H:1 (orizzontale per un verticale), la **pendenza** in %, la **differenza di quota** (secondo punto meno primo), la direzione e nord, est e quota di entrambe le estremità.
3. {{ui:Copia come testo}} mette ogni valore negli appunti, uno per riga, pronto da incollare in un editor di testo. {{ui:Misura di nuovo}} inizia la misura successiva; {{ui:Aggiungi un'etichetta di pendenza}} mantiene la pendenza sulla pianta come etichetta.

Una quota viene dal punto agganciato quando ne ha una (un punto di rilievo, una linea caratteristica), altrimenti dalla superficie di progetto dove c'è, altrimenti dal terreno esistente. Quando un'estremità non ha quota, si mostrano solo i valori orizzontali.

## Progressiva, offset e quota

1. Scegliere {{ui:Vista}} › {{ui:Altro}} › {{ui:Progressiva e offset}}, poi cliccare la linea da misurare: un tracciato, una linea caratteristica, una linea di discontinuità, un piazzale, una particella, una massa di edificio o una linea di sezione salvata.
2. Cliccare dei punti. Per ciascuno, la finestra mostra la progressiva, l'offset (a sinistra o a destra della direzione della linea) e la quota, con il suo nord e est. Continuare a cliccare; {{key:Esc}} termina.
3. Un tracciato mantiene le sue progressive; qualsiasi altra linea parte dalla progressiva 0 al suo primo vertice. {{ui:Aggiungi un'etichetta qui}} mantiene l'ultimo punto come etichetta; {{ui:Scegli un'altra linea}} cambia la linea.

## Etichette sulla pianta

Le etichette sono testo sulla pianta. Sono salvate nel file di progetto, si possono annullare, e vanno nelle esportazioni PDF, DXF e DWG sul layer C-ANNO-LABL.

- {{ui:Etichetta progressiva e offset}}: cliccare una linea, poi dei punti. Ogni etichetta riporta la progressiva, l'offset e, quando è spuntata, la quota. Se la linea si sposta, l'etichetta la segue; se la linea viene eliminata, l'etichetta mantiene ciò che diceva.
- {{ui:Etichetta un punto}}: cliccare dei punti. Ogni etichetta riporta nord, est e quota; deselezionarne una in {{ui:Etichette}} prima (per esempio per mostrare solo le quote).
- {{ui:Etichetta una pendenza}}: cliccare due punti. L'etichetta mostra la pendenza e la H:1, con una freccia che punta verso il basso.

Ogni strumento continua a collocare etichette fino a {{key:Esc}}. Tutti i clic si agganciano come gli strumenti di disegno. {{ui:Vista}} › {{ui:Altro}} › {{ui:Etichette}} apre l'elenco: cosa mostrano le nuove etichette, le cifre decimali, l'altezza del testo su carta, e ogni etichetta con i suoi valori per disattivarli, un collegamento per ingrandirla e un pulsante per eliminarla.
