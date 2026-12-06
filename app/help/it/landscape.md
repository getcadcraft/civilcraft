---
title: L'area di lavoro Paesaggio
summary: Piani di impianto, sistemazione, pavimentazioni, muri, gradini, irrigazione e tavole del paesaggio sullo stesso sito, sulle stesse superfici e nello stesso file del lavoro civile.
keywords: paesaggio, architettura del paesaggio, giardino, piantumazione, piante, alberi, sistemazione, area dura, pavimentazione, irrigazione, irrigatori, area di lavoro, progettazione del sito, piano del paesaggio
from: 940068ac
---

L'area di lavoro Paesaggio aggiunge gli strumenti di progettazione del paesaggio al sito CivilCraft che si ha già: gli stessi punti di rilievo, lo stesso terreno esistente, la stessa superficie di progetto e lo stesso file di progetto.

## Aprirla

Scegliere {{ui:Superficie}} › {{ui:Altro}} › {{ui:Area di lavoro Paesaggio}}. La barra degli strumenti mostra allora una scelta **Area di lavoro** e un gruppo **Paesaggio**, e i gruppi Superficie, Progetto e GIS si fanno da parte per fare posto. Scegliere **Civile** sotto Area di lavoro per tornare indietro. La scelta Area di lavoro sta dopo File, Modifica e Vista; in un layout con righe di strumenti, una cassetta degli strumenti o un insieme di strumenti, è un gruppo di pulsanti che c'è sempre. CivilCraft ricorda l'area di lavoro usata per ultima su questo computer.

Il pannello di sinistra acquista in alto tre sezioni:

- **Piante**: l'elenco delle piante, per cercare e scegliere cosa collocare. Vedi [L'elenco delle piante](topic:plant-list).
- **Verifiche della sistemazione**: analisi delle pendenze, frecce di flusso e ristagni. Vedi [Sistemazione](topic:landscape-grading).
- **Irrigazione**: gli irrigatori e le tubazioni che si collocano dopo, le impostazioni dell'alimentazione idrica. Vedi [Irrigazione](topic:irrigation).

## Cosa c'è nel gruppo Paesaggio

| Strumento | Cosa fa | Argomento |
|---|---|---|
| **Pianta**, **Aiuola**, **Siepe** | Singole piante, aiuole di impianto riempite alla spaziatura delle piante, siepi lungo una linea | [Piantumazione](topic:planting) |
| **Sistemazione** | Piattaforme, rilevati, cunette, aree di sistemazione con quote puntuali e curve, verifiche di pendenza e di flusso | [Sistemazione](topic:landscape-grading) |
| **Area dura** | Pavimentazioni, percorsi, muri, cordoli, rampe e gradini che seguono il terreno | [Area dura](topic:hardscape) |
| **Aree** | Aree piantumate: prati, aiuole, prati fioriti e coprisuolo con una stratigrafia, ritagliate attorno all'area dura | [Aree piantumate](topic:planted-areas) |
| **Livelli** | Modificatori del terreno in ordine con sterro e riporto, quote puntuali, frecce di pendenza, linee di sezione | [Modificatori del terreno](topic:ground-modifiers), [Sezioni](topic:landscape-sections) |
| **Irrigazione** | Irrigatori, tubazioni, valvole, linee a goccia, l'alimentazione, la copertura e una verifica idraulica | [Irrigazione](topic:irrigation) |
| **Altro** | Da una linea (oggetti tenuti collegati alla linea di disegno), l'abaco delle piante, la tabella delle piante, i fogli di calcolo, le grafiche delle piante, gli oggetti a forma libera, le tavole del paesaggio e il set di pubblicazione, l'esportazione IFC, la dimensione e le etichette delle piante | [Oggetti da linee](topic:objects-from-lines), [Schede delle piante](topic:plant-records), [Fogli di calcolo](topic:worksheets), [Tavole del paesaggio](topic:landscape-sheets), [Oggetti a forma libera](topic:freeform-objects) |

Tutto ciò che si aggiunge è un passo di annullamento, viene salvato nel file di progetto e si disegna sulla pianta su layer chiamati `L-PLNT-…`, `L-GRAD-…`, `L-HARD-…` e `L-IRRG-…`, quindi anche le esportazioni DXF, DWG e PDF lo includono.

## Una sola superficie per tutto

Piattaforme, rilevati, cunette, aree di sistemazione, pavimentazioni e percorsi vengono sistemati nella **superficie di progetto**, la stessa usata da corridoi e piazzali. Il **terreno esistente** non cambia mai. Le piante stanno sul terreno che hanno sotto, quindi si spostano quando cambia la sistemazione. I movimenti di terra contano la sistemazione del paesaggio insieme a tutto il resto.

:::tip
Non lo si conosce ancora? [Progettare un giardino, dall'inizio alla fine](topic:landscape-walkthrough) percorre l'intera area di lavoro sul sito di esempio.
:::
