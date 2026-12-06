---
title: Disposizione di un parcheggio
summary: Disporre stalli, corsie, posti per disabili e per furgoni e isole dentro un contorno, sistemare il parcheggio con pendenze verso gli scarichi rispetto al terreno esistente, poi pavimentarlo e piantumarlo. Disponibile anche per un assistente.
keywords: parcheggio, stallo, corsia, disabili, ada, furgone, isola, scarico, pendenza, sistemazione, sterro, riporto, pavimentazione, masselli, piantumazione, alberi, terreno, nuvola di punti, mcp, assistente
from: a49f1f4c
---

Inserire un parcheggio in una particella, in un piazzale o in una linea caratteristica chiusa, e ottenere in un solo passo i conteggi, la sistemazione e la pavimentazione.

## Disporlo

1. Selezionare sulla pianta una particella, un piazzale o una linea caratteristica chiusa.
2. Aprire **Superficie, Altro, Parcheggio...** (in una barra multifunzione: la scheda {{ui:Sito}}, gruppo {{ui:Progettazione del sito}}).
3. Scegliere le regole, l'angolo degli stalli (90, 75, 60, 45, 30 gradi o paralleli) e corsie a senso unico o a doppio senso. Le dimensioni di stalli, corsie e isole partono dalla tabella e ciascuna può essere digitata sopra.
4. Scegliere **Disponi**.

Le file corrono lungo il bordo del contorno che dà più stalli (oppure con l'angolo digitato). Uno stallo conta solo se sta interamente dentro il contorno. Dove resta spazio per una fila e una corsia, si aggiunge una fascia a fila singola. La finestra elenca gli spazi, i posti per disabili e per furgoni, le isole, gli scarichi e l'area per spazio, e la pianta mostra stalli, posti per disabili con le loro corsie di accesso tratteggiate, isole, assi delle corsie e scarichi sui propri layer (C-PARK-...), così raggiungono PDF, DXF e DWG.

## Posti per disabili

Con le regole degli Stati Uniti il numero segue la tabella 208.2 degli ADA Standards 2010 per gli spazi previsti (uno su sei, arrotondato per eccesso, è un posto per furgoni), collocati vicino al primo angolo del contorno (l'ingresso), ciascuno con una corsia di accesso; due ne condividono una. Uno stallo più stretto della larghezza per disabili, oppure una pendenza più ripida di 1:48 sui posti per disabili, compare come problema. **Questi numeri sono stati digitati dallo standard come ricordato e non sono stati verificati con lo standard stampato.** Anche le dimensioni tipiche degli stalli e delle corsie vengono da guide alla progettazione dei parcheggi e non sono verificate allo stesso modo. Verificarle entrambe, e il proprio regolamento locale, prima di farvi affidamento. Scegliere **Personalizzato** per inserire il proprio numero di posti per disabili.

## Stalli nel Regno Unito

L'elenco {{ui:Normativa}} contiene anche {{ui:Regno Unito (non verificato con la norma)}}, {{ui:Australia e Nuova Zelanda (non verificato con la norma)}}, {{ui:Europa continentale, generica (non verificato con la norma)}}, {{ui:Regno Unito (Surrey)}} e {{ui:Regno Unito (Buckinghamshire, stalli accessibili)}}. Le due regioni britanniche con nome mostrano da dove viene ogni dimensione. Sotto la nota della regione, ogni dimensione dice {{ui:Citato: <fonte>}} oppure {{ui:Non verificato sulla fonte stampata}}.

- **Regno Unito (Surrey)** usa Healthy Streets for Surrey del Surrey County Council, sezione 10.4: stallo 2.4 x 4.8 m, stallo parallelo 2.0 x 6.0 m, stallo per disabili 2.8 x 4.8 m, con una zona di 1.2 m condivisa tra due stalli per disabili. Quella fonte non fissa le larghezze delle corsie, quindi sono valori tipici e lo dice.
- **Regno Unito (Buckinghamshire, stalli accessibili)** cita la guida Blue Badge del Buckinghamshire Council (Tabella 13) solo per gli stalli accessibili: stallo fuori strada accanto al marciapiede 3.8 x 5.1 m, parallelo 3.8 x 6.6 m, inclinato su strada 3.3 x 5.1 m. Il suo stallo standard è segnato come non verificato sulla fonte stampata.
- In ogni regione britannica il numero di posti per disabili resta a nessuno: digitarlo da sé dopo aver letto il proprio regolamento locale.

Verificare ogni dimensione, e il proprio regolamento locale, prima di farvi affidamento; digitare sopra ogni dimensione nella finestra. Un parcheggio costruito in una regione conserva quella regione, e la nota che le dimensioni non sono state lette resta sotto il parcheggio.

## Un sito con BimCraft

Un parcheggio disposto qui può essere inviato a BimCraft, dove diventa una vera soletta di parcheggio con i suoi stalli disegnati come curve, e la sua regione e l'angolo degli stalli si possono cambiare dalle Proprietà di BimCraft. Vedi [Un sito in CivilCraft e BimCraft](topic:site-link).

## Scarichi con pendenza, sterro e riporto

Salvo disattivazione, il parcheggio diventa un'area di sistemazione nell'area di lavoro Paesaggio. Gli scarichi sono posti sugli assi delle corsie ogni circa 100 piedi (30 m); la superficie sale da ciascuno scarico con la pendenza indicata (1.5 percento per iniziare), così ogni punto scende verso lo scarico più vicino. La quota è scelta in modo che sterro e riporto del parcheggio si bilancino sul terreno esistente. Il terreno esistente è la superficie esistente del progetto, che può venire da punti di rilievo, LandXML, una nuvola di punti LiDAR o da scansione trasformata in superficie, oppure da curve. La finestra mostra la stima di sterro e riporto; i volumi propri del progetto danno la cifra esatta dopo. L'area di sistemazione mantiene il suo bordo sul terreno esistente, quindi dove la nuova superficie differisce dal terreno al bordo si ha un gradino, e la finestra dice quanto è grande.

## Pavimentazione e piantumazione

L'intero contorno riceve una pavimentazione in masselli (un disegno a corsi sfalsati modificabile in Paesaggio, Area dura), e ogni isola riceve un'aiuola di arbusti e, dove è abbastanza larga, un albero, preso dall'elenco delle piante. Dopo, tutto è un normale oggetto del Paesaggio: modificarlo, oppure scegliere **Disponi di nuovo** per sostituire ciò che il parcheggio ha creato. Eliminare il parcheggio elimina ciò che ha creato.

## Da un assistente

Lo stesso parcheggio può essere richiesto tramite MCP: `parking_layout` fa un'anteprima, `parking_build` scrive, `parking_remove` lo elimina. Chiedere per nome di particella o inviare il contorno.

## Cosa non è fatto

Non si verifica se le corsie raggiungono una strada. La pavimentazione copre l'intero contorno, quindi la sua area include le isole. Le scelte di materiale per la pavimentazione dalla Libreria e un tipo della Libreria per gli stalli non sono costruiti; il disegno della pavimentazione è quello dell'Area dura. Il conteggio dei posti per disabili è costruito solo per le regole degli Stati Uniti; le altre regioni lo lasciano a chi lavora.
