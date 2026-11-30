---
title: Editar um ponto de levantamento
summary: Altere o número, as coordenadas, a cota ou a descrição de um ponto, ou arraste-o para um novo lugar na planta.
keywords: editar ponto, mover ponto, alterar cota, renumerar, número do ponto, descrição, arrastar, norte, leste, fixar um ponto, erro
from: 73559487
---

Um tiro de levantamento com erro, uma altura de baliza errada, uma descrição digitada errada: corrija o único ponto, e a superfície acompanha.

## Alterar os valores de um ponto

1. Com {{ui:Selecionar}}, clique no ponto na planta. **Propriedades** mostra seu número, leste, norte, cota e descrição em caixas.
2. Digite o novo valor e pressione {{key:Enter}} (ou clique fora). Deixe **Cota** vazia para um ponto sem cota.
3. A superfície, as curvas de nível e tudo o que é construído sobre elas são atualizados de imediato.

Cada alteração é uma etapa: {{key:Mod+Z}} a desfaz e {{key:Mod+Y}} a refaz. Um valor que o CivilCraft não consegue usar (um número que outro ponto já tem, letras em uma coordenada) é recusado: a caixa fica destacada e a barra de status diz o motivo.

Um novo código de descrição cria um novo grupo de pontos, como faz uma importação (veja [Construir uma superfície](topic:build-surface)).

## Mover um ponto na planta

1. Selecione o ponto (ele recebe um anel).
2. Arraste o anel. A barra de status mostra a leste e a norte para onde ele irá.
3. Solte para movê-lo; a cota permanece. Pressione {{key:Esc}} antes de soltar para devolvê-lo.

## As linhas de quebra acompanham o ponto

Uma linha de quebra desenhada com a ferramenta {{ui:Linha de quebra}} copia os pontos por onde passa. Quando você move um ponto ou altera sua cota, os vértices da linha de quebra sobre ele se movem com ele, na mesma etapa. Grupos de linhas de quebra feitos a partir de descrições são sempre reconstruídos a partir dos pontos.

:::note
Uma superfície lida de um arquivo LandXML mantém seus próprios triângulos: as edições de pontos só a alteram depois de {{ui:Reconstruir a superfície a partir dos pontos}}.
:::

## Pontos de projeto

Um ponto de projeto é um ponto que você posiciona, e não um lido de um arquivo de levantamento. Abra **Superfície**, **Mais**, **Ponto de projeto** e clique na planta: o clique se prende aos pontos de levantamento e de projeto, aos vértices e às arestas das linhas de feição e aos cantos de plataformas ou alinhamentos (segure {{key:Alt}} para não usar snap). Sua cota é a que você digitar na barra; senão a do snap (a cota da linha de feição ali, ou a do próprio ponto); senão a do terreno natural. O número é o próximo livre, ou o próximo dentro da faixa de projeto que você digitar na barra (por exemplo 5000 a 5099). Cada clique é uma etapa de desfazer.

Pontos de projeto são desenhados como losangos vermelhos com seu número, cota e descrição. São editados, movidos, excluídos, selecionados, adicionados a um terreno, encaixados, locados e exportados exatamente como os pontos de levantamento, e são salvos no arquivo do projeto (uma versão anterior os lê como pontos de levantamento). Nunca são usados para construir o terreno natural.

## Grupos de pontos

**Superfície**, **Mais**, **Grupos de pontos...** mantém grupos nomeados de pontos para relatórios, exportações e edições em lote. Um grupo é formado por regras (o código de descrição com `*` e `?`, a descrição inteira, números de pontos como `1-100, 205`, levantamento ou projeto, uma faixa de cotas) mais listas de pontos a incluir ou excluir. Os grupos acompanham os pontos à medida que mudam. A partir de um grupo você pode mostrar ou ocultar seus pontos na planta, selecionar seus membros, editá-los em conjunto (definir, acrescentar ou substituir texto na descrição, elevar ou rebaixar a cota), abrir uma tabela de relatório, baixá-la como CSV, exportar os pontos como PNEZD ou adicioná-los a um terreno. Os grupos automáticos por chave de descrição funcionam como antes.
