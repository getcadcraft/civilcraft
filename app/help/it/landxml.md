---
title: Scambiare LandXML
summary: Aprire un LandXML di altri software civili come nuovo progetto, esportare punti, superfici, tracciati, profili e la rete di tubazioni come LandXML 1.2, e sapere cosa non fa il viaggio.
keywords: landxml, xml, importa, esporta, scambio, tin, superficie, tracciato, profilo, rete di tubazioni, interoperabilità, scambio di dati
from: 234ae59b
---

LandXML è il formato di scambio aperto che la maggior parte dei programmi civili legge e scrive. CivilCraft legge e scrive LandXML 1.2. Se si è usato Civil 3D, le sue finestre di importazione ed esportazione LandXML sono il riscontro più vicino; qui non ci sono scelte da fare, e le note dicono cosa è stato lasciato fuori.

## Aprire un file LandXML

1. Fare clic su {{ui:Apri}} (oppure premere {{key:Mod+O}}) e scegliere il file `.xml` o `.landxml`, oppure trascinarlo sulla pianta.
2. Se il progetto attuale ha modifiche non salvate, CivilCraft lo chiede prima. Scegliere {{ui:Salva una copia}}, {{ui:Non salvare}} o {{ui:Annulla}}.
3. Viene creato un **nuovo progetto**. La barra di stato dice cosa è stato letto, per esempio "Aperto site.xml: 412 punti, 2 superfici, 3 tracciati."
4. Guardare il riquadro sotto i dati della **Superficie**. Elenca tutto ciò che è stato saltato o modificato, per esempio:
   - "È stata aperta solo la prima superficie ("EG"); il file ne ha altre 1."
   - "Il tracciato "Rampa A" ha elementi che CivilCraft non può ancora disegnare (non linee, archi o clotoidi); è stato saltato."
   - "Le regole della rete di tubazioni non erano nel file; sono in uso i segnaposto: impostare le proprie in Progetto."

Cosa diventa cosa:

| Nel file | In CivilCraft |
|---|---|
| Unità (imperiali o metriche) | Le **Unità** del progetto (piedi o metri) |
| Nome del progetto | Il **Nome** del progetto |
| CgPoints | I punti del progetto; la descrizione (o il codice) dà il gruppo |
| La prima superficie TIN | Il terreno esistente, usato così com'è ("Superficie (da LandXML)") |
| Ogni tracciato di linee, archi e clotoidi | Un tracciato con i suoi PI, raggi e lunghezze delle clotoidi ricostruito dalle curve |
| Il primo profilo di progetto di ogni tracciato | Il suo profilo di progetto, con curve verticali paraboliche |
| La prima rete di tubazioni | La rete di tubazioni, con i suoi bordi, fondi e quote di fondo |
| Elementi in pianta di linee e archi | Linee caratteristiche, archi mantenuti; da un altro programma iniziano come **Solo disegnate** |

L'elenco completo degli elementi e degli attributi è in [LandXML: cosa viene letto e scritto](topic:landxml-reference).

:::note
Una superficie letta da LandXML non viene ricostruita quando si cambiano i gruppi di punti o si disegnano linee di discontinuità. Fare clic su {{ui:Ricostruisci la superficie dai punti}} nella sezione **Superficie** per costruirla dai punti ({{key:Mod+Z}} riporta la superficie LandXML).
:::

## Esportare LandXML

1. Fare clic su {{ui:LandXML}} nel gruppo **Esporta**.
2. Il browser scarica `<nome>.xml`. La barra di stato dice cosa è stato inserito, per esempio "LandXML 1.2 esportato: 276 punti, 2 superfici, 1 tracciato, la rete di tubazioni. I piazzali non fanno parte di LandXML qui; lo è la superficie sistemata."

Il file contiene:

- **Unità**: piedi USA di rilievo oppure metri.
- **CgPoints**: ogni punto con il suo numero come nome, la sua descrizione e il suo gruppo come codice.
- **Superfici**: il terreno esistente come TIN, con le sue linee di discontinuità e il contorno esterno come dati di origine; e, quando i piazzali o i corridoi sistemano, una seconda superficie TIN chiamata "Progetto".
- **Tracciati**: linee, archi e clotoidi con le loro progressive, ciascuno con un profilo che contiene il terreno esistente campionato lungo di esso e il profilo di progetto (PVI e curve paraboliche) quando ha almeno due PVI.
- **PipeNetworks** (Reti di tubazioni): manufatti con i loro bordi, fondi e quota di fondo per tubazione, e le tubazioni con diametro, lunghezza e pendenza.
- **PlanFeatures** (Elementi di pianta): ogni linea caratteristica come linee e archi con la quota a ciascuna estremità, e a cosa serve.

## Cosa non fa il viaggio

- Piazzali e corridoi come oggetti. Il loro risultato è nella superficie "Progetto".
- Tracciati con errori (per esempio curve sovrapposte): lasciati fuori e contati nel messaggio di stato.
- Tubazioni senza entrambe le quote di fondo, e reti con meno di due manufatti.
- Un bordo preso dalla superficie viene scritto come bordo fisso. Riaperto, il manufatto mantiene quel numero anche se la superficie cambia.
- Regole della rete (pendenza minima, copertura, salto): LandXML non ha un posto per esse.
- Impostazioni di visualizzazione e scelte di superficie dei gruppi di punti: salvare un progetto di CivilCraft per quelle.

Quando si apre, CivilCraft non legge clotoidi diverse dalla clotoide, superfici a griglia, punti che si riferiscono solo ad altri punti, particelle, spirali negli elementi di pianta, strade o dati di rilievo. Ciascuno è indicato nelle note, mai indovinato.

## Andate e ritorni

Per consegnare il lavoro a qualcuno che usa altri software civili e riaverlo indietro, esportare LandXML, lasciare che lo modifichi, e aprire il suo LandXML come nuovo progetto. Tenere anche il proprio file `.civilcraft`: è l'unico file che conserva tutto ciò che CivilCraft sa.
