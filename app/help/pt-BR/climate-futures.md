---
title: "Clima futuro: inundação, calor e incêndio florestal em 2050 e 2080"
summary: "Em Endereço para terreno, eleve o nível de inundação do terreno para um clima futuro, avalie a exposição a incêndio florestal e transforme um arquivo meteorológico, apresentando o futuro ao lado do presente, a partir de um pacote de dados climáticos (SSP2-4.5 e SSP5-8.5, 2050 e 2080)."
keywords: "clima, mudança climática, futuro, 2050, 2080, ssp, cmip6, cenário, nível do mar, inundação, elevação de inundação de base, bfe, fema, calor, arquivo meteorológico, epw, morph, incêndio florestal, queimada"
from: 29994800
---

Os números do clima vêm de um **pacote de dados**, não do aplicativo. Ative o complemento {{ui:Clima futuro}} em Configurações › Complementos, ou carregue um arquivo de pacote próprio no bloco {{ui:Clima futuro}}.

:::warning
O pacote que vem com o complemento é uma **amostra**: três locais (Denver, Miami, Joanesburgo), um modelo climático, cinco anos em cada período de 20 anos. Ele serve para testar as ferramentas, **não para projeto**. Um pacote completo é montado com `tools/climate/build-pack.mjs` a partir dos dados NEX-GDDP-CMIP6 da NASA.
:::

## Onde fica

Superfície › Mais › Endereço para terreno (na faixa de opções: a guia {{ui:Implantação}}, sob a seta do grupo {{ui:Projeto do terreno}}). Defina o ponto, adicione as camadas (uma camada de inundação da FEMA fornece a elevação de inundação de base) e pressione o botão que lê o terreno. Abaixo das linhas do terreno fica o bloco {{ui:Clima futuro}}: escolha um **Cenário** (SSP2-4.5 ou SSP5-8.5) e um **Ano** (2050 = 2041-2060, 2080 = 2071-2090, ambos em relação a 1995-2014). Usa-se o local do pacote mais próximo do ponto, ou o que você escolher; longe de todos os locais, usam-se as mudanças médias globais, e o painel informa isso.

## Nível de inundação de projeto

O nível atual é a elevação de inundação de base da FEMA quando a camada de inundação a tinha (pés, NAVD 88); caso contrário, digite o seu. Escolha o tipo de inundação (costeira, de rio ou de chuva forte, ou ambas), a profundidade da inundação no terreno para a parte da chuva, e uma folga, se quiser. {{ui:Elevar o nível de inundação}} mostra lado a lado o nível atual e o futuro, as partes do nível do mar e da chuva, e as premissas: toda a elevação do nível do mar é somada a um nível costeiro; a vazão de um rio sobe na mesma proporção da chuva do dia mais chuvoso, e a profundidade segue a vazão elevada a 0.6 (Manning, canal largo); as partes são somadas.

:::warning
Uma triagem da mudança, não um estudo de inundação. O nível de inundação de projeto é responsabilidade da autoridade ou do seu engenheiro.
:::

## Exposição a incêndio florestal (somente triagem)

A vegetação mais próxima, a inclinação até ela e a distância geram uma faixa de muito baixa a extrema, atual e futura (a futura multiplica pela variação do índice de condições meteorológicas de incêndio do pacote). **Somente triagem:** uma escala relativa nossa para saber se um terreno precisa de uma avaliação de incêndio florestal adequada; não é uma classificação normativa.

## Calor: um arquivo meteorológico futuro

Escolha um arquivo `.epw` do clima atual e {{ui:Gerar o arquivo meteorológico futuro}}: ele é transformado com o método publicado de deslocamento e esticamento (Belcher, Hacker e Powell 2005) e o calor é comparado (temperatura média e máxima, temperaturas de projeto, horas acima de 30 °C e 35 °C, graus-dia). {{ui:Salvar o arquivo meteorológico futuro}} o salva para o painel Ambiente, para a verificação de energia do BimCraft ou para as suas próprias ferramentas.

## De onde vêm os números

NASA NEX-GDDP-CMIP6 (saídas de modelos CMIP6 reduzidas em escala, CC BY 4.0 por modelo) para temperatura, umidade, insolação, chuva e condições meteorológicas de incêndio; a média global do IPCC AR6 para a elevação do nível do mar, a menos que o pacote traga números locais. O painel mostra a fonte, a licença e a data do pacote.
