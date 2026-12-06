---
title: File che si possono aprire, salvare ed esportare
summary: File di punti, LandXML e progetti di CivilCraft in entrata; progetti, LandXML, DXF e PDF in uscita; cosa conserva ciascuno, dove vanno i file e cosa cambia offline.
keywords: apri, salva, esporta, importa, formati di file, csv, txt, landxml, xml, dxf, pdf, json, download, file di progetto
from: 47e5e581
---

CivilCraft apre file dal computer e salva scaricandoli sul computer. Non si carica nulla e nulla viene conservato su un server. Vedi anche [I tuoi file](common:your-files).

## Cosa apre

Fare clic su {{ui:Apri}} (oppure premere {{key:Mod+O}}) e scegliere un file, oppure trascinare il file da {{pick:mac=Finder|windows=Esplora file|linux=il gestore di file}} sulla pianta. Un file alla volta; i file oltre 200 MB sono rifiutati. Un file LandXML o di progetto oltre 32 MB viene letto a pezzi di circa 4 MB, mai come un unico blocco di testo; mentre un LandXML si apre, aspettarsi che usi in memoria circa 13 volte la dimensione del file (un file da 69 MB ha usato circa 0.9 GB nel nostro test).

| Tipo | Nomi di file | Cosa succede |
|---|---|---|
| File di punti | `.csv`, `.txt`, `.pnt`, `.xyz` (qualsiasi file di testo) | Si apre la finestra **Importa punti**. I punti sostituiscono i punti del progetto; tracciati, piazzali e tubazioni restano. |
| LandXML | `.xml`, `.landxml` | Viene creato un **nuovo progetto** dal file (si chiede prima se quello attuale ha modifiche non salvate). |
| Progetto di CivilCraft | `.civilcraft` (un più vecchio `.civilcraft.json`, o qualsiasi progetto `.json`, si apre anche) | Il progetto si apre come era stato salvato (si chiede prima se quello attuale ha modifiche non salvate). |

CivilCraft decide dalla fine del nome del file, poi dai suoi primi caratteri: il testo che inizia con `{` è letto come progetto, quello che inizia con `<` come LandXML, tutto il resto come file di punti. Un file che la finestra di apertura rende grigio può comunque essere trascinato sulla pianta.

