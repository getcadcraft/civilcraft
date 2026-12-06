---
title: "Editar um ponto de levantamento"
summary: "Altere o número, as coordenadas, a elevação ou a descrição de um ponto, ou arraste-o para um novo lugar na planta."
keywords: "editar ponto, mover ponto, alterar elevação, renumerar, número do ponto, descrição, arrastar, norte, leste, fixar um ponto, tiro errado"
from: 235d8727
---

Um tiro errado, uma altura de baliza errada, uma descrição digitada errada: corrija o ponto, e a superfície acompanha.

## Alterar os valores de um ponto

1. Com {{ui:Selecionar}}, clique no ponto na planta. As **Propriedades** mostram o seu número, leste, norte, elevação e descrição em caixas.
2. Digite o novo valor e pressione {{key:Enter}} (ou clique fora). Deixe **Elevação** vazia para um ponto sem elevação.
3. A superfície, as curvas e tudo o que é construído sobre elas são atualizados de imediato.

Cada mudança é um passo: {{key:Mod+Z}} a desfaz e {{key:Mod+Y}} a refaz. Um valor que o CivilCraft não consegue usar (um número que outro ponto já tem, letras em uma coordenada) é recusado: a caixa fica com contorno e a barra de status diz o motivo.

**Segunda leitura** é um número opcional para o ponto (usado apenas pelo método de contorno Cokrigagem, veja [Curvas de nível](topic:contours)). Digite um, ou deixe a caixa vazia para não ter nenhum. Um ponto feito a partir de um bloco ou lido de uma coluna também pode ter um.

Um novo código de descrição cria um novo grupo de pontos, como uma importação faz (veja [Construir uma superfície](topic:build-surface)).

## Mover um ponto na planta

1. Selecione o ponto (ele recebe um anel).
2. Arraste o anel. A barra de status mostra o leste e o norte para onde ele irá.
3. Solte para mover; a sua elevação permanece. Pressione {{key:Esc}} antes de soltar para devolvê-lo à posição anterior.

## As linhas de quebra acompanham o ponto

Uma linha de quebra desenhada com a ferramenta {{ui:Linha de quebra}} copia os pontos por onde ela passa. Quando você move um ponto ou altera a sua elevação, os vértices da linha de quebra sobre ele se movem junto, no mesmo passo. Grupos de linhas de quebra formados a partir de descrições são sempre reconstruídos a partir dos pontos.

:::note
Uma superfície lida de um arquivo LandXML mantém os seus próprios triângulos: as edições de pontos só a alteram depois de {{ui:Reconstruir a superfície a partir dos pontos}}.
:::

## Pontos de projeto

Um ponto de projeto é um ponto que você posiciona sozinho, não um lido de um arquivo de levantamento. Abra a guia **Geometria** (na disposição de barra de ferramentas: **Superfície**, **Mais**), escolha **Ponto de projeto** e clique na planta: o clique faz snap em pontos de levantamento e de projeto, em vértices e arestas de linhas de feição, e em cantos de plataformas ou alinhamentos (segure {{key:Alt}} para não fazer snap). A sua elevação é a digitada na barra; senão, a do que foi encaixado (a elevação da linha de feição ali, ou a do próprio ponto); senão, a do terreno natural. O número é o próximo livre, ou o próximo dentro do intervalo de projeto que você digitar na barra (por exemplo, 5000 a 5099). Cada clique é um passo de desfazer.

Os pontos de projeto são desenhados como losangos vermelhos com o seu número, elevação e descrição. São editados, movidos, excluídos, selecionados, adicionados a um terreno, encaixados por snap, locados e exportados exatamente como os pontos de levantamento, e são salvos no arquivo do projeto (uma versão mais antiga os lê como pontos de levantamento). Nunca são usados para construir o terreno natural.

## Grupos de pontos

**Superfície**, **Mais**, **Grupos de pontos...** mantém grupos nomeados de pontos para relatórios, exportações e edições em lote. Um grupo é feito por regras (o código de descrição com `*` e `?`, a descrição inteira, números de ponto como `1-100, 205`, levantamento ou projeto, uma faixa de elevação) mais listas de pontos a incluir ou excluir. Os grupos acompanham os pontos quando eles mudam. A partir de um grupo você pode mostrar ou ocultar os seus pontos na planta, selecionar os seus membros, editá-los em conjunto (definir, acrescentar ou substituir texto na descrição, elevar ou rebaixar a elevação), abrir uma tabela de relatório, baixá-la como CSV, exportar os pontos como PNEZD ou adicioná-los a um terreno. Os grupos automáticos por chave de descrição funcionam como antes.

## Guia Geometria, botões Escolher e botões de pontos

Na faixa de opções, a guia **Geometria** tem as ferramentas com que toda disciplina começa: **Pontos** (Ponto de projeto, Grupos de pontos), **Alinhamentos**, **Perfis**, **Seções** e **Importar e exportar** (LandXML, Importar dados GIS, Exportar dados GIS). Os pontos nem sempre fazem parte de uma superfície: marcos de propriedade, marcadores de faixa de domínio, pontos de controle de levantamento, pontos as-built, marcas de nível d'água máximo e pontos de projeto temporários ficam todos aqui.

Selecione um ponto e as suas Propriedades mostram um botão **Escolher** ao lado de **Leste**, **Norte** e **Elevação**. Pressione-o e depois clique na planta. O clique faz snap (segure {{key:Alt}} para não fazer snap). Leste e Norte assumem o lugar encaixado. A elevação assume a elevação do que você encaixou (um ponto de levantamento, um vértice ou canto, ou uma linha naquele lugar), senão o terreno ali; a linha de status diz qual. Cada escolha é um passo de desfazer.

Arrastar um ponto na planta também faz snap, em pontos, vértices, cantos e linhas, mas nunca no próprio ponto.

Sob os campos há uma fileira de botões para os atalhos de pontos: adicionar pontos à seleção, remover pontos dela, seleção por caixa, copiar, duplicar, excluir e limpar seleção. Adicionar, remover e seleção por caixa ficam ativos até você pressionar o botão de novo ou pressionar {{key:Esc}}; enquanto um deles está ativo, um clique simples (ou um arraste simples para a caixa) faz o que {{key:Shift}}+clique e {{key:Shift}}+arraste fazem. Os atalhos continuam funcionando depois que você clicou na planta: {{key:Shift}}+clique, {{key:Shift}}+arraste uma caixa, {{key:Mod+C}}, {{key:Mod+D}} (as cópias seguem o ponteiro até você clicar para colocá-las), {{key:Delete}} e {{key:Esc}}.
