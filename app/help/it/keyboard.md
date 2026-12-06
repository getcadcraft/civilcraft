---
title: Tasti e mouse
summary: Ogni scorciatoia da tastiera e ogni azione con mouse, trackpad e touch in CivilCraft, raggruppate, con le differenze tra browser e piattaforme.
keywords: tastiera, scorciatoie, tasti di scelta rapida, tasti, mouse, trackpad, touch, sposta, zoom, pizzico, rotella, clic destro, mac, tasto comando
from: b6a25bd3
---

I tasti a singola lettera funzionano quando non si sta scrivendo in una casella. Le scorciatoie con {{key:Mod}} usano Comando su Mac e Ctrl altrove. Vedi anche [Tasti nel browser](common:keys).

## File e modifiche

| Tasto | Azione |
|---|---|
| {{key:Mod+O}} | Aprire un file di punti, LandXML o progetto |
| {{key:Mod+S}} | Salvare il progetto (scarica un file `.civilcraft`) |
| {{key:Mod+P}} | Stampare la pianta in PDF (apre la finestra di stampa, non quella del browser) |
| {{key:Mod+Z}} | Annulla |
| {{key:Mod+Y}} | Ripristina |
| {{key:Delete}} | Eliminare i punti di rilievo, il tracciato, il piazzale, il manufatto, la tubazione o il PVI selezionati |
| {{key:Mod+C}} | Copiare i punti di rilievo selezionati (anche come righe di punti per un foglio di calcolo) |
| {{key:Mod+X}} | Tagliare i punti di rilievo selezionati |
| {{key:Mod+V}} | Incollare punti: seguono il puntatore, fare clic dove devono andare |
| {{key:Mod+Shift+V}} | Incolla nella stessa posizione: alle coordinate proprie dei punti |
| {{key:Mod+D}} | Duplicare i punti selezionati: una copia segue il puntatore |
| {{key:Mod+A}} | Selezionare ogni punto di rilievo |
| {{key:Esc}} | Deselezionare tutto (e annullare un incolla) |

{{key:Mod+S}}, {{key:Mod+O}} e {{key:Mod+P}} funzionano anche mentre si scrive in una casella. {{key:Mod+Z}} e {{key:Mod+Y}} in una casella di testo annullano invece la digitazione, come di consueto, e così fanno {{key:Mod+C}}, {{key:Mod+X}}, {{key:Mod+V}} e {{key:Mod+A}}: in una casella copiano, tagliano, incollano e selezionano il suo testo. Con testo selezionato nella pagina (in un pannello), {{key:Mod+C}} copia quel testo. {{key:Mod+Shift+Z}} non fa nulla in CivilCraft: usare {{key:Mod+Y}} o il pulsante {{ui:Ripristina}}.

:::mac
Il tasto Mac etichettato **delete** è {{key:Backspace}} per il browser. Per eliminare una selezione, premere {{key:Delete}} (Fn e delete), oppure scegliere {{ui:Elimina}} nel menu {{ui:Altro}} della barra degli strumenti.
:::

## Strumenti

| Tasto | Strumento |
|---|---|
| {{key:V}} | {{ui:Seleziona}} |
| {{key:M}} | {{ui:Misura}}: distanze, aree e pendenze sulla pianta ([Misurare](topic:measure)) |
| {{key:A}} | {{ui:Tracciato}} |
| {{key:G}} | {{ui:Piazzale}} |
| {{key:P}} | {{ui:Tubazioni}} |
| {{key:B}} | {{ui:Linea di discontinuità}} |
| {{key:O}} | {{ui:Contorno}} |
| {{key:R}} | Mostrare o nascondere la vista del profilo |
| {{key:I}} | Attivare o disattivare {{ui:Aggiungi PVI}} (apre la vista del profilo se è chiusa) |
| {{key:F}} | {{ui:Adatta}}: mostra tutto |
| {{key:D}} | {{ui:3D}}: mostra il sito in 3D, oppure torna alla pianta |
| {{key:E}} | Mostrare o nascondere pendenze e quote lungo ogni linea caratteristica (solo sullo schermo) |

Premere il tasto dello strumento attivo di nuovo torna a {{ui:Seleziona}}. I tasti con Maiusc non fanno nulla.

## Mentre si disegna

