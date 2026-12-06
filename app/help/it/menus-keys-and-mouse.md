---
title: Stili di menu, tasti e mouse
summary: Scegliere uno stile di menu che corrisponde al proprio modo di lavorare, dare a qualsiasi comando un proprio tasto, spostare i comandi tra le schede della barra multifunzione, e impostare cosa fanno la rotella e i pulsanti del mouse nella pianta e in 3D.
keywords: stile di menu, menu, barra multifunzione, barra civile, barra degli strumenti, riga di comando, disegno classico, scorciatoie da tastiera, tasti di scelta rapida, tasti, personalizza, riassegna, mouse, rotella, inverti, direzione dello zoom, pulsante centrale, pulsante destro, sposta, orbita, esporta, importa, passaggio, conosciuto
from: bd451dd1
---

I comandi di CivilCraft sono gli stessi qualunque sia il modo in cui si arriva a essi. Uno **stile di menu** decide soltanto dove stanno sullo schermo, come si chiamano lì e quali tasti li eseguono, così si possono conservare le proprie abitudini. Sceglierne uno in {{ui:Impostazioni}} ({{key:Mod+,}}) › {{ui:CivilCraft}} › {{ui:Menu, tasti e mouse}}; la modifica è immediata, e questo browser la ricorda.

## I tre stili

