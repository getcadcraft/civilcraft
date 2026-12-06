---
title: "Ler curvas de nível, elevações e declividades"
summary: "Defina a equidistância e as curvas mestras, mostre faixas de elevação, setas de declividade e triângulos, e leia as elevações do terreno sob o ponteiro."
keywords: "curvas de nível, equidistância, curvas mestras, rótulos, faixas de elevação, setas de declividade, triângulos, elevação pontual, análise de superfície, análise de elevação, análise de declividade"
from: 41170ae7
---

A superfície é mostrada com curvas de nível assim que existe. Tudo o que está neste tópico é definido em **Exibição** no painel à esquerda. As configurações de exibição mudam apenas o que você vê (e o que você exporta); elas não são passos de desfazer.

## Definir a equidistância

1. Em **Exibição**, escolha um valor em **Curvas de nível a cada**.
   - Em pés: 0.25, 0.5, 1, 2, 5, 10 ou 20 ft.
   - Em metros: 0.1, 0.25, 0.5, 1, 2, 5 ou 10 m.
2. Escolha **Curva mestra a cada**: a 2ª, a 4ª, a 5ª ou a 10ª curva.
   As curvas mestras são desenhadas mais grossas e rotuladas com a sua elevação. Elas caem em múltiplos inteiros do espaçamento da curva mestra (com curvas de 1 ft e uma curva mestra a cada 5: 245, 250, 255 …).
3. Desligue {{ui:Rótulos das curvas de nível}} se os rótulos lotarem uma planta pequena.

Um projeto novo começa com 1 unidade, e cada 5ª curva é mestra. As curvas se dobram nas linhas de quebra; se cortam em linha reta um talvegue ou uma crista, essa linha ainda não é uma linha de quebra (veja [Construir e refinar a superfície](topic:build-surface)).

:::note
As curvas só são desenhadas quando há no máximo 2.000 níveis entre o ponto mais baixo e o mais alto. Em um terreno com muito relevo e um intervalo muito pequeno, a planta não mostra curva nenhuma: escolha um intervalo maior.
:::

## Suavizar as curvas

As curvas são traçadas como trechos retos, um através de cada triângulo da superfície, então fazem uma pequena quina em cada aresta de triângulo. **Suavização das curvas** em **Exibição** arredonda essas quinas:

- **Nenhuma (trechos retos)**: as linhas traçadas como estão. É o que mostra um desenho novo ou antigo.
- **Leve**: quinas um pouco arredondadas. Uma linha nunca se move mais de 10% do caminho em direção à próxima curva, e nunca se afasta do seu trecho reto por mais de um sexto do comprimento desse trecho.
- **Forte**: uma curva fluida. Uma linha nunca se move mais de 25% do caminho em direção à próxima curva, e nunca se afasta do seu trecho reto por mais de um terço do comprimento desse trecho.

Com qualquer uma das opções, uma curva suavizada ainda cruza cada aresta de triângulo no mesmo ponto que a traçada, permanece dentro do triângulo que cada trecho cruza e, assim, nunca cruza nem toca outra curva. Onde uma curva cruza uma linha de quebra ou o limite, ela mantém a sua quina viva. As linhas suavizadas são as que são plotadas e exportadas (DXF, DWG, PDF, GIS e 3D), com mais vértices do que as linhas traçadas.

A suavização muda apenas as linhas desenhadas. Elevações, volumes, perfis e seções continuam sendo lidos da própria superfície. Uma curva que passa exatamente por pontos de levantamento (um ponto a 250.00 na curva 250) mantém uma pequena quina em cada um desses pontos.

## Como é feita a superfície por trás das curvas

As curvas seguem a superfície, e a superfície segue o **Método de contorno** em **Superfície** no painel à esquerda. O padrão, **Triangulação com interpolação linear**, une os seus pontos em triângulos e mantém cada ponto e cada linha de quebra exatamente. Os outros métodos primeiro ajustam uma grade regular aos pontos (krigagem, curvatura mínima, vizinho natural, inverso da distância e outros), o que dá curvas mais arredondadas entre os pontos, mas não passa exatamente por cada ponto; o relatório da superfície em **Superfície** diz a que distância o resultado fica dos seus pontos.

**ABOS (aproximação baseada em suavização)** é um dos métodos em grade. Tem duas configurações próprias: **Suavidade** (0.5 para começar; quanto menor, mais suave) e **Precisão** (1 para começar: a superfície é trazida para dentro de 1% da faixa de altura do terreno nos seus pontos; digite um número menor para um ajuste mais próximo). Se ele não conseguir atingir a precisão na grade que tem, o relatório da superfície informa isso: digite um **Espaçamento da grade** menor.

