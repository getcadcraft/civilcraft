---
title: Aprire un DWG o DXF come disegno lineare
summary: Aprire il disegno lineare di un disegno sulla pianta, layer per layer, usare le sue curve, le sue polilinee 3D e i suoi contorni chiusi per la superficie, e trasformare i suoi blocchi di punti in punti di rilievo.
keywords: verifica del rilievo, quote di testo, dwg, dxf, cad, disegno, lineare, curve, linee di discontinuità, contorno, polilinea, polilinea 3d, layer, mappa di base, topografia, disegno di rilievo, blocchi, riferimenti di blocco, punti di rilievo da blocchi, attributi, blocchi di punti, punto di inserimento
from: 19e7b051
---

Un rilievo topografico arriva spesso come disegno: curve come polilinee alla loro quota, linee di discontinuità come polilinee 3D, il contorno del sito come polilinea chiusa. CivilCraft apre lo **spazio modello** del disegno come layer sulla pianta, e può trasformare quelle linee direttamente in superficie.

## Aprire il disegno

1. Fare clic su {{ui:Disegno lineare}} nel gruppo **Superficie** (oppure su {{ui:Apri}}, oppure trascinare il file sulla pianta) e scegliere un file `.dwg` o `.dxf`. Il disegno viene letto su questo computer; nulla viene caricato. Si leggono DWG dal 2000 al 2018 e DXF in ASCII.
2. La finestra **Disegno lineare** elenca i layer del disegno che contengono linee, forme chiuse o punti, e se hanno **quote**. I layer spenti nel disegno partono senza spunta. Testo, tratteggi, quote e altri oggetti che non sono disegno lineare vengono contati e lasciati fuori (la finestra dice quali).
3. Controllare **Unità del disegno**. Quando il disegno dichiara le proprie unità, CivilCraft le converte in quelle del progetto (millimetri in metri, metri in piedi, pollici in piedi). Un disegno in piedi viene letto come piedi USA di rilievo senza scalatura: i due differiscono di 2 parti per milione, e scalare per quella cifra le coordinate di proiezione le sposterebbe di piedi. Quando il disegno non dichiara le sue unità, i suoi numeri sono letti nelle unità del progetto; scegliere le unità giuste nell'elenco se non lo sono.
4. In **Uso per la superficie**, scegliere cosa dà ogni layer alla superficie (oppure lasciare **Mostra solo**). I layer chiamati come le curve (TOPO, CONT, CNTR) che hanno quote partono come linee di discontinuità.
5. Fare clic su {{ui:Aggiungi}}. I layer compaiono sotto **Layer GIS** nel pannello di sinistra; ogni uso viene inserito nella superficie. Ogni parte è un passo a sé: {{key:Mod+Z}} le riporta indietro una alla volta.

## Cosa può dare ogni tipo di layer

| Il layer contiene | Uso per la superficie |
|---|---|
| Curve (polilinee a una quota) | Linee di discontinuità alla propria quota delle linee, oppure al campo ELEV |
| Polilinee 3D | Linee di discontinuità alle proprie quote |
| Un contorno chiuso | Il contorno della superficie (la forma chiusa più grande, o quella selezionata) |
| Punti con una quota | Punti di rilievo, descritti con il nome del layer |
| Linee a quota 0 (disegno lineare della pianta) | Nulla: resta sulla pianta come disegno di base |

Un disegno scritto da CivilCraft contiene le sue linee caratteristiche come polilinee 3D che ricordano i loro archi. La finestra mostra allora **Linee caratteristiche**: lasciarla spuntata per riportarle come linee caratteristiche con i loro archi e usi (un passo di annullamento), oppure toglierla per leggerle come disegno lineare come qualsiasi altro layer.

Più tardi, usare {{ui:Uso per la superficie}} nel menu del layer sotto **Layer GIS** per fare lo stesso con un layer che si era solo mostrato.

## Punti di rilievo da blocchi

I disegni di rilievo portano spesso i loro punti come blocchi: un piccolo simbolo a ogni tiro, con attributi per il numero del punto, la descrizione e la quota. Quando il disegno ha riferimenti di blocco, la finestra ha una sezione **Punti di rilievo da blocchi**:

1. Spuntare i blocchi da prendere (la tabella dice quanti riferimenti ha ciascuno, su quali layer e quali attributi), oppure spuntare layer per prendere ogni riferimento di blocco su di essi.
2. Scegliere da dove vengono il **numero**, la **descrizione** e la **quota** di ogni punto: un attributo, il nome del blocco o del layer, i numeri liberi successivi, oppure la Z del punto di inserimento. CivilCraft parte dagli attributi probabili (PT, DESC, ELEV e simili), e prende la quota da un attributo solo quando i blocchi stanno a zero.
3. Scegliere una **Seconda lettura** solo se i blocchi portano un altro numero che si vuole conservare sul punto (una profondità, uno spessore, un livello di falda). Non viene mai indovinata: la scelta è propria, e "Nessuna" non conserva alcuna seconda lettura. Un blocco il cui attributo non è un numero non ne conserva alcuna, e la riga di stato dice quanti. La lettura resta sul punto com'era nel blocco ed è usata dal metodo di contornatura **Cokriging** (vedi [Leggere curve di livello, quote e pendenze](topic:contours)).
4. Togliere la spunta ai layer di disegno lineare se si vogliono solo i punti, poi fare clic su {{ui:Aggiungi}}.

Ogni riferimento diventa un punto di rilievo nel suo punto di inserimento. Contano solo i riferimenti collocati nello spazio modello; i blocchi annidati dentro altri blocchi non contano. I numeri già nel progetto, o usati due volte nel disegno, ricevono nuovi numeri dopo il più alto, e un attributo di quota che non è un numero lascia quel punto senza quota; la riga di stato li conta entrambi. Il disegno non viene mai modificato, e ogni punto ricorda il suo blocco: le sue Proprietà mostrano **Da blocco** con il blocco, il layer e l'handle. Aggiungere i punti è un solo passo, quindi {{key:Mod+Z}} li toglie tutti.

## Quote scritte come testo, e la verifica

Le quote puntuali scritte come testo (o in un attributo di blocco che non è un blocco di punti di rilievo) non sono disegno lineare. La sezione **Quote del rilievo e verifica** può prenderle come punti di rilievo, e elenca ciò che sembra non andare nel disegno: unità, sistema di coordinate, distanza dallo zero, curve piatte, quote anomale, punti doppi. Vedi [Verificare un disegno di rilievo all'importazione](topic:survey-check).

## Come viene letto il disegno

- Archi, cerchi, ellissi, segmenti di polilinea con rigonfiamento e spline diventano brevi pezzi rettilinei (ogni 5° al massimo).
- I riferimenti di blocco sono disegnati dove sono collocati, anche quelli annidati; ciò che un blocco contiene sul layer 0 prende il layer del riferimento.
- Gli oggetti disegnati su un altro piano (con una direzione di estrusione diversa) sono collocati in coordinate globali.
- Ogni oggetto riceve tre campi: LAYER, TYPE (il tipo di oggetto) e ELEV (la sua quota quando tutti i suoi punti ne condividono una).
- Le coordinate sono prese così come sono: il disegno deve usare le stesse coordinate del progetto (per esempio la stessa zona del sistema di proiezione). I disegni collegati (riferimenti esterni) non vengono aperti: aprirli da soli.

:::tip
Un disegno di curve dà la superficie migliore con alcune quote puntuali su cime e avvallamenti, dove le sole curve lasciano triangoli piatti. Aggiungerle come punti di rilievo, oppure da un layer di punti del disegno.
:::