:::note
Importare un file di punti in un progetto che ha già punti li sostituisce senza chiedere, e cancella la cronologia di annullamento (aprire un file è sempre un nuovo inizio per l'annullamento). Se la superficie veniva da un LandXML, importare punti la riporta a una superficie costruita dai punti. Salvare prima se si potrebbero volere di nuovo i vecchi punti.
:::

Dettagli: [Formati dei file di punti](topic:point-file-formats), [LandXML: cosa viene letto e scritto](topic:landxml-reference).

## Cosa salva

{{ui:Chiudi}} nel gruppo {{ui:File}} chiude il progetto aperto e lascia un progetto vuoto, chiedendo prima se ci sono modifiche non salvate.

{{ui:Salva}} ({{key:Mod+S}}) scrive due file affiancati, con il nome del campo **Nome** nel pannello di sinistra: `<nome>.civilcraft`, il progetto che si continua a modificare, e `<nome>.ifc`, lo stesso progetto come IFC 4.3 per gli altri (vedi [Esportazione e importazione IFC](topic:ifc)). Ciascun file registra l'altro, e l'IFC contiene anche una copia compressa del progetto, così un IFC inviato da solo si riapre comunque modificabile per intero.

- **In Studio** entrambi i file sono scritti uno accanto all'altro, sul posto.
- **In Chrome ed Edge** il primo salvataggio chiede una cartella e scrive entrambi lì; i salvataggi successivi vanno nella stessa cartella. Annullare la domanda sulla cartella per scaricarli invece.
- **In altri browser** entrambi i file vengono scaricati, prima il file di progetto.

Aprire uno dei due file cerca l'altro. Aprirli insieme (oppure trascinarli entrambi), oppure aprirne uno: in Studio l'altro viene trovato nella stessa cartella; in un browser CivilCraft chiede di aggiungerlo, oppure di proseguire con quello che si ha. Se l'IFC è stato modificato da un altro programma dopo il salvataggio di CivilCraft, oppure un file è più vecchio dell'altro, il progetto si apre dal progetto più recente e il pannello Problemi dice cos'è successo, con **Salva ora** (riscrive entrambi i file) e **Mostra la geometria dell'IFC come riferimento**. Un IFC da solo che un altro programma ha modificato si apre dalla sua copia del progetto con ciò che corrisponde ancora: i tracciati che ha modificato prendono la sua geometria, gli oggetti che ha rimosso vengono lasciati fuori, e le altre modifiche sono elencate, non accolte. Un file di progetto anteriore alla 0.7.1 si apre come prima.

Il file di progetto conserva:

- ogni punto (numero, coordinate, quota, descrizione) e il nome del file di punti da cui provenivano
- le impostazioni della superficie: scelte dei gruppi, linee di discontinuità disegnate, contorno, lato esterno più lungo e un TIN letto da LandXML
- le impostazioni di visualizzazione
- i tracciati con i loro PI, raggi e progressiva iniziale, i loro profili di progetto (PVI e lunghezze delle curve) e le impostazioni dei corridoi
- piazzali e la rete di tubazioni con le sue regole

Non conserva la cronologia di annullamento. Superfici, curve di livello, linee di intersezione e volumi non sono memorizzati; vengono ricostruiti dagli input salvati quando il progetto si apre. Un file di progetto di una versione più recente di CivilCraft viene rifiutato con un messaggio che indica la sua versione.

## Cosa esporta

| Pulsante | File | Contenuto |
|---|---|---|
| {{ui:LandXML}} | `<nome>.xml` | LandXML 1.2: punti, il terreno esistente (e la superficie sistemata quando c'è) come superfici TIN, tracciati, profili del terreno e di progetto, la rete di tubazioni |
| {{ui:DXF}} | `<nome>.dxf` | DXF R12 delle linee della pianta come sono visualizzate, su layer con nome |
| {{ui:DWG}} | `<nome>.dwg` | Le stesse linee come disegno DWG, nel formato scelto (dal 2000 al 2018) |
| {{ui:PDF}} | `<nome>.pdf` | Una stampa vettoriale della pianta su un foglio, a una scala scelta |
| {{ui:GLB}} oppure {{ui:OBJ}} (sulla barra della vista 3D) | `<nome>-3d.glb`, `<nome>-3d.obj` | Ciò che la vista 3D mostra come modello 3D: metri, Y verso l'alto, scala reale, attorno a un'origine locale registrata |

Cosa lascia fuori ciascuno: [Scambiare LandXML](topic:landxml), [Esportare la pianta in DXF](topic:dxf-export) (anche DWG), [Stampare la pianta in PDF](topic:plot-pdf), [Esportare il sito in 3D](topic:export-3d).

## Dove vanno i file

I file salvati ed esportati vanno dove il browser mette i download, di solito nella cartella Download. Per scegliere una cartella ogni volta:

:::chromium
Aprire le **Impostazioni** del browser, poi **Download**, e attivare **Chiedi dove salvare ogni file prima di scaricarlo**.
:::

:::firefox
Aprire **Impostazioni**, poi **Generale**, e sotto **File e applicazioni** scegliere **Chiedi sempre dove salvare i file**.
:::

:::safari
Aprire **Safari > Impostazioni > Generali** e impostare **Posizione di download dei file** su **Chiedi per ogni download**.
:::

Se si salva due volte con lo stesso nome, il browser può aggiungere un numero al secondo file, per esempio `Sito (1).civilcraft`. Aprire il più recente la volta successiva.

## Online e offline

CivilCraft funziona comunque solo sul proprio computer: aprire legge il file nel browser, salvare lo scarica. Per aprire CivilCraft senza alcuna connessione, salvarlo prima per l'uso offline:

1. Mentre si è online, fare clic su {{ui:Salva per l'uso offline}} nella barra dell'app in alto.
2. Il pulsante conta ("Salvataggio 12 di 30") e poi mostra {{ui:Pronto per l'uso offline}}. CivilCraft è piccolo (circa 0.6 MB), quindi serve un momento. La copia salvata include questa guida e il sito di esempio.
3. Senza connessione, aprire lo stesso indirizzo (o un suo segnalibro). Tutto funziona, incluso {{ui:Apri il sito di esempio}}.

Gli altri stati del pulsante:

- {{ui:Salvataggio non riuscito}}: alcuni file non sono stati scaricati. Controllare la connessione e fare clic per riprovare.
- {{ui:Offline non disponibile}}: questa finestra del browser non può conservare una copia offline (le finestre private e alcuni computer gestiti lo impediscono). Usare una finestra normale.

Fare clic su {{ui:Pronto per l'uso offline}} per vedere quando la copia è stata salvata, con due scelte: {{ui:Salva di nuovo (scarica la versione più recente)}} e {{ui:Rimuovi la copia offline}}. Salvare di nuovo prima di una visita al cantiere, perché la copia corrisponda alla versione più recente. Altro in [Offline](common:offline).

:::offline
Si è offline adesso. Se CivilCraft è stato salvato per l'uso offline, tutto funziona, incluso il sito di esempio. Se no, si può continuare a lavorare in questa scheda, ma non ricaricarla finché non si è di nuovo online; senza una copia salvata, {{ui:Apri il sito di esempio}} fallisce con "Impossibile caricare il campione".
:::

:::tip
Per l'uso in campagna, salvare CivilCraft per l'uso offline e portare i file di punti sul portatile stesso. I progetti e le esportazioni si salvano come download senza connessione, quindi si può importare la giornata di misure, controllare la superficie e salvare il progetto sul posto.
:::

Il salvataggio nel cloud non è ancora disponibile, e le versioni desktop non sono ancora uscite. Oggi i file salvati sono l'unica copia: conservarli in un posto che fa il backup.

## Add-on usati da un file

Quando si salva un progetto che contiene dati di un add-on (le spunte dei regolamenti edilizi, o una fonte di Dall'indirizzo al sito), il file registra quali add-on e quali versioni. Aprirlo su un computer che ne manca mostra una barra sopra la pianta che lo dice e offre di aggiungerlo dall'elenco del proprio account. La registrazione è solo una nota: il file si apre comunque.

## Annullare da Studio

In CadCraft Studio, ogni passo completato in CivilCraft viene comunicato a Studio, così l'annullamento a livello di progetto di Studio può annullare l'ultimo passo tra le app. Studio annulla un passo solo quando la pila di annullamento di CivilCraft è esattamente come l'ha lasciata quel passo; dopo aver aperto un altro file, salta questa finestra.

## Chiudere con modifiche non salvate

Quando il progetto ha modifiche non salvate e si chiude la scheda, si ricarica o si lascia la pagina, il browser chiede se si vuole uscire. La sua formulazione e il suo aspetto sono del browser e CivilCraft non può cambiarli. {{ui:Nuovo}}, e aprire un progetto o un file LandXML, chiedono invece nella finestra **Modifiche non salvate** di CivilCraft, con {{ui:Annulla}}, {{ui:Non salvare}} e {{ui:Salva una copia}}.
