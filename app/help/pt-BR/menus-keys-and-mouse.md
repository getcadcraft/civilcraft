---
title: Menus, teclas e mouse
summary: Escolha um estilo de menu que combine com o seu jeito de trabalhar, dê a qualquer comando sua própria tecla, mova comandos entre as guias da faixa, e defina o que a roda e os botões do mouse fazem na planta e em 3D.
keywords: estilo de menu, menus, faixa de opções, ribbon civil, barra de ferramentas, linha de comando, desenho clássico, atalhos de teclado, teclas de atalho, teclas, personalizar, redefinir, mouse, roda, inverter, sentido do zoom, botão do meio, botão direito, deslocar, órbita, exportar, importar, trocar, familiar
from: fa30ff7e
---

Os comandos do CivilCraft são os mesmos, seja qual for o caminho até eles. Um **estilo de menu** só decide onde eles ficam na tela, como se chamam ali e quais teclas os executam, para que você mantenha os hábitos que já tem. Escolha um em {{ui:Configurações}} ({{key:Mod+,}}) › {{ui:CivilCraft}} › {{ui:Menus, teclas e mouse}}; a mudança é imediata, e este navegador a lembra.

## Os três estilos

| Estilo | O que você tem |
|---|---|
| {{ui:CivilCraft}} | A barra de ferramentas do próprio CivilCraft (Arquivo, Editar, Exibir, Exportar, Superfície, Projeto, GIS) e teclas de uma letra: {{key:A}} alinhamento, {{key:G}} plataforma, {{key:P}} tubos, {{key:B}} linha de quebra, {{key:O}} limite, {{key:L}} linha de feição, {{key:R}} perfil, {{key:X}} seções, {{key:E}} greides, {{key:D}} 3D, {{key:F}} ajustar, {{key:V}} selecionar. O início. |
| {{ui:Desenho clássico}} | Uma pequena faixa ({{ui:Início}}, {{ui:Inserir}}, {{ui:Saída}}) e uma linha de comando, para quem digita comandos: ALIGNMENT, PAD, PIPE, FEATURELINE, BREAKLINE, PROFILE, SECTIONS, U (desfazer), ZOOM, 3D, PLOT, LANDXML, XATTACH, MAPIMPORT, HELP. Comece a digitar em qualquer lugar e as letras vão para a linha de comando; {{key:Enter}} executa, {{key:Enter}} sem nada repete o último comando, {{key:Esc}} a limpa. O botão do meio desloca; na 3D, {{key:Shift}} e o botão do meio orbitam, e um arrasto com o botão esquerdo ou direito não faz nada. |
| {{ui:Ribbon civil}} | Guias de botões grandes, como os programas de projeto civil agrupam suas ferramentas: {{ui:Início}} (dados do terreno, criação de projeto, vistas de perfil e de seção), {{ui:Superfícies}}, {{ui:Modificar}}, {{ui:Geolocalização}}, {{ui:Exibir}} e {{ui:Saída}}, com um menu {{ui:Arquivo}} e botões rápidos à direita. As teclas de uma letra permanecem. O botão do meio desloca a planta; na 3D, o botão do meio desloca e {{key:Shift}} com o botão do meio orbita, e um arrasto com o botão esquerdo ou direito não faz nada. |

Todo estilo mantém as teclas {{key:Mod}}: {{key:Mod+Z}}, {{key:Mod+Y}}, {{key:Mod+S}}, {{key:Mod+O}}, {{key:Mod+P}}, {{key:Mod+C}}, {{key:Mod+X}}, {{key:Mod+V}}, {{key:Mod+D}}, {{key:Mod+A}}.

:::tip
Uma tecla que pertence ao layout próprio do CivilCraft, mas que seu estilo deu a outro comando, não faz nada, e a linha de status diz para onde o comando foi ("Em Minhas teclas, Plataforma é Ctrl+Alt+G"). {{key:Delete}}, {{key:Esc}}, {{key:Enter}}, {{key:Tab}}, {{key:Space}} e as setas sempre mantêm o seu sentido, e enquanto você desenha uma linha, seus pontos mantêm as suas teclas ({{key:Backspace}}, {{key:Enter}}).
:::

