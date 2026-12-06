---
title: "Instalar painéis solares no solo"
summary: "Posicione mesas solares montadas no solo dentro de um lote ou de uma plataforma, com as fileiras espaçadas para o terreno que cada uma realmente ocupa, deixe vazio o terreno íngreme, calcule a energia do ano e mostre as mesas na planta e em 3D."
keywords: "solar, fv, fotovoltaico, painel, montagem no solo, mesas, fileiras, espaçamento entre fileiras, sombra, terreno, declividade, estacas, produção, kWp, energia, horizonte"
from: 922eaa20
---

## O que você vai aprender

Como montar um campo de mesas solares em um sítio que não é plano, e o que os números significam. Abra-o em Superfície › Mais › Painéis solares (na faixa de opções: a guia {{ui:Implantação}}, sob a seta do grupo {{ui:Projeto do terreno}}).

## Montar as mesas

1. Escolha **Onde**: um lote ou uma plataforma do projeto, ou digite os cantos de uma área. Marque quaisquer plataformas ou lotes que devem ficar **vazios** (um edifício, uma lagoa).
2. Digite a **latitude e a longitude** do local. O sol depende delas; nada é adivinhado. Se o projeto tem um sistema de coordenadas, **Posicionar a partir do sistema de coordenadas** as preenche.
3. Defina a inclinação, a orientação (em branco é em direção ao equador), quantos módulos formam uma mesa, e a potência e o tamanho do módulo. Os números do módulo começam como valores genéricos e são rotulados assim; digite os seus.
4. Pressione **Montar as mesas**. A janela informa o número de mesas e de módulos, o tamanho em kWp e a distância de fileira a fileira.

Cada mesa é uma coluna na área, posicionada pela frente e recuada. Uma mesa só é posicionada onde o terreno sob ela está dentro do limite de declividade, dentro da área e do recuo, e onde as estacas de que ela precisa não são mais altas que o limite que você definiu. Os lugares que falham ficam vazios, e a janela diz quantos e por quê.

## As fileiras são espaçadas para o terreno

Em terreno plano, as fileiras ficam afastadas pela regra usual de não sombreamento: a sombra de uma fileira ao meio-dia do solstício de inverno não pode alcançar a borda inferior da fileira seguinte. Em uma encosta, o CivilCraft aplica a mesma regra ao terreno em que a próxima fileira realmente fica. Onde o terreno sobe atrás de uma mesa, as fileiras podem ficar mais juntas; onde ele desce, ficam mais afastadas. A janela mostra o espaçamento mais próximo, o mais distante e a média ao lado do espaçamento em terreno plano, para que você veja o que o relevo fez.

O plano de uma mesa é elevado sobre estacas até que cada amostra sob ele fique livre do terreno pela folga que você definiu. A estaca mais alta aparece no resultado.

## A energia do ano

**Energia do ano** calcula a luz sobre o plano inclinado para um dia representativo de cada mês, a temperatura da célula, as perdas digitadas, o sombreamento das mesas entre si e as colinas no horizonte que tomam o sol que escondem. O céu é um céu limpo, então a resposta é um limite superior; o tempo real rende menos. É uma estimativa de projeto preliminar, não um relatório de produção.

## Guardar

**Salvar no projeto** mantém as entradas e os números no arquivo do projeto; as mesas são recalculadas a partir do terreno quando o arquivo abre, então uma superfície alterada as move. Elas aparecem na planta e em 3D (Mostrar › Painéis solares). A lista de mesas baixa como CSV. Um passo de desfazer remove ou restaura uma instalação.

## Não construído ainda

Dados meteorológicos no lugar do céu limpo, mesas que acompanham o terreno na direção leste-oeste, rastreadores, e o projeto elétrico (strings, fiação, inversores) no CivilCraft. O painel Solar PV do BimCraft tem strings e o unifilar para telhados.
