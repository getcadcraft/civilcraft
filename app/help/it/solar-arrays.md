---
title: Disporre campi solari a terra
summary: Collocare tavole solari a terra dentro una particella o un piazzale, con le file distanziate per il terreno su cui ciascuna sta davvero, lasciando vuoto il terreno ripido, calcolando l'energia dell'anno e mostrando le tavole in pianta e in 3D.
keywords: solare, fotovoltaico, pv, campo, montaggio a terra, tavole, file, distanza tra le file, ombra, terreno, pendenza, pali, resa, kWp, energia, orizzonte
from: 922eaa20
---

## Cosa si impara

Come disporre un campo di tavole solari su un sito che non è piatto, e cosa significano i numeri. Si apre da Superficie › Altro › Campi solari (in una barra multifunzione: la scheda {{ui:Sito}}, sotto la freccia del gruppo {{ui:Progettazione del sito}}).

## Disporre le tavole

1. Scegliere **Dove**: una particella o un piazzale del progetto, oppure digitare gli angoli di un'area. Spuntare eventuali piazzali o particelle che devono restare **vuoti** (un edificio, uno stagno).
2. Digitare la **latitudine e longitudine** del sito. Il sole dipende da esse; nulla viene indovinato. Se il progetto ha un sistema di coordinate, **Colloca dal sistema di coordinate** le compila.
3. Impostare l'inclinazione, l'orientamento (vuoto significa verso l'equatore), quanti moduli fanno una tavola e la potenza e le dimensioni del modulo. I numeri del modulo partono come valori generici ed è scritto così; digitare i propri.
4. Premere **Disponi le tavole**. La finestra dà il numero di tavole e di moduli, la dimensione in kWp e la distanza da fila a fila.

Ogni tavola è una colonna nell'area, collocata dal davanti e portata indietro. Una tavola è collocata solo dove il terreno sotto di essa è entro il limite di pendenza, dentro l'area e l'arretramento, e dove i pali che le servono non sono più alti del limite impostato. I posti che non riescono restano vuoti, e la finestra dice quanti e perché.

## Le file sono distanziate per il terreno

In piano le file stanno distanziate secondo la solita regola di non ombreggiamento: l'ombra di una fila a mezzogiorno del solstizio d'inverno non deve raggiungere il bordo inferiore della fila dietro. In pendenza CivilCraft applica la stessa regola al terreno su cui sta davvero la fila successiva. Dove il terreno sale dietro una tavola le file possono stare più vicine; dove scende si allontanano. La finestra mostra la spaziatura minima, massima e media accanto alla spaziatura in piano, così si vede cosa ha fatto il terreno.

Il piano di una tavola è alzato su pali finché ogni campione sotto di essa libera il terreno della distanza impostata. Il palo più alto compare nel risultato.

## L'energia dell'anno

**Energia dell'anno** calcola la luce sul piano inclinato per un giorno rappresentativo di ogni mese, la temperatura della cella, le perdite digitate, le tavole che si ombreggiano a vicenda e le colline sull'orizzonte che tolgono il sole che nascondono. Il cielo è sereno, quindi la risposta è un limite superiore; il tempo reale dà di meno. È una stima di progetto preliminare, non un rapporto di resa.

## Conservarlo

**Salva nel progetto** conserva gli input e i numeri nel file di progetto; le tavole sono ricalcolate dal terreno quando il file si apre, quindi una superficie modificata le sposta. Compaiono sulla pianta e in 3D (Mostra › Campi solari). L'elenco delle tavole si scarica come CSV. Un passo di annullamento rimuove o ripristina un campo.

## Non ancora implementato

Dati meteorologici al posto del cielo sereno, tavole che seguono il terreno in direzione est-ovest, inseguitori, e la progettazione elettrica (stringhe, cavi, inverter) in CivilCraft. Il pannello Fotovoltaico di BimCraft ha stringhe e lo schema unifilare per i tetti.
