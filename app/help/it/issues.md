---
title: Segnalazioni e BCF
summary: Fissare un problema alla pianta, a una progressiva di tracciato, a un punto di superficie o a una tubazione, dargli uno stato e commenti, e scambiare le segnalazioni come file BCF 2.1 accanto al file LandXML.
keywords: segnalazione, segnalazioni, bcf, commento, annotazione, difetto, difetto di cantiere, sito, fissa, stato, aperta, risolta, chiusa, formato di collaborazione BIM, landxml, problemi
from: b6e3a71f
---

Una segnalazione è una nota fissata a un punto del disegno di CivilCraft, con un titolo, uno stato e commenti. Serve per dire al personale di cantiere o a un altro programma cosa controllare, e per leggere le loro risposte.

## Aggiungere una segnalazione

1. Aprire **Superficie, Altro, Segnalazioni (BCF)...** (in una barra multifunzione: la scheda {{ui:Vista}}, gruppo {{ui:Revisione}}; Disegno classico: {{ui:Home}}, gruppo {{ui:Vista}}).
2. Digitare un titolo e cosa non va.
3. Scegliere dove fissarla: il centro della vista in pianta, il punto di superficie al centro, una progressiva del tracciato selezionato (digitare la progressiva e un offset, a destra è positivo), oppure la tubazione, il manufatto o la linea caratteristica selezionati.
4. Premere **Aggiungi segnalazione**. Il segnaposto compare sulla pianta come un piccolo rombo con il suo numero.

Fare clic sul titolo di una segnalazione per ingrandirla, cambiarne lo stato nell'elenco (Aperta, Attiva, Risolta, Chiusa) e aggiungere commenti. Ogni modifica è un passo di annullamento, e le segnalazioni sono salvate nel file di progetto.

## Scambiarle come BCF

- **Esporta BCF** scrive un file BCF 2.1 con un argomento per segnalazione: titolo, stato, commenti e una vista con una camera ortogonale in pianta e il segnaposto.
- **Importa BCF** legge un file BCF (i file 2.0 e 3.0 sono letti per quanto corrispondono alla 2.1). Un argomento con un guid già presente aggiorna quella segnalazione (stato, nuovi commenti) invece di aggiungerne una seconda.
- **Da Problemi** crea una segnalazione da ogni voce aperta nel pannello Problemi che dice dove si trova.

Il BCF porta i metri nelle coordinate proprie di questo progetto, senza spostamenti. L'altro programma deve trovarsi nello stesso sistema di coordinate del file LandXML perché i segnaposto cadano al posto giusto. L'elemento a cui punta un segnaposto (tracciato, progressiva, offset, tubazione) viaggia come etichette che iniziano con "cc:", che CivilCraft legge di nuovo.

## Cosa non è verificato

I segnaposti e le viste sono stati provati solo scrivendo un file e rileggendolo in CivilCraft. Nessun altro programma BIM li ha ancora aperti, e se un "view to world scale" del BCF indichi l'altezza intera o metà altezza della vista differisce tra i programmi: CivilCraft scrive l'altezza intera.
