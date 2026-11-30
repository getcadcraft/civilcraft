---
title: Organizar os painéis e usar um segundo monitor
summary: Acople os painéis laterais à esquerda, à direita ou embaixo, empilhe-os, agrupe-os como guias, fixe ou oculte-os, deixe-os flutuando sobre o desenho, torne o layout mais denso, escolha quantas linhas a barra de ferramentas usa ou mova-os para a própria janela em outra tela.
keywords: painéis, acoplar, flutuar, mover painel, arrastar, layout, guias, grupo de guias, empilhar, fixar, ocultação automática, ocultar painel, fechar painel, compacto, densidade do layout, denso, linhas da barra de ferramentas, quebrar, 1 linha, 2 linhas, linhas da barra, segundo monitor, duas telas, monitor duplo, vários monitores, janela, pop-up, redefinir layout
from: aa0ae37a
---

Os painéis ao lado do desenho podem ser movidos. Coloque-os onde preferir, ou dê a eles uma janela própria em um segundo monitor para que o desenho ocupe todo o primeiro.

:::note
Cada painel tem uma barra de título: uma faixa fina com o nome do painel, um menu {{ui:⋯}}, um botão de fixar e um botão de fechar no topo do painel. Versões anteriores à 0.7 têm apenas o nome e o menu {{ui:⋯}}.
:::

## Mover um painel na janela

1. Arraste o painel pelo nome, no topo.
2. Enquanto arrasta, aparecem áreas com contorno à esquerda, à direita e embaixo do desenho. Solte o painel sobre uma delas para acoplá-lo ali. A área sob o ponteiro escurece.
3. Solte-o em qualquer outro ponto sobre o desenho para que ele flutue.

Os painéis podem dividir um mesmo lado: eles são empilhados, e cada linha entre dois deles arrasta para dividir o espaço (com a linha em foco, as setas do teclado a movem, e um clique duplo nela divide o espaço igualmente). Arraste a borda interna de um lado acoplado para alargá-lo ou estreitá-lo; clique duas vezes na borda para restaurá-la.

Um painel flutuante permanece sobre o desenho. Mova-o pelo nome e redimensione-o arrastando o canto inferior direito (ou use {{key:Tab}} até o canto e as setas do teclado). Clique duas vezes no nome para acoplá-lo de novo no lugar de onde saiu.

:::touch
Arraste com um dedo pelo nome do painel. Arraste o canto inferior direito de um painel flutuante com um dedo para redimensioná-lo, e as bordas entre painéis acoplados da mesma forma. Para flutuar ou acoplar sem arrastar, use o menu {{ui:⋯}}.
:::

## Agrupar painéis como guias

Dois painéis podem compartilhar uma moldura e mostrar um de cada vez. Arraste um painel pelo nome até a barra de título de outro (a barra fica com contorno enquanto você está sobre ela) e solte: a moldura passa a ter uma guia para cada painel, na barra de título. Clique em uma guia para mostrar aquele painel. Com uma guia em foco, {{key:Left}} e {{key:Right}} trocam de guia, e {{key:Home}} e {{key:End}} vão para a primeira e a última.

Para tirar um painel do grupo, escolha {{ui:Sair do grupo de guias}} no menu {{ui:⋯}} dele, ou arraste-o para outro lugar. Escolha {{ui:Agrupar com}} e o nome de um painel para agrupá-los sem arrastar.

## Fixar, ocultar e trazer de volta

- O botão de fixar na barra de título de um painel o torna de **ocultação automática**: o painel sai do seu lado acoplado e vira uma pequena guia nessa borda. Aponte para a guia, foque-a ou clique nela e o painel desliza sobre o desenho; afaste-se (ou pressione {{key:Esc}}) e ele volta a se recolher. Pressione o botão de fixar de novo, ou escolha {{ui:Desafixar}}, para acoplá-lo de vez.
- O botão de fechar, ou {{ui:Ocultar este painel}} no menu, oculta o painel e fecha o espaço do lado acoplado. Uma guia tracejada na borda o traz de volta: clique nela, ou foque-a e pressione {{key:Enter}}.

## Tornar o layout mais denso

{{ui:Configurações}} › {{ui:Geral}} › {{ui:Densidade do layout}} tem duas opções. {{ui:Confortável}} é o padrão. {{ui:Compacta}} reduz a altura das linhas, o espaçamento interno dos painéis, os botões da barra de ferramentas e o texto dos painéis desse aplicativo, para que caiba mais na tela. A escolha é mantida para cada aplicativo. Uma tela de toque mantém seus botões grandes nas duas, e um celular mantém o próprio layout. {{ui:Redefinir o layout}} não altera a densidade escolhida.

## Escolher quantas linhas a barra de ferramentas usa

{{ui:Configurações}} › {{ui:Geral}} › {{ui:Linhas da barra de ferramentas}} tem três opções. {{ui:Quebrar}} é o padrão: todos os grupos de ferramentas aparecem, em quantas linhas forem necessárias. {{ui:2 linhas}} mantém a barra em duas linhas e {{ui:1 linha}} em uma, para que o desenho ganhe altura; os grupos que não cabem rolam para os lados dentro da barra (use a roda do mouse, um deslize com dois dedos ou {{key:Tab}} até uma ferramenta). Uma barra que já cabe em duas linhas continua como está com {{ui:2 linhas}}, porque uma grade apenas a deixaria mais alta. Em teste, há uma quarta opção, {{ui:Automático}}: a barra fica como está enquanto cabe em uma ou duas linhas e se recolhe em uma linha, com rolagem lateral, quando ocuparia três, por exemplo quando um layout a coloca ao lado da caixa de ferramentas em um notebook. É o início do TakeoffCraft. A escolha é mantida para cada aplicativo. Uma tela de toque e um celular mantêm o próprio layout. O CadCraft tem uma configuração própria para a barra de ferramentas, em {{ui:Configurações}} › {{ui:CadCraft}}.