| Tasto | Azione |
|---|---|
| {{key:Enter}} | Terminare il tracciato, il piazzale, la tratta di tubazioni, la linea di discontinuità o il contorno |
| {{key:Backspace}} | Rimuovere l'ultimo punto cliccato |
| {{key:C}} | Linea caratteristica: attivare o disattivare le curve tangenti (attive: ogni vertice cliccato è un PI con una curva del raggio nella barra) |
| {{key:R}} | Linea caratteristica, con curve attive: prendere il raggio da un punto per cui passa la curva |
| {{key:Esc}} | Annullare il disegno (o l'incolla); premuto di nuovo (o con nulla disegnato), torna a {{ui:Seleziona}} e cancella la selezione |

## Vista della pianta

| Tasto o azione | Risultato |
|---|---|
| Rotella | Zoom avanti o indietro nel puntatore |
| Trascinare su uno spazio vuoto | Spostare la vista (con qualsiasi strumento; un clic breve fa ancora clic; con {{key:Shift}} tenuto disegna un riquadro di selezione) |
| Trascinare con il pulsante centrale | Spostare la vista |
| Trascinare con il pulsante destro | Spostare la vista (non si apre alcun menu) |
| {{key:Space}} e trascinare | Spostare la vista |
| Clic | Selezionare (con {{ui:Seleziona}}), oppure posizionare un punto (con uno strumento di disegno) |
| {{key:Shift}} e clic | Aggiungere un punto di rilievo alla selezione, oppure toglierlo |
| {{key:Shift}} e trascinare | Disegnare un riquadro: i punti di rilievo dentro vengono aggiunti alla selezione. Trascinare attorno a loro per un [lazo](topic:lasso-selection) |
| {{key:Space}} mentre si disegna un lazo | Finestra, poi intersezione, poi recinto |
| Clic durante l'incolla | Mette lì i punti incollati ({{key:Enter}} li mette alle loro coordinate proprie) |
| Trascinare una maniglia | Spostare un PI, un angolo di piazzale o un manufatto (un passo di annullamento) |
| {{key:Up}} {{key:Down}} {{key:Left}} {{key:Right}} | Spostare la vista, quando la pianta ha il fuoco (fare prima clic su di essa) |
| {{key:Plus}} e {{key:Minus}} | Zoom avanti e indietro al centro, quando la pianta ha il fuoco |

Il tasto = fa zoom avanti come {{key:Plus}}, quindi non serve Maiusc.

## Vista del profilo

| Azione | Risultato |
|---|---|
| Clic con {{ui:Aggiungi PVI}} attivo | Aggiungere un PVI lì |
| Clic su un PVI | Selezionarlo |
| Trascinare un PVI | Spostarlo (un passo di annullamento) |
| {{key:Delete}} oppure {{key:Backspace}} | Rimuovere il PVI selezionato ({{key:Backspace}} solo quando la vista del profilo ha il fuoco) |

La vista del profilo non ha zoom né spostamento.

## Schermo e guida

| Tasto | Azione |
|---|---|
| {{key:F1}} | Aprire o chiudere questa guida (il pannello laterale); {{ui:Guida}} nella barra dell'app fa lo stesso |
| {{key:Esc}} | Chiudere il pannello della guida quando è aperto |
| {{key:Ctrl+Shift+F}} | Scorrere le modalità dello schermo: a schermo intero, a schermo intero con le barre nascoste, normale |
| {{key:Esc}} | Uscire dallo schermo intero (tasto del browser) |

{{key:F1}} arriva alla guida prima che CivilCraft lo veda, quindi funziona con qualsiasi strumento. Su molte tastiere Mac, premere fn con F1, oppure fare clic su {{ui:Guida}}. {{key:Ctrl+Shift+F}} usa il tasto Control su tutte le piattaforme, anche su Mac. Vedi [Usare la guida](common:help) per come cercare in questa guida.

## Mouse, trackpad e touch

:::mouse
- La rotella fa zoom nel puntatore. Un mouse con una rotella che gira liberamente fa zoom in fretta: dare giri brevi.
- Spostare la vista con qualsiasi trascinamento su uno spazio vuoto, con il pulsante centrale, con il pulsante destro, oppure con {{key:Space}} e trascinare.
:::

:::mac
Su un trackpad Mac:

- Lo scorrimento a due dita fa **zoom** (non sposta la vista), e anche il pizzico fa zoom.
- Per spostare la vista, premere e trascinare su uno spazio vuoto con un dito, oppure tenere premuto {{key:Space}} e trascinare.
- Un clic a due dita (clic destro) non apre alcun menu e non fa nulla da solo.
:::

:::touch
Su uno schermo touch:

- Il primo tocco rende i pulsanti e le righe dei menu grandi come un dito.
- Toccare per selezionare o per posizionare un punto; un dito trascinato su uno spazio vuoto sposta la vista. Un tocco può tremare un po': sposta la vista solo dopo che il dito si è mosso di circa 10 pixel.
- Due dita a pizzico fanno zoom e, muovendosi insieme, spostano la vista.
- Trascinare una maniglia o un PVI con un dito. Le maniglie hanno attorno lo spazio di un dito.
- Mentre si disegnano un tracciato, un piazzale, una linea di discontinuità, un contorno, una tratta di tubazioni, una linea caratteristica o una particella, una barra sulla pianta offre {{ui:Fine}} ({{key:Enter}}), {{ui:Annulla punto}} ({{key:Backspace}}) e {{ui:Annulla}} ({{key:Esc}}). Una pressione prolungata (mezzo secondo senza muoversi) termina anch'essa.
- In {{ui:Seleziona}}, una pressione prolungata su un punto di rilievo lo aggiunge alla selezione, o lo toglie, come fa {{key:Shift}}+clic.
- Nella vista 3D, un dito ruota la vista, due pizzicano e spostano, e un tocco sceglie.
- Sul touch non c'è il passaggio del puntatore, quindi le letture della barra di stato si aggiornano solo mentre un dito è premuto.
:::

## Scorciatoie del browser che prevalgono

Alcuni tasti appartengono al browser e non arrivano mai a CivilCraft, per esempio {{key:Mod+W}} (chiudi scheda), {{key:Mod+T}} (nuova scheda), {{key:Mod+N}} (nuova finestra) e {{key:F11}} (schermo intero nei browser di Windows e Linux). CivilCraft non li usa. Se una scorciatoia apre qualcosa nel browser, fare clic una volta sulla pianta perché la pagina abbia il fuoco, e riprovare.

## Dove sta Sposta

Non esiste un comando Sposta: scegliere {{ui:Seleziona}} e trascinare un punto o un vertice, oppure modificarne le coordinate in {{ui:Proprietà}}. Vedi [Modificare i punti](topic:edit-points).
