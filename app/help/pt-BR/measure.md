---
title: Medir distâncias, áreas e inclinações
summary: Meça na planta clicando em pontos — o comprimento e o rumo de cada lado, o total acumulado, o comprimento ao longo do terreno, a inclinação, e a área e o perímetro de uma forma fechada — e entre dois pontos no perfil de uma linha de transmissão.
keywords: medir, medição, distância, comprimento, área, perímetro, rumo, inclinação, greide, régua, trena, ao longo do terreno, perfil, diferença de altura
from: 6735cff5
---

{{ui:Medir}} fica na barra de ferramentas principal, no grupo {{ui:Exibir}} (também em {{ui:Superfície}} › {{ui:Mais}} › {{ui:Medir}}, no menu {{ui:Mais}} do espaço de trabalho de Linhas de transmissão, ou pressione {{key:M}}), e mede sem adicionar nada ao projeto. O menu {{ui:Mais}} do grupo {{ui:Exibir}} traz a [medição 3D](topic:measure#3d-measure-between-two-points), a [estaca, afastamento e cota](topic:measure#station-offset-and-elevation) e as [etiquetas na planta](topic:measure#labels-on-the-plan). Nos estilos de faixa, elas ficam em {{ui:Início}} › {{ui:Medir}}.

## Na planta

1. Escolha {{ui:Medir}} e clique em pontos. Um clique perto de um ponto de levantamento usa a posição e a cota dele.
2. A linha de status mostra o número de pontos e o comprimento total, o comprimento e o rumo do último lado, sua inclinação onde o terreno é conhecido sob as duas extremidades, e o comprimento ao longo do terreno. Ao lado do ponteiro aparecem o lado que está sendo desenhado e o total acumulado.
3. Clique de novo no primeiro ponto para fechar a forma: a linha de status acrescenta sua **área** e seu **perímetro**. O próximo clique inicia uma nova medição.
4. {{key:Enter}} encerra a medição e mantém os números na linha de status; {{key:Backspace}} desfaz o último ponto; {{key:Esc}} limpa a medição, e {{key:Esc}} de novo volta para {{ui:Selecionar}}.

Os comprimentos ficam na unidade do projeto e as áreas na sua unidade quadrada. A inclinação e o comprimento ao longo do terreno usam a superfície projetada onde ela existe, senão o terreno natural; fora da superfície, eles são deixados de lado.

## No perfil de uma linha de transmissão

Na [vista de perfil da linha](topic:overhead-line#the-line-profile), {{ui:Medir}} na barra do perfil recebe dois cliques e lê a distância horizontal, a diferença de altura, a distância reta e a inclinação entre eles. Um clique perto do terreno, do condutor ou do topo de um suporte se prende a ele. Clique em {{ui:Medir}} de novo para parar.

## Medição 3D entre dois pontos

1. Escolha {{ui:Exibir}} › {{ui:Mais}} › {{ui:3D measure}}, depois clique no primeiro ponto e no segundo. Cada clique se prende (a um ponto de levantamento, um canto, um vértice ou uma linha); {{key:Alt}} desliga o snap e {{key:Esc}} cancela.
2. Abre-se uma pequena janela ao lado da planta com a **distância horizontal**, a **distância inclinada**, a **inclinação** em H:1 (horizontal por uma vertical), o **greide** em %, a **diferença de cota** (segundo ponto menos o primeiro), o rumo e a norte, a leste e a cota das duas extremidades.
3. {{ui:Copy as text}} coloca todos os valores na área de transferência, um por linha, prontos para colar em um editor de texto. {{ui:Measure again}} inicia a próxima medição; {{ui:Add a slope label}} mantém a inclinação na planta como uma etiqueta.

Uma cota vem do ponto em que houve o snap, quando ele tem uma (um ponto de levantamento, uma linha de feição); senão da superfície projetada, onde ela existe; senão do terreno natural. Quando uma extremidade não tem cota, só os valores horizontais são mostrados.

## Estaca, afastamento e cota

1. Escolha {{ui:Exibir}} › {{ui:Mais}} › {{ui:Station and offset}}, depois clique na linha ao longo da qual medir: um alinhamento, uma linha de feição, uma linha de quebra, uma plataforma, uma parcela, uma massa de edificação ou uma linha de seção salva.
2. Clique em pontos. Para cada um, a janela mostra a estaca, o afastamento (à esquerda ou à direita do sentido da linha) e a cota, com sua norte e sua leste. Continue clicando; {{key:Esc}} encerra.
3. Um alinhamento mantém as próprias estacas; qualquer outra linha começa na estaca 0 no seu primeiro vértice. {{ui:Add a label here}} mantém o último ponto como uma etiqueta; {{ui:Pick another line}} troca a linha.

## Etiquetas na planta

Etiquetas são textos na planta. Elas são salvas no arquivo do projeto, podem ser desfeitas e vão para as exportações PDF, DXF e DWG na camada C-ANNO-LABL.

- {{ui:Label station and offset}}: clique em uma linha e depois em pontos. Cada etiqueta mostra a estaca, o afastamento e, quando estiver marcada, a cota. Se a linha for movida, a etiqueta a acompanha; se a linha for excluída, a etiqueta mantém o que dizia.
- {{ui:Label a point}}: clique em pontos. Cada etiqueta mostra a norte, a leste e a cota; desmarque qualquer uma delas em {{ui:Rótulos}} antes (por exemplo, para mostrar só cotas).
- {{ui:Label a slope}}: clique em dois pontos. A etiqueta mostra o greide e a inclinação em H:1, com uma seta apontando para baixo.

Cada ferramenta continua colocando etiquetas até {{key:Esc}}. Todos os cliques usam snap como as ferramentas de desenho. {{ui:Exibir}} › {{ui:Mais}} › {{ui:Rótulos}} abre a lista: o que as novas etiquetas mostram, as casas decimais, a altura do texto no papel e cada etiqueta com seus valores, para desligar, um link para aproximar até ela e um botão para excluí-la.
