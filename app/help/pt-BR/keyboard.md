---
title: Teclas e mouse
summary: Cada atalho de teclado e cada ação de mouse, trackpad e toque no CivilCraft, agrupados, com as diferenças de navegador e de plataforma.
keywords: teclado, atalhos, teclas de atalho, teclas, mouse, trackpad, toque, deslocar, zoom, pinça, roda, clique com o botão direito, mac, tecla command
from: b6a25bd3
---

As teclas de uma só letra funcionam quando você não está digitando em uma caixa. Atalhos com {{key:Mod}} usam Command no Mac e Ctrl nos demais. Veja também [Teclas no navegador](common:keys).

## Arquivos e edição

| Tecla | Ação |
|---|---|
| {{key:Mod+O}} | Abrir um arquivo de pontos, LandXML ou projeto |
| {{key:Mod+S}} | Salvar o projeto (baixa um arquivo `.civilcraft`) |
| {{key:Mod+P}} | Plotar a planta em PDF (abre a caixa de plotagem, não a impressão do navegador) |
| {{key:Mod+Z}} | Desfazer |
| {{key:Mod+Y}} | Refazer |
| {{key:Delete}} | Excluir os pontos de levantamento selecionados, o alinhamento, a plataforma, a estrutura, o tubo ou o PIV |
| {{key:Mod+C}} | Copiar os pontos de levantamento selecionados (também como linhas de pontos para uma planilha) |
| {{key:Mod+X}} | Recortar os pontos de levantamento selecionados |
| {{key:Mod+V}} | Colar pontos: eles seguem o ponteiro; clique onde devem ir |
| {{key:Mod+Shift+V}} | Colar no mesmo local: nas próprias coordenadas dos pontos |
| {{key:Mod+D}} | Duplicar os pontos selecionados: uma cópia segue o ponteiro |
| {{key:Mod+A}} | Selecionar todos os pontos de levantamento |
| {{key:Esc}} | Limpar a seleção (e cancelar uma colagem) |

{{key:Mod+S}}, {{key:Mod+O}} e {{key:Mod+P}} funcionam mesmo enquanto você digita em uma caixa. {{key:Mod+Z}} e {{key:Mod+Y}} em uma caixa de texto desfazem sua digitação, como de costume, e o mesmo fazem {{key:Mod+C}}, {{key:Mod+X}}, {{key:Mod+V}} e {{key:Mod+A}}: em uma caixa, eles copiam, recortam, colam e selecionam o texto dela. Com texto selecionado na página (em um painel), {{key:Mod+C}} copia esse texto. {{key:Mod+Shift+Z}} não faz nada no CivilCraft: use {{key:Mod+Y}} ou o botão {{ui:Refazer}}.

:::mac
A tecla de Mac rotulada **delete** é {{key:Backspace}} para o navegador. Para excluir uma seleção, pressione {{key:Delete}} (Fn e delete), ou escolha {{ui:Excluir}} no menu {{ui:Mais}} da barra de ferramentas.
:::

## Ferramentas

| Tecla | Ferramenta |
|---|---|
| {{key:V}} | {{ui:Selecionar}} |
| {{key:M}} | {{ui:Medir}}: distâncias, áreas e inclinações na planta ([Medir](topic:measure)) |
| {{key:A}} | {{ui:Alinhamento}} |
| {{key:G}} | {{ui:Plataforma}} |
| {{key:P}} | {{ui:Tubos}} |
| {{key:B}} | {{ui:Linha de quebra}} |
| {{key:O}} | {{ui:Limite}} |
| {{key:R}} | Mostrar ou ocultar a vista de perfil |
| {{key:I}} | Ligar ou desligar {{ui:Adicionar PIVs}} (abre a vista de perfil se ela estiver fechada) |
| {{key:F}} | {{ui:Ajustar}}: mostrar tudo |
| {{key:D}} | {{ui:3D}}: mostrar o site em 3D, ou voltar à planta |
| {{key:E}} | Mostrar ou ocultar greides e cotas ao longo de cada linha de feição (só na tela) |

Pressionar de novo a tecla da ferramenta ativa volta para {{ui:Selecionar}}. Letras com Shift não fazem nada.

## Enquanto desenha

| Tecla | Ação |
|---|---|
| {{key:Enter}} | Finalizar o alinhamento, a plataforma, o trecho de tubos, a linha de quebra ou o limite |
| {{key:Backspace}} | Remover o último ponto clicado |
| {{key:C}} | Linha de feição: ligar ou desligar curvas tangentes (ligado: cada vértice clicado é um PI com uma curva do raio na barra) |
| {{key:R}} | Linha de feição, com curvas ligadas: tirar o raio de um ponto por onde a curva passa |
| {{key:Esc}} | Cancelar o desenho (ou a colagem); pressionado de novo (ou sem nada desenhado), volta para {{ui:Selecionar}} e limpa a seleção |

## Vista da planta

