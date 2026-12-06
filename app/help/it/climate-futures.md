---
title: "Scenari climatici: piene, calore e incendi nel 2050 e nel 2080"
summary: In Dall'indirizzo al sito, alzare il livello di piena del sito per un clima futuro, valutare l'esposizione agli incendi e trasformare un file meteo, presente accanto a futuro, da un pacchetto di dati climatici (SSP2-4.5 e SSP5-8.5, 2050 e 2080).
keywords: clima, cambiamento climatico, futuro, 2050, 2080, ssp, cmip6, scenario, livello del mare, piena, quota di piena di base, bfe, fema, calore, file meteo, epw, morphing, incendio, incendio boschivo
from: 29994800
---

I dati climatici provengono da un **pacchetto di dati**, non dall'app. Attivare l'add-on {{ui:Scenari climatici}} in Impostazioni › {{ui:Add-on}}, oppure caricare un proprio file di pacchetto nel blocco {{ui:Scenario climatico}}.

:::warning
Il pacchetto fornito con l'add-on è un **campione**: tre luoghi (Denver, Miami, Johannesburg), un modello climatico, cinque anni in ogni periodo di 20 anni. Serve a provare gli strumenti, **non per la progettazione**. Un pacchetto completo si costruisce con `tools/climate/build-pack.mjs` dai dati NEX-GDDP-CMIP6 della NASA.
:::

## Dove si trova

Superficie › Altro › Dall'indirizzo al sito (in una barra multifunzione: la scheda {{ui:Sito}}, sotto la freccia del gruppo {{ui:Progettazione del sito}}). Impostare il punto, aggiungere i livelli (un livello di esondazione FEMA fornisce la quota di piena di base) e premere il pulsante che legge il sito. Sotto le righe del sito c'è il blocco {{ui:Scenario climatico}}: scegliere uno **Scenario** (SSP2-4.5 o SSP5-8.5) e un **Anno** (2050 = 2041-2060, 2080 = 2071-2090, entrambi rispetto a 1995-2014). Si usa il luogo del pacchetto più vicino al punto, oppure quello scelto; se il punto è lontano da tutti i luoghi, si usano le variazioni medie globali e il pannello lo dice.

## Quota di progetto per le piene

Il livello attuale è la quota di piena di base della FEMA quando il livello di esondazione ne aveva una (piedi, NAVD 88); altrimenti digitare una propria. Scegliere il tipo di piena (costiera, fluviale o da pioggia intensa, oppure entrambe), l'altezza di piena nel sito per la parte dovuta alla pioggia e un franco di sicurezza, se lo si vuole. {{ui:Alza il livello di piena}} mostra affiancati il livello attuale e quello futuro, le parti dovute al livello del mare e alla pioggia, e le ipotesi: tutto l'innalzamento del mare si aggiunge a un livello costiero; la portata fluviale cresce in proporzione uno a uno con la pioggia del giorno più piovoso, e l'altezza segue la portata elevata alla potenza 0.6 (Manning, canale largo); le parti si sommano.

:::warning
Una verifica della variazione, non uno studio di piena. Il livello di progetto della piena è competenza dell'autorità o del proprio ingegnere.
:::

## Esposizione agli incendi (solo verifica)

La vegetazione più vicina, la pendenza in salita da essa e la distanza danno una fascia da molto bassa a estrema, attuale e futura (quella futura moltiplica per la variazione dell'indice meteo-incendio del pacchetto). **Solo verifica:** una scala relativa propria, per capire se un sito richiede una vera valutazione del rischio di incendio; non è una classificazione normativa.

## Calore: un file meteo futuro

Scegliere un file `.epw` attuale e {{ui:Crea il file meteo futuro}}: viene trasformato con il metodo pubblicato di spostamento e allungamento (Belcher, Hacker e Powell 2005) e il calore viene confrontato (temperatura media e massima, temperature di progetto, ore sopra 30 °C e 35 °C, gradi-giorno). {{ui:Salva il file meteo futuro}} lo salva per il pannello Ambiente, per la verifica energetica di BimCraft o per i propri strumenti.

## Da dove vengono i numeri

NASA NEX-GDDP-CMIP6 (uscite di modelli CMIP6 ridotte di scala, CC BY 4.0 per modello) per temperatura, umidità, insolazione, pioggia e meteo-incendio; la media globale IPCC AR6 per l'innalzamento del livello del mare, salvo che il pacchetto riporti dati locali. Il pannello mostra la fonte, la licenza e la data del pacchetto.