| Stile | Cosa si ottiene |
|---|---|
| {{ui:CivilCraft}} | La barra degli strumenti propria di CivilCraft (File, Modifica, Vista, Esporta, Superficie, Progetto, GIS) e tasti singoli: {{key:A}} tracciato, {{key:G}} piazzale, {{key:P}} tubazioni, {{key:B}} linea di discontinuità, {{key:O}} contorno, {{key:L}} linea caratteristica, {{key:R}} profilo, {{key:X}} sezioni, {{key:E}} pendenze, {{key:D}} 3D, {{key:F}} adatta, {{key:V}} seleziona. Il punto di partenza. |
| {{ui:Disegno classico}} | Una piccola barra multifunzione ({{ui:Home}}, {{ui:Geometria}}, {{ui:Superfici}}, {{ui:Sito}}, {{ui:Corridoi}}, {{ui:Drenaggio e servizi}}, {{ui:Inserisci}}, {{ui:Uscita}}: gli stessi strumenti sulle stesse schede della barra civile) e una riga di comando, per chi digita i comandi: ALIGNMENT, PAD, PIPE, FEATURELINE, BREAKLINE, FLTRIM, FLEXTEND, FLBREAK, FLJOIN, FLTERRAIN, FLGROUP, FLOFFSET, FLSLOPE, FLLONG, FLTEAM, PROFILE, SECTIONS, U (annulla), ZOOM, 3D, PLOT, LANDXML, XATTACH, MAPIMPORT, HELP. Iniziare a digitare ovunque e le lettere vanno alla riga di comando; {{key:Enter}} esegue, {{key:Enter}} senza nulla ripete l'ultimo comando, {{key:Esc}} la cancella. Il pulsante centrale sposta la vista; in 3D, {{key:Shift}} e il pulsante centrale ruotano la vista, e un trascinamento col pulsante sinistro o destro non fa nulla. |
| {{ui:Barra civile}} | Schede di pulsanti grandi, come i programmi di progettazione civile raggruppano i loro strumenti: {{ui:Home}} (dati del terreno, misura e i pochi strumenti che non stanno in una disciplina), {{ui:Geometria}} (punti, tracciati, profili, sezioni e linee di campionamento, importazione ed esportazione), {{ui:Superfici}} (linea di discontinuità, contorno, terreni, modelli di terreno, unisci e ritaglia, curve di livello del terreno, pendenze, misura e movimenti di terra), {{ui:Sito}} (piazzale, parcheggio, recinzioni, rampa, linea caratteristica, gruppi di feature e il gruppo Linee caratteristiche: aggiungi al terreno, aggiungi al gruppo di feature, offset a gradini, scarpata fino alla superficie, elemento longitudinale, rifila, estendi, spezza, unisci, inverti e linee di team), {{ui:Corridoi}} (corridoi, modelli di corridoio, strumenti per strade e ferrovie), {{ui:Drenaggio e servizi}} (tubazioni, pioggia, vasche, fiumi; reti di servizi, tratte di servizi, condotte d'acqua), {{ui:Modifica}}, {{ui:Geolocalizzazione}}, {{ui:Vista}} e {{ui:Uscita}}, con un menu {{ui:File}} e pulsanti rapidi a destra. I tasti singoli restano. Il pulsante centrale sposta la pianta; in 3D il pulsante centrale sposta la vista e {{key:Shift}} con il pulsante centrale ruota, e un trascinamento col pulsante sinistro o destro non fa nulla. |

Ogni stile mantiene i tasti {{key:Mod}}: {{key:Mod+Z}}, {{key:Mod+Y}}, {{key:Mod+S}}, {{key:Mod+O}}, {{key:Mod+P}}, {{key:Mod+C}}, {{key:Mod+X}}, {{key:Mod+V}}, {{key:Mod+D}}, {{key:Mod+A}}.

:::tip
Un tasto che appartiene al layout proprio di CivilCraft, ma che lo stile scelto ha dato a un altro comando, non fa nulla, e la riga di stato dice dove è finito il suo comando ("In I miei tasti, Piazzale è Ctrl+Alt+G"). {{key:Delete}}, {{key:Esc}}, {{key:Enter}}, {{key:Tab}}, {{key:Space}} e le frecce mantengono sempre il loro significato, e mentre si disegna una linea i suoi punti mantengono i propri tasti ({{key:Backspace}}, {{key:Enter}}).
:::

## Cosa cambia con lo stile

Uno stile cambia più della posizione dei pulsanti. Può cambiare anche le scorciatoie da tastiera e ciò che fanno i pulsanti del mouse. Sotto le schede degli stili, {{ui:Impostazioni}} elenca ciò che fa lo stile scelto: cosa è visibile sullo schermo, cosa fa un trascinamento in 3D, quali pulsanti spostano la vista, la rotella e la tastiera. La disposizione dello schermo sotto {{ui:Impostazioni}} › {{ui:Globali}} › {{ui:Layout}} è una scelta separata: un layout con "Ribbon" nel nome non è la stessa cosa di uno stile di menu a barra multifunzione.

:::tip
**Un trascinamento col pulsante sinistro non ruota più il modello 3D?** {{ui:Disegno classico}} e {{ui:Barra civile}} lo fanno apposta, come fanno i programmi che seguono. In quegli stili, tenere premuto {{key:Shift}} e trascinare con il pulsante centrale per ruotare, oppure usare il cubo di vista. Per riavere la rotazione con il sinistro, scegliere lo stile proprio dell'app (la prima scheda), oppure fare clic su {{ui:Personalizza…}}, aprire {{ui:Mouse}} e impostare il pulsante sinistro sotto {{ui:Trascinamento nelle viste 3D}} su rotazione.
:::

## Personalizzarlo

1. Scegliere lo stile più vicino a ciò che si vuole, poi fare clic su {{ui:Personalizza…}}.
2. In {{ui:Tasti e menu}}, trovare un comando (la casella di ricerca aiuta). {{ui:Aggiungi un tasto}} e premere il tasto, oppure due tasti di seguito per un tasto a due lettere. Fare clic su un tasto per toglierlo.
3. Con una barra multifunzione, {{ui:Dove si trova}} sposta il comando in un'altra scheda e gruppo, nel menu {{ui:File}}, oppure su {{ui:Solo tasti}}.
4. In {{ui:Mouse}}, impostare la rotella, i pulsanti che spostano la pianta e ciò che fa ciascun pulsante nella vista 3D.
5. Dargli un nome e fare clic su {{ui:Salva}}.

Salvare uno stile integrato crea una propria copia ("La mia barra civile"); quello integrato non cambia mai. Un tasto assegnato a due comandi, oppure uno che eseguirebbe qualcosa prima che un tasto a due lettere possa essere digitato, è mostrato in rosso e va corretto prima di poter salvare.

## Mouse

- **Rotella del mouse**: {{ui:Scorrere in avanti ingrandisce}} (il punto di partenza) oppure {{ui:Scorrere in avanti riduce}}, e quanto in fretta, sulla pianta e in 3D. Il pizzico del trackpad fa sempre zoom nel verso in cui si muovono le dita.
- **Spostare la pianta con**: il pulsante centrale, il pulsante destro, o entrambi. Anche {{key:Space}} e trascinare sposta la vista. Il pulsante sinistro sceglie e disegna sempre.
- **Trascinare nella vista 3D**: {{ui:Ogni vista ha il proprio}} mantiene i pulsanti di CivilCraft (sinistro ruota, destro sposta). Oppure impostare ciascun pulsante su ruota, sposta, ingrandisci o niente; {{key:Shift}} con il pulsante inverte ruota e sposta. Un clic senza trascinare sceglie comunque.

## Portarlo con sé

{{ui:Esporta}} salva lo stile in uso come un piccolo file `.ccinput.json`; {{ui:Importa…}} ne aggiunge uno, da un altro computer o da un collega. Un file importato può puntare solo ai comandi propri di CivilCraft: il resto viene lasciato fuori e conteggiato nella riga di stato. {{ui:Elimina questo stile}} rimuove uno dei propri.

:::note
Queste impostazioni restano in questo browser. {{ui:Usa questo stile in ogni app}} sotto le schede degli stili fa aprire ogni app nel proprio stile corrispondente (la propria barra, una barra multifunzione o Disegno classico), con le modifiche fatte in ciascuna. CivilCraft non ha uno stile a barra dei menu: quando per ogni app viene scelta la barra dei menu di un'altra app, CivilCraft mantiene la propria barra degli strumenti.
:::

Argomenti collegati: [Tasti e mouse](topic:keyboard) · [Impostazioni di CivilCraft](topic:settings) · [Provenienza da altri software civili](topic:coming-from)
