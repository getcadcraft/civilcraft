---
title: Progettare un profilo verticale
summary: Aprire la vista del profilo, avviare un profilo di progetto dal terreno, aggiungere e trascinare i PVI, impostare le lunghezze delle curve verticali e leggere pendenze, valori K e punti alti e bassi.
keywords: profilo, allineamento verticale, pvi, curva verticale, pendenza, valore k, cresta, sacca, bvc, evc, vista del profilo, quota di progetto, fg, profilo del terreno esistente, linee caratteristiche nel profilo, intersezioni, proiettate, cordolo, fosso, etichette
from: 93fe2f8a
---

Ogni tracciato ha un profilo di progetto: un elenco di PVI (progressiva e quota) uniti da pendenze rettilinee, con una curva verticale parabolica simmetrica in ogni PVI interno che ha una lunghezza. Il profilo del terreno esistente è campionato dalla superficie per conto proprio.

## Aprire la vista del profilo

1. Selezionare il tracciato (fare clic su di esso con {{ui:Seleziona}}).
2. Premere {{key:R}}, oppure fare clic su {{ui:Vista del profilo}} nella barra sotto la pianta o nel pannello del tracciato (nel layout classico, {{ui:Profilo}} nella barra degli strumenti).
   La vista del profilo si apre sotto la pianta con il terreno esistente lungo il tracciato. Con due o più tracciati, sceglierne uno nell'elenco a sinistra della barra del profilo.

La vista inizia mostrando l'intero tracciato e allungando le quote per riempire il pannello; l'esagerazione è stampata nell'angolo in basso a sinistra, per esempio "Esagerazione verticale 10×".

## Zoom e spostamento del profilo