| Tecla ou ação | Resultado |
|---|---|
| Roda | Aproxima ou afasta no ponteiro |
| Arrastar em espaço vazio | Desloca a visualização (em qualquer ferramenta; um clique curto ainda clica; com {{key:Shift}} pressionado, desenha uma caixa de seleção) |
| Arrastar com o botão do meio | Desloca a visualização |
| Arrastar com o botão direito | Desloca a visualização (nenhum menu abre) |
| {{key:Space}} e arrastar | Desloca a visualização |
| Clicar | Seleciona (com {{ui:Selecionar}}), ou coloca um ponto (com uma ferramenta de desenho) |
| {{key:Shift}} e clicar | Adiciona um ponto de levantamento à seleção, ou o tira dela |
| {{key:Shift}} e arrastar | Desenha uma caixa: os pontos de levantamento dentro dela são adicionados à seleção. Arraste em volta deles para um [laço](topic:lasso-selection) |
| {{key:Space}} enquanto desenha um laço | Janela, depois cruzamento, depois cerca |
| Clicar ao colar | Coloca os pontos colados ali ({{key:Enter}} os coloca nas próprias coordenadas) |
| Arrastar uma alça | Mover um PI, um canto de plataforma ou uma estrutura (uma etapa de desfazer) |
| {{key:Up}} {{key:Down}} {{key:Left}} {{key:Right}} | Deslocar, quando a planta tem o foco (clique nela primeiro) |
| {{key:Plus}} e {{key:Minus}} | Aproximar e afastar no meio, quando a planta tem o foco |

A tecla = aproxima como {{key:Plus}}, então você não precisa de Shift.

## Vista de perfil

| Ação | Resultado |
|---|---|
| Clicar com {{ui:Adicionar PIVs}} ligado | Adiciona um PIV ali |
| Clicar em um PIV | Seleciona-o |
| Arrastar um PIV | Move-o (uma etapa de desfazer) |
| {{key:Delete}} ou {{key:Backspace}} | Remove o PIV selecionado ({{key:Backspace}} somente quando a vista de perfil tem o foco) |

A vista de perfil não aproxima nem desloca.

## Tela e ajuda

| Tecla | Ação |
|---|---|
| {{key:F1}} | Abre ou fecha esta ajuda (o painel lateral); {{ui:Ajuda}} na barra do aplicativo faz o mesmo |
| {{key:Esc}} | Fecha o painel de ajuda quando ele está aberto |
| {{key:Ctrl+Shift+F}} | Alterna os modos de tela: tela cheia, tela cheia com as barras ocultas, normal |
| {{key:Esc}} | Sai da tela cheia (a tecla do próprio navegador) |

{{key:F1}} chega à ajuda antes que o CivilCraft a veja, então funciona em qualquer ferramenta. Na maioria dos teclados Mac, pressione fn com F1, ou clique em {{ui:Ajuda}}. {{key:Ctrl+Shift+F}} usa a tecla Control em todas as plataformas, inclusive em Mac. Veja [Usar a ajuda](common:help) para saber como pesquisar nesta ajuda.

## Mouse, trackpad e toque

:::mouse
- A roda aproxima no ponteiro. Um mouse com roda de giro livre aproxima depressa: dê giros curtos.
- Desloque com qualquer arrasto em espaço vazio, com o botão do meio, com o botão direito, ou com {{key:Space}} e arrastar.
:::

:::mac
Em um trackpad de Mac:

- Rolar com dois dedos **aproxima** (não desloca), e o gesto de pinça também aproxima.
- Para deslocar, pressione e arraste em espaço vazio com um dedo, ou segure {{key:Space}} e arraste.
- Um clique com dois dedos (clique com o botão direito) não abre menu e não faz nada por si só.
:::

:::touch
Em uma tela de toque:

- O primeiro toque deixa os botões e as linhas de menu do tamanho de um dedo.
- Toque para selecionar ou para colocar um ponto; um dedo arrastado em espaço vazio desloca. Um toque pode oscilar um pouco: só desloca depois que o dedo se mover cerca de 10 pixels.
- Dois dedos fazem pinça para aproximar e se movem juntos para deslocar.
- Arraste uma alça ou um PIV com um dedo. As alças recebem a largura de um dedo em volta.
- Enquanto você desenha um alinhamento, uma plataforma, uma linha de quebra, um limite, um trecho de tubos, uma linha de feição ou uma parcela, uma barra sobre a planta oferece {{ui:Concluir}} ({{key:Enter}}), {{ui:Desfazer ponto}} ({{key:Backspace}}) e {{ui:Cancelar}} ({{key:Esc}}). Um toque longo (meio segundo sem mover) também finaliza.
- Em {{ui:Selecionar}}, um toque longo em um ponto de levantamento o adiciona à seleção, ou o tira dela, como faz {{key:Shift}}+clique.
- Na visualização 3D, um dedo orbita, dois fazem pinça e deslocam, e um toque escolhe.
- Não há passagem de cursor no toque, então as leituras da barra de status só se atualizam enquanto um dedo está pressionado.
:::

## Atalhos do navegador que prevalecem

Algumas teclas pertencem ao navegador e nunca chegam ao CivilCraft, por exemplo {{key:Mod+W}} (fechar aba), {{key:Mod+T}} (nova aba), {{key:Mod+N}} (nova janela) e {{key:F11}} (tela cheia nos navegadores do Windows e do Linux). O CivilCraft não as usa. Se um atalho abrir algo no navegador, clique uma vez na planta para que a página tenha o foco e tente de novo.

## Onde fica Mover

Não há comando Mover: escolha {{ui:Selecionar}} e arraste um ponto ou um vértice, ou edite suas coordenadas em {{ui:Propriedades}}. Veja [Editar pontos](topic:edit-points).
