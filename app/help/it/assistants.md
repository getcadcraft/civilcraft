---
title: Lasciare che un assistente IA lavori con il sito
summary: Attivare gli assistenti nelle Impostazioni, così un assistente sul computer può leggere il sito aperto (punti, superfici, volumi, profili, particelle), aggiungere punti di rilievo, salvare ed esportare LandXML o DWG, tramite CadCraft Studio. Disattivato finché non lo si attiva.
keywords: ia, assistente, mcp, script, automazione, studio, punti, quota, progressiva, offset, tracciato, volume, sterro, riporto, profilo, particella, landxml, dwg, usd, cartelle, permessi, disconnetti, attività
from: 264da0b8
---

## Cosa si impara

Come lasciare che un assistente IA (qualsiasi assistente che parla MCP) lavori con il sito aperto, cosa può e non può fare, e come fermarlo.

## Cosa può fare un assistente in CivilCraft

| Che cosa chiede | Che cosa ottiene | Serve |
|---|---|---|
| Il sito | Nome, unità, sistema di coordinate, gruppi di punti, tracciati, superfici, piazzali, particelle e tubazioni | Lettura |
| Punti di rilievo | Numero, est, nord, quota e descrizione, per gruppo, per descrizione o dentro un riquadro | Lettura |
| Quote della superficie | Il terreno esistente (o la superficie sistemata) in qualsiasi punto indicato | Lettura |
| Progressive e offset | La progressiva e l'offset dei punti lungo un tracciato, oppure le coordinate e la quota del terreno delle progressive | Lettura |
| Un profilo | Quote del terreno, del profilo di progetto e della superficie sistemata lungo un tracciato, ogni tot piedi o metri | Lettura |
| Sterro e riporto | Volumi tra il terreno esistente e la superficie sistemata (anche per ogni piazzale e corridoio), oppure tra il terreno e un piano | Lettura |
| Particelle | Vertici, area (in acri o ettari), perimetro e descrizione dei confini | Lettura |
| Una selezione | I punti indicati vengono selezionati sulla pianta, come se fossero stati scelti | Modifica |
| Nuovi punti di rilievo | Punti aggiunti con i numeri indicati, oppure i successivi liberi. Ogni chiamata è un passo annullabile | Modifica |
| Salvataggio | Il {{ui:Salva}} di CivilCraft | Salva |
| LandXML o DWG | Gli stessi file dei pulsanti {{ui:LandXML}} e {{ui:DWG}} | Esporta |
| Il sito in 3D | OpenUSD (.usdz, .usda o .usdc) del terreno, della superficie sistemata, dei piazzali e delle tubazioni, come la vista 3D lo esporta | Esporta |
| Piante e abaco delle piante | Piante trovate nell'elenco delle piante con qualsiasi nome, e i conteggi dell'abaco | Lettura |
| Piantumazione e sistemazione | Piante, un'aiuola o una siepe posizionate, oppure una piattaforma, un rilevato, una cunetta o un'area di sistemazione aggiunti, ciascuno con un passo annullabile, con il suo sterro e riporto | Modifica |
| Verifica dell'irrigazione | Portata di ogni zona, pressione necessaria alla sua valvola e all'alimentazione, prevalenza nel caso peggiore, tempi di funzionamento, problemi e distinta base, come ausilio al calcolo che un progettista dell'irrigazione verifica | Lettura |

Lavora con il sito aperto. In Studio può anche salvare ed esportare in cartelle scelte (vedi sotto); senza una cartella i suoi file vengono scaricati come con i pulsanti.

## Attivarlo

Gli assistenti raggiungono CivilCraft tramite CadCraft Studio sul computer; il browser semplice non ha accesso.