## Usar o teclado

Cada botão {{ui:⋯}} de painel abre um menu: {{ui:Encaixar à esquerda}}, {{ui:Encaixar à direita}}, {{ui:Encaixar embaixo}}, {{ui:Flutuar sobre o desenho}}, {{ui:Fixar na borda}}, {{ui:Ocultar este painel}}, {{ui:Agrupar com}} outro painel, {{ui:Mover para uma nova janela}} e {{ui:Trazer de volta}}. Use {{key:Tab}} até o botão, pressione {{key:Enter}}, mova-se com as setas do teclado e pressione {{key:Enter}} de novo. {{key:Esc}} fecha o menu.

## Pôr os painéis em um segundo monitor

1. Escolha {{ui:⋯}} em um painel e depois {{ui:Mover todos os painéis para uma nova janela}}. Você também pode escolher {{ui:Mover os painéis para uma nova janela}} em {{ui:Configurações}}.
2. Abre-se uma pequena janela com os painéis. Arraste-a para o outro monitor e deixe-a do tamanho que quiser.
3. Continue trabalhando: os painéis atuam sobre o desenho como antes, e o desenho ocupa a janela principal.

Os atalhos continuam funcionando enquanto a janela dos painéis está em primeiro plano: as teclas pressionadas ali, exceto ao digitar em uma caixa, vão para o desenho. Perguntas e caixas de diálogo que o aplicativo abre continuam aparecendo na janela principal, então procure por elas quando uma surgir. O tema e o tamanho do texto dos painéis seguem a janela principal.

:::chromium
O Chrome e o Edge podem posicionar a janela na outra tela para você. Com uma segunda tela conectada, escolha {{ui:Pôr na minha outra tela}} na janela dos painéis (ou {{ui:Pôr os painéis na minha outra tela}} no menu {{ui:⋯}} de um painel). O navegador pergunta uma vez se este site pode ver suas telas; depois que você permitir, a janela dos painéis abre nessa tela sempre.
:::

:::firefox safari
Arraste a janela dos painéis para o outro monitor por conta própria. Ela abre no mesmo lugar e com o mesmo tamanho na próxima vez.
:::

## Mais de uma janela de painéis

Cada painel pode ter uma janela própria: até quatro janelas de painéis, por exemplo uma por monitor.

- No menu {{ui:⋯}} de um painel, {{ui:Mover para uma nova janela}} abre outra janela para esse painel, e {{ui:Mover para a janela de painéis 2}} (e assim por diante) o move para uma que já esteja aberta. A segunda janela se chama "painéis 2".
- Arraste um painel pelo nome de uma janela para outra: solte-o sobre a janela principal para acoplá-lo ali (as áreas com contorno aparecem enquanto você está sobre ela) ou para que ele flutue, e sobre outra janela de painéis para movê-lo para ela. Se soltar em qualquer outro lugar, ele permanece onde estava.
- Uma janela de painéis que não tem mais painéis se fecha sozinha.

Depois de recarregar, o aplicativo oferece de novo as suas janelas de painéis. Os navegadores abrem uma janela a cada clique, então escolha {{ui:Abrir o próximo}} uma vez para cada janela.

## O mesmo modo para todas as partes do layout

A faixa de opções, a caixa de ferramentas, as linhas de ferramentas e a barra de status saem para uma janela própria do mesmo jeito que um painel: abra o menu {{ui:⋯}} da parte e escolha {{ui:Mover para uma nova janela}}; {{ui:Trazer de volta}} (ou fechar a janela) a devolve para casa. As teclas pressionadas nessa janela chegam ao aplicativo, como ocorre a partir da janela de painéis. Cada parte tem um único menu desses.

## Mover uma caixa de diálogo

Toda caixa de diálogo pode ser afastada do desenho: pressione e arraste a sua barra de título. A caixa lembra onde foi deixada, cada uma por si, e volta a esse lugar na próxima vez que abrir. Clique duas vezes na barra de título para centralizá-la de novo.

Pelo teclado, com o foco dentro da caixa, pressione {{key:Alt}}+{{key:Shift}}+uma seta para movê-la 16 pixels por vez; acrescente {{key:Ctrl}} para 64. Uma caixa que fica fora da tela (depois de uma janela ou tela menor) é trazida de volta.

Em um celular, as caixas de diálogo ficam como folhas de largura total e não são movidas.

No CadCraft Studio, a caixa {{ui:Plotar para PDF}} do CadCraft, que você pode deixar aberta enquanto trabalha, tem um botão na barra de título, {{ui:Abrir em uma janela própria}}. A caixa passa para uma janela própria que você pode colocar em outro monitor. Fechar a caixa fecha a janela, e fechar a janela fecha a caixa.

## Trazer os painéis de volta

- Escolha {{ui:Trazer os painéis de volta}} na janela dos painéis, ou simplesmente feche-a. Os painéis voltam para onde estavam.
- Fechar ou recarregar a janela principal também fecha a janela dos painéis. Quando o aplicativo abre de novo, informa que seus painéis estavam em janela própria; escolha {{ui:Abrir}} para trazer a janela de volta, ou {{ui:Manter aqui}}.
- {{ui:Configurações}} › {{ui:Geral}} › {{ui:Redefinir o layout}} devolve cada painel ao lugar onde começou.

:::tip
Se nada abrir ao mover painéis para uma nova janela, o navegador bloqueou o pop-up. O aplicativo informa isso e mantém os painéis onde estavam. Permita pop-ups para getcadcraft.com e tente de novo.
:::

O layout é mantido para cada aplicativo neste navegador, junto com suas outras configurações.