**Cokrigagem (a altura auxiliada por uma segunda leitura)** também é um método em grade. É para terrenos com um segundo número medido em alguns dos pontos (uma profundidade, uma espessura, um nível) que acompanha a altura: ao adicionar pontos dos blocos de um desenho, você pode manter um atributo do bloco como a **Segunda leitura** do ponto (veja [Abrir um desenho DWG ou DXF](topic:open-dwg-dxf)). Um ponto pode ter uma segunda leitura sem nenhuma altura; esse ponto só ajuda a estimativa e nunca é um ponto de terreno. O método usa uma estrutura esférica para as alturas, para a segunda leitura e para a forma como as duas variam juntas, e fornece a correlação cruzada no relatório da superfície e o número de pontos que têm uma segunda leitura. Ele precisa de uma segunda leitura em pelo menos 8 pontos e de pelo menos 8 desses com uma altura; com menos, ou nenhum, é krigagem, e o relatório da superfície diz isso. Um ponto recebe uma segunda leitura de um atributo de bloco (veja acima), de uma coluna do arquivo que você importa ([Importar uma lista de pontos](topic:import-points#give-points-a-second-reading)), ou digitada na caixa **Segunda leitura** em **Propriedades** ([Editar pontos](topic:edit-points#change-a-points-values)); pontos de um arquivo de levantamento sem essa coluna, de uma nuvem ou feitos por uma ferramenta de projeto não têm nenhuma. Se a segunda leitura não acompanha a altura, a cokrigagem não é melhor que a krigagem e pode ser um pouco pior: compare o RMS no relatório da superfície.

## Construir uma área com método próprio

Um método para o terreno inteiro é o ponto de partida. Para construir parte do terreno de outra forma (krigagem em uma lagoa, inverso da distância numa encosta), desenhe ou escolha um contorno fechado; depois, em **Propriedades**, com nada selecionado, abra **Mesclar e recortar** e clique em {{ui:Adicionar uma área de terreno}}. Escolha a **Forma**, e em **Método do terreno dentro** o método dessa área, além da **Potência** ou da **Suavidade** e da **Precisão** próprias, quando o método as tiver (veja [Mesclar e recortar](topic:merge-and-clip#build-the-ground-inside-a-shape-a-different-way)).

A superfície é construída com o método do terreno inteiro em toda parte e de novo com o método da área; dentro da borda da área, os dois se misturam ao longo de dois passos da grade, então não há degrau na superfície na borda. O espaçamento da grade é o da superfície inteira. O relatório da superfície tem uma linha para cada área, dizendo o método que ela usou. O padrão, {{ui:O mesmo da superfície inteira}}, constrói a área como o resto.

## Ler uma elevação em qualquer lugar

Mova o ponteiro sobre a planta. A barra de status mostra:

- **E** e **N** sob o ponteiro
- **Terreno** e a elevação do terreno natural ali, interpolada no triângulo sob o ponteiro
- **Terraplenado** e a elevação proposta, onde uma plataforma ou um corredor mudou o terreno
- "Fora da superfície", fora da superfície

Para ler um ponto de levantamento com exatidão, escolha {{ui:Selecionar}} e clique no ponto: o painel da direita mostra o seu número, leste, norte, elevação, descrição e grupo.

## Mostrar faixas de elevação

1. Marque {{ui:Faixas de elevação}}.
   A superfície é preenchida com cor do mais baixo (verde-azulado) ao mais alto (ocre-marrom). Uma legenda sob as caixas de seleção lista a faixa de elevação de cada banda.
2. Escolha quantas faixas em **Faixas**: 5, 8, 10 ou 12. As faixas dividem a amplitude do mais baixo ao mais alto em passos iguais.

As faixas servem apenas para visualização. Não são exportadas para DXF nem plotadas em PDF.

## Mostrar setas de declividade

Marque {{ui:Setas de declividade}}. Uma seta curta em cada triângulo grande o bastante para contê-la aponta morro abaixo. Triângulos planos não recebem seta. As setas servem para uma verificação rápida da direção do escoamento; o valor da declividade em si ainda não é rotulado.

## Mostrar triângulos, pontos e arestas

- {{ui:Triângulos}} desenha as arestas do TIN. Ligue para verificar como a superfície conecta os pontos, especialmente ao longo das linhas de quebra e na borda externa.
- {{ui:Pontos}} desenha cada ponto de levantamento; {{ui:Rótulos dos pontos}} acrescenta o seu número, a sua elevação e a sua descrição (ou menos: veja **Rótulos dos pontos** em [Configurações do CivilCraft](topic:settings)).
- {{ui:Linhas de quebra}} desenha as linhas de quebra (e o limite) em laranja.
- {{ui:Borda da superfície}} desenha o contorno da superfície.

## Existente ou proposto

Quando uma plataforma ou um corredor terraplena sem problemas, **Superfície** em **Exibição** oferece {{ui:Projetado (terraplenado)}}. As curvas, as faixas e as setas então mostram a superfície terraplenada, para que você veja o terreno novo e o pé de talude ao redor. Volte para {{ui:Terreno natural}} para ver o levantamento.

## O que é exportado

A saída em DXF e PDF segue estas configurações: o que você desligou não é gravado, e as curvas são as da superfície mostrada. As faixas de elevação nunca são exportadas.
