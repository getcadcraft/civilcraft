---
title: "Importar pontos de levantamento"
summary: "Abra um arquivo de pontos CSV ou de texto, confira a ordem das colunas na caixa Importar pontos, corrija as linhas que não podem ser lidas e separe os pontos em grupos."
keywords: "importar pontos, csv, txt, pnezd, penzd, arquivo de pontos, levantamento, pontos de cogo, grupos de pontos, colunas, norte leste"
from: 96460ef8
---

Um arquivo de pontos é um arquivo de texto com um ponto por linha: número do ponto, norte, leste, elevação e descrição, em alguma ordem, separados por vírgulas, tabulações, ponto e vírgula ou espaços. O CivilCraft o lê no navegador e constrói uma superfície a partir dele de imediato.

## Antes de começar

- Saiba a ordem das colunas do arquivo, se puder (PNEZD e PENZD parecem iguais para um computador).
- Saiba as suas unidades. O CivilCraft não converte: defina **Unidades** no painel à esquerda para combinar com o arquivo (veja [Unidades, estacas e formatos de número](topic:units-and-stations)).
- As coordenadas podem ser grandes (norte e leste de sistema de coordenadas estadual na casa dos milhões são aceitáveis).

## Importar o arquivo

1. Clique em {{ui:Abrir}} na barra de ferramentas, ou pressione {{key:Mod+O}}, e escolha o arquivo. Você também pode arrastá-lo para a planta.
   A caixa **Importar pontos** abre com o nome do arquivo, uma lista de **Colunas** definida para {{ui:Detectar}}, uma linha de resumo e os primeiros seis pontos.
2. Leia a linha de resumo. Ela diz quantos pontos foram lidos, em qual ordem de colunas, como essa ordem foi encontrada e o que separa as colunas. As três formas de encontrar a ordem são:
   - "da linha de cabeçalho": a primeira linha nomeia as suas colunas (Ponto, Norte, Leste, Elevação, Descrição, ou X, Y, Z …). É a mais segura.
   - "como escolhido": você escolheu uma ordem em **Colunas**.
   - "adivinhada pelo número de colunas e pela sua configuração de linhas de pontos (PNEZD), confira se norte e leste não estão trocados": não havia um cabeçalho utilizável. Se os seus arquivos costumam ter o leste primeiro, defina **Linhas de pontos** como P, E, N, Z, D em [Configurações do CivilCraft](topic:settings).
3. Confira a tabela de visualização. As suas colunas são sempre **Ponto**, **Norte**, **Leste**, **Elevação**, **Descrição**, qualquer que seja a ordem do arquivo. Norte e leste de um sítio real costumam ter tamanhos claramente diferentes: se parecerem trocados, a adivinhação errou.
4. Se a ordem estiver errada, escolha a certa em **Colunas** (por exemplo {{ui:PENZD — ponto, leste, norte, elevação, descrição}}). O resumo e a visualização são atualizados de imediato.
5. Olhe abaixo da visualização para **Linhas não lidas**. Cada linha informa o número da linha no arquivo, o motivo e o início da linha. Veja [Linhas que não são lidas](topic:import-points#rows-that-are-not-read).
6. Clique em {{ui:Importar}}.
   Os pontos aparecem na planta, a vista dá zoom até eles e a superfície é construída. A barra de status diz, por exemplo, "276 pontos importados de site.csv; superfície: 546 triângulos."

Se o projeto ainda não tinha nome, ele assume o nome do arquivo.

## Dar uma segunda leitura aos pontos

Se o arquivo tem uma coluna depois das colunas de ponto que guarda outro número medido em cada ponto (uma profundidade, uma espessura, um nível), a caixa mostra **Segunda leitura (para cokrigagem)** em **Colunas**. Ela começa em {{ui:Nenhuma}}: nada é adivinhado. Escolha a coluna (nomeada pela primeira linha do arquivo, quando ele tem uma) e o resumo acrescenta quantos pontos têm uma leitura e quantos não tiveram nenhuma que seja um número (uma célula vazia ou uma palavra). A leitura é mantida em cada ponto e usada apenas pelo método de contorno **Cokrigagem** ([Curvas de nível](topic:contours)). Coloque a coluna depois da descrição, separada por vírgulas, tabulações ou ponto e vírgula; com espaços entre as colunas, a descrição deve ser uma palavra só.

## Conferir os grupos

Cada ponto pertence a um grupo nomeado pela **primeira palavra da sua descrição**, em maiúsculas: "GRD", "FL 12" e "fl" são os grupos GRD, FL e FL. Pontos sem descrição vão para "(sem descrição)".

1. Olhe a tabela sob **Pontos** no painel à esquerda: grupo, número de pontos e uma escolha de **Superfície**.
2. Cada grupo começa como {{ui:Pontos}}. Mude linhas de fluxo, bordas de pavimento, topos e pés de talude, cristas e linhas codificadas semelhantes para {{ui:Linha de quebra}}. Defina como {{ui:Deixado de fora}} os grupos que não devem moldar o terreno (pontos de controle, copas de árvores, postes de utilidade medidos no topo).
3. Clique em um ponto na planta (com {{ui:Selecionar}}) para ver o seu número, coordenadas, elevação, descrição e grupo no painel da direita.

:::warning
Um grupo de linhas de quebra une **todos** os seus pontos em **uma** linha, na ordem dos números dos pontos. Isso funciona quando cada linha codificada foi medida em ordem com o seu próprio código. Duas linhas de fluxo separadas, ambas codificadas "FL", viram uma linha em zigue-zague entre elas. Se os seus códigos são compartilhados, use a ferramenta {{ui:Linha de quebra}} para clicar nos pontos de cada linha (veja [Construir e refinar a superfície](topic:build-surface)).
:::

## Linhas que não são lidas

| Motivo exibido | O que significa | O que fazer |
|---|---|---|
| "norte ou leste não é um número" | Uma coluna de coordenadas tem texto | Confira a ordem das colunas, ou uma linha de texto solta no meio do arquivo |
| "elevação não é um número" | A coluna de elevação tem texto | Ordem de colunas errada, ou uma descrição na coluna de elevação |
| "sem número de ponto" | A coluna de ponto está vazia | Numere o ponto, ou escolha uma ordem sem P (NEZD, NEZ …): os pontos são então numerados 1, 2, 3 … |
| "o ponto 12 aparece duas vezes (o primeiro é mantido)" | Duas linhas compartilham um número | Renumere uma delas no arquivo, se ambas forem medições reais |
| "3 colunas, esperava 5 (PNEZD)" | A linha está incompleta | Uma linha quebrada, ou a ordem de colunas errada |

Um ponto com elevação vazia é mantido, mas não é usado na superfície. Os dados de **Pontos** mostram quantos pontos têm uma elevação.

Linhas que começam com `#`, `;` ou `//` são comentários e são puladas. Linhas em branco são puladas.

## Substituir ou acrescentar pontos

Importar de novo **substitui** todos os pontos; não os acrescenta. Os seus alinhamentos, plataformas, tubos, linhas de quebra desenhadas e limite permanecem. O histórico de desfazer é limpo, então salve o projeto primeiro se você puder querer os pontos antigos de volta. Para combinar dois arquivos, una-os em um editor de texto ou em uma planilha antes de importar (atenção a números de ponto repetidos).

Os pontos ainda não podem ser movidos, editados ou excluídos dentro do CivilCraft. Corrija-os no arquivo e importe de novo.

## Relacionados

- [Formatos de arquivo de pontos](topic:point-file-formats): cada ordem de colunas e como os cabeçalhos são reconhecidos.
- [Construir e refinar a superfície](topic:build-surface).