1. Aprire {{ui:Impostazioni}} e scegliere la scheda **CivilCraft**.
2. Sotto **Assistenti**, spuntare **Consenti agli assistenti IA e agli script di usare CivilCraft**.
3. **Lettura** è già spuntata. Spuntare **Modifica**, **Salva** o **Esporta** solo quando l'assistente ne ha bisogno.
4. Per consentirgli di salvare ed esportare in una cartella, scegliere {{ui:Aggiungi una cartella…}} sotto **Cartelle utilizzabili** e selezionare la cartella nella finestra di Studio. {{ui:Rimuovi}} la toglie subito; ogni altro percorso viene rifiutato.
5. Collegare l'assistente in Studio (Studio mostra l'indirizzo e le impostazioni da incollare in esso).

## Mentre un assistente è collegato

Una nota in cima al pannello destro dice quale assistente è collegato e cosa può fare. Fare clic su {{ui:Disconnetti}} per terminare subito la sua sessione; dovrà ricollegarsi per continuare.

**Attività**, sotto **Assistenti** nelle Impostazioni, elenca ogni chiamata fatta dall'assistente, dalla più recente, con l'indicazione se ha funzionato.

:::tip
Chiedere con parole semplici, per esempio "qual è la quota del terreno ogni 50 piedi lungo Main Street?", "quanto sterro e riporto servono ai piazzali?" oppure "aggiungi un punto di controllo a queste coordinate". L'assistente legge il sito e risponde, oppure apporta la modifica come un unico passo annullabile.
:::

## Senza aprire CivilCraft

Il server file di CadCraft per gli assistenti (`npx @getcadcraft/mcp`) e la riga di comando `cadcraft` aprono i progetti CivilCraft salvati (`.civilcraft`, oppure un più vecchio `.civilcraft.json`) e i file di punti con il codice di CivilCraft stesso, senza finestra: gli stessi strumenti di lettura, l'aggiunta di punti, il salvataggio del progetto, LandXML e il sito in 3D come OpenUSD. `cadcraft convert site.civilcraft.json site.xml` scrive LandXML dalla riga di comando. Per aprire LandXML, esportare il DWG e usare gli strumenti dell'area di lavoro Paesaggio serve ancora la finestra di CivilCraft.

## Disattivarlo

Deselezionare **Consenti agli assistenti IA e agli script di usare CivilCraft**. Ogni assistente viene disconnesso subito, e l'impostazione viene mantenuta per la volta successiva.

## Iniziare da ciò che può fare, e i lavori lunghi

Prima di cominciare, un assistente collegato tramite Studio può chiedere una panoramica: quali app sono aperte e accettano assistenti, cosa è stato consentito in ciascuna, cosa possono leggere, modificare, salvare o esportare gli strumenti di ogni app (una riga per ciascuno), quali servono solo a verificare, le unità usate dall'app, i flussi di lavoro pronti che la accompagnano e quali strumenti vanno insieme (per esempio: provare una modifica con un'anteprima, poi eseguire una verifica). Viene composta da ciò che le app e gli add-on consentiti offrono in quel momento, quindi non è mai obsoleta.

L'assistente sente anche quando questo elenco cambia. Quando si apre un'app, si attivano o disattivano gli assistenti, si cambia ciò che è consentito, o si consentono o revocano gli strumenti di un add-on, un assistente collegato con il comando di connessione di Studio ne è informato entro pochi secondi e chiede da sé il nuovo elenco. Quello che si collega con indirizzo e token vede la modifica alla richiesta successiva.

I lavori lunghi dicono a che punto sono e possono essere interrotti. Quando un assistente smette di attendere una chiamata lunga, anche Studio smette di attendere e dice all'app di fermarsi. Una modifica già in corso viene completata, mai lasciata a metà, quindi resta un unico passo annullabile. Le note di avanzamento arrivano agli assistenti che usano il server a riga di comando; tramite Studio non ancora.

## Vedi anche

- [Ricette per assistenti IA](common:assistants-recipes): esempi svolti, ciascuno con gli strumenti che chiama.
- [Impostare un tracciato orizzontale](topic:alignment)
- [Costruire e rifinire la superficie](topic:build-surface)
- [Selezionare, copiare e incollare punti di rilievo](topic:copy-paste-points)
- [Impostazioni di CivilCraft](topic:settings)