## O que mudar o estilo altera

Um estilo muda mais do que o lugar dos botões. Ele também pode mudar seus atalhos de teclado e o que os botões do mouse fazem. Sob os cartões de estilo, {{ui:Configurações}} lista o que o estilo escolhido faz: o que aparece na tela, o que um arrasto faz na 3D, quais botões deslocam, a roda e o teclado. A disposição da tela em {{ui:Configurações}} › {{ui:Global}} › {{ui:Layout}} é uma escolha separada: um layout com "Ribbon" no nome não é a mesma coisa que um estilo de menu de faixa.

:::tip
**Um arrasto com o botão esquerdo não gira mais o modelo 3D?** {{ui:Desenho clássico}} e {{ui:Ribbon civil}} fazem isso de propósito, como os programas que eles seguem. Nesses estilos, segure {{key:Shift}} e arraste com o botão do meio para orbitar, ou use o cubo de vista. Para ter a órbita com o botão esquerdo de volta, escolha o estilo do próprio aplicativo (o primeiro cartão), ou clique em {{ui:Personalizar…}}, abra {{ui:Mouse}} e defina o botão esquerdo em {{ui:Arrastar nas vistas 3D}} como órbita.
:::

## Faça o seu próprio

1. Escolha o estilo mais parecido com o que você quer, depois clique em {{ui:Personalizar…}}.
2. Em {{ui:Teclas e menus}}, encontre um comando (a caixa de pesquisa ajuda). {{ui:Adicionar uma chave}} e pressione a tecla, ou duas teclas em sequência para uma tecla de duas letras. Clique numa tecla para retirá-la.
3. Com uma faixa, {{ui:Onde fica}} move o comando para outra guia e painel, para o menu {{ui:Arquivo}}, ou para {{ui:Só por teclas}}.
4. Em {{ui:Mouse}}, defina a roda, os botões que deslocam a planta e o que cada botão faz na visualização 3D.
5. Dê um nome e clique em {{ui:Salvar}}.

Salvar um estilo embutido cria a sua própria cópia ("Minha Ribbon civil"); o embutido nunca muda. Uma tecla dada a dois comandos, ou uma que executaria antes de uma tecla de duas letras poder ser digitada, aparece em vermelho e precisa ser corrigida antes de salvar.

## Mouse

- **Roda do mouse**: {{ui:Rolar para cima aproxima}} (o início) ou {{ui:Rolar para cima afasta}}, e com que velocidade, na planta e em 3D. Um gesto de pinça no trackpad sempre aproxima no sentido em que seus dedos se movem.
- **Deslocar a planta com**: o botão do meio, o botão direito, ou ambos. {{key:Space}} e arrastar também desloca. O botão esquerdo sempre escolhe e desenha.
- **Arrastar na visualização 3D**: {{ui:Próprio de cada vista}} mantém os botões do CivilCraft (esquerdo orbita, direito desloca). Ou defina cada botão para orbitar, deslocar, aproximar ou nada; {{key:Shift}} com o botão troca órbita e deslocamento. Um clique sem arrastar ainda escolhe.

## Leve com você

{{ui:Exportar}} salva o estilo em uso como um pequeno arquivo `.ccinput.json`; {{ui:Importar…}} adiciona um, vindo de outro computador ou de um colega. Um arquivo importado só pode apontar para os comandos do próprio CivilCraft: qualquer outra coisa nele é deixada de fora e contada na linha de status. {{ui:Excluir este estilo}} remove um dos seus.

:::note
Estas configurações ficam neste navegador. {{ui:Usar este estilo em todos os aplicativos}} sob os cartões de estilo faz com que todo aplicativo abra no seu estilo correspondente (a barra própria, uma faixa ou o Desenho clássico), com as alterações que você fez em cada um. O CivilCraft não tem um estilo de barra de menus: quando a barra de menus de outro aplicativo é escolhida para todos, o CivilCraft mantém a sua própria barra de ferramentas.
:::

Relacionados: [Teclado e mouse](topic:keyboard) · [Configurações do CivilCraft](topic:settings) · [Vindo de outros softwares civis](topic:coming-from)