- **Zoom:** girare la rotella del mouse (oppure pizzicare sul trackpad) e la vista fa zoom attorno al puntatore. Tenere premuto {{key:Shift}} per ingrandire solo le progressive, oppure {{key:Alt}} per ingrandire solo le quote (questo cambia l'esagerazione). Con la vista del profilo a fuoco, i tasti più e meno fanno zoom al centro.
- **Spostamento:** trascinare con il pulsante destro o centrale del mouse, oppure scorrere con due dita sul trackpad.
- **Adatta:** fare doppio clic sul profilo o premere {{key:F}} per mostrare di nuovo l'intero tracciato.

Modificare un PVI mantiene lo zoom scelto; non torna all'adattamento.

Spostare il puntatore lungo il profilo: la barra mostra la progressiva, le quote del terreno e di progetto, la pendenza e lo sterro o riporto lì, e un punto segue sul tracciato nella pianta.

## Avviare il profilo di progetto

1. Nel pannello destro, sotto **Profilo di progetto**, fare clic su {{ui:Inizia dal terreno}}.
   Due PVI sono collocati sul terreno alle due estremità del tracciato, uniti da una pendenza rettilinea. La barra di stato dice "Profilo di progetto avviato sul terreno alle due estremità. Attivare Aggiungi PVI e fare clic per aggiungere cambi di pendenza; dare loro una lunghezza di curva nella tabella."

Se il tracciato non attraversa la superficie, si ottiene "Questo tracciato non ha terreno sotto di sé da cui partire." In quel caso aggiungere i PVI cliccando (sezione successiva).

## Aggiungere PVI

1. Premere {{key:I}}, oppure fare clic su {{ui:Aggiungi PVI}} nella barra del profilo. Resta premuto.
2. Fare clic nel profilo dove si vuole un cambio di pendenza. Un PVI è aggiunto a quella progressiva e quota, arrotondato a 0.01, e selezionato.
3. Aggiungerne quanti servono, poi premere di nuovo {{key:I}} per smettere di aggiungere.

Un clic dove c'è già un PVI è rifiutato ("C'è già un PVI a …"). I PVI restano sempre in ordine di progressiva.

## Aggancio mentre si aggiunge o trascina

Il pulsante **Aggancia** nella barra del profilo è attivo all'inizio. Mentre è attivo, un PVI aggiunto o trascinato si posa sul PVI più vicino, sul punto del terreno, sulla progressiva di un PVI o sulla linea del terreno, e un'etichetta accanto al segno dice quale. Tenere premuto {{key:Alt}} per un punto libero, ovunque.

## Regolare i PVI

- **Trascinare** un PVI nel profilo per spostarlo. Non può superare i vicini. Lo spostamento è un passo di annullamento.
- **Digitare** valori esatti nella tabella dei PVI nel pannello destro: **Progressiva**, **Quota**, **Pendenza %** e **Curva L** (lunghezza della curva verticale). Premere {{key:Enter}} dopo ciascuno.
- **Scegliere** un valore dal profilo: il piccolo pulsante accanto alla progressiva o alla quota di un PVI attende un clic nella vista del profilo e riempie quel valore. Il clic si aggancia come Aggiungi PVI; tenere premuto {{key:Alt}} per un punto libero; {{key:Esc}} annulla.
- **Pendenza %** è la pendenza della tangente che parte da quel PVI e arriva al successivo. Digitarla sposta la quota del **successivo** PVI (la sua progressiva non si muove mai). Se il PVI successivo è bloccato, si muove invece la quota del PVI precedente.
- **Blocca** un PVI con il lucchetto alla fine della sua riga. Un PVI bloccato non viene trascinato, e una modifica di pendenza non lo sposta. Se entrambe le estremità di una tangente sono bloccate, la sua pendenza non può cambiare: la barra di stato lo dice, e bisogna prima sbloccare un'estremità. Il blocco è salvato nel file.
- **Rimuovere** un PVI con la x alla fine della sua riga, oppure selezionarlo (cliccarlo) e premere {{key:Delete}}. Con la vista del profilo a fuoco, {{key:Backspace}} lo rimuove anche.

Il primo e l'ultimo PVI non ricevono mai una curva.

## Curve verticali

1. Digitare una lunghezza in **Curva L** per un PVI interno, per esempio 200.
2. La curva è disegnata centrata sul PVI. Il profilo e il pannello destro mostrano il suo tipo (cresta o sacca), L e K, le progressive e le quote di BVC e EVC, e il suo punto alto o basso quando ne ha uno dentro la curva.

K è calcolato da L (K = L diviso per la differenza algebrica delle pendenze, in percento). Si digita L; digitare direttamente K non è ancora disponibile.

Se una curva verticale non entra, un riquadro rosso dice perché: rientra nel PVI o nella curva che lo precede, oppure oltre il PVI successivo, e quanto spazio c'è da quel lato (una curva ha bisogno di metà della sua lunghezza da ciascun lato del suo PVI). Il suo pulsante imposta **la curva più lunga che entra**, con il suo K, come un solo passo ({{key:Mod+Z}} lo annulla). Oppure allontanare i PVI.

## Leggere i dati

Sotto la tabella dei PVI, un elenco dà ogni pendenza in percento ("Pendenza 1: +1.25%") e ogni curva, per esempio "Cresta alla 2+00.00: L 200.00, K 85.3, BVC 1+00.00 (253.10), EVC 3+00.00 (252.40)", poi "Punto alto 1+62.40, 254.12".

Se i PVI non raggiungono entrambe le estremità del tracciato, una nota lo dice. Un corridoio è costruito solo dove il profilo e il tracciato si sovrappongono.

## Linee caratteristiche nel profilo

Le linee caratteristiche compaiono anche nella vista del profilo, così si vede un cordolo, un fosso o la sommità di un muro in rapporto al profilo della strada.

- Dove una linea caratteristica **attraversa** il tracciato, il profilo mostra un piccolo rombo a quella progressiva e quota, etichettato con il nome della linea e la sua quota lì (la quota propria della linea, calcolata lungo il segmento che attraversa).
- Digitare una distanza in {{ui:Lungo il tracciato entro}} per disegnare anche le linee caratteristiche che **corrono accanto** al tracciato entro quella distanza, come linee tratteggiate alle loro quote. Vuoto o 0 mostra solo gli attraversamenti.
- I segni e le etichette seguono ogni modifica: spostare un vertice, digitare una pendenza o alzare la linea, e il profilo mostra subito le nuove quote.
- Fare clic sul rombo di un attraversamento per selezionare quella linea caratteristica; la linea selezionata è disegnata nel colore di evidenziazione.
- {{ui:Linee caratteristiche}} nella barra del profilo le nasconde o le mostra tutte. Entrambe le impostazioni sono salvate con il progetto.

## Punti nel profilo

**Punti** nella barra del profilo mostra i punti di rilievo e di progetto alla loro progressiva e quota: un punto per un punto di rilievo, un rombo per un punto di progetto, ciascuno etichettato con il suo numero, la progressiva, l'offset (a sinistra o a destra del tracciato) e la quota, ed elencato in una tabella sotto la barra. Scegliere quali punti: quelli entro una fascia da ciascun lato del tracciato (50 ft o 15 m finché non si cambia; la fascia predefinita e quella propria del tracciato sono entrambe caselle nella striscia), i punti selezionati sulla pianta (**Usa i punti selezionati**), oppure un gruppo di punti. Le progressive vengono dal tracciato stesso, curve incluse; i punti oltre una delle due estremità sono lasciati fuori e contati. L'immagine segue i punti: spostarne uno e si sposta anche qui. **CSV** scarica la tabella. Le scelte sono salvate con il progetto.

Vedi [Linee caratteristiche](topic:feature-lines).

## Avanti

- [Far scorrere un corridoio stradale](topic:corridor) lungo il tracciato e questo profilo.
- Il profilo è scritto in LandXML insieme al tracciato; vedi [Scambiare LandXML](topic:landxml).
