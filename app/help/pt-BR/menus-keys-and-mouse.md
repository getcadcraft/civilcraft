---
title: "Menus, teclas e mouse"
summary: "Escolha um estilo de menu que combine com a forma como você já trabalha, dê a qualquer comando a sua própria tecla, mova comandos entre as guias da faixa de opções, e defina o que a roda e os botões do mouse fazem na planta e no 3D."
keywords: "estilo de menu, menus, faixa de opções, ribbon civil, barra de ferramentas, linha de comando, desenho clássico, atalhos de teclado, teclas de atalho, teclas, personalizar, remapear, mouse, roda, inverter, direção do zoom, botão do meio, botão direito, pan, orbitar, exportar, importar, troca, familiar"
from: bd451dd1
---

Os comandos do CivilCraft são os mesmos qualquer que seja o caminho que você usa para chegar a eles. Um **estilo de menu** decide apenas onde eles ficam na tela, como são chamados ali e quais teclas os executam, para que você possa manter os hábitos que já tem. Escolha um em {{ui:Configurações}} ({{key:Mod+,}}) › {{ui:CivilCraft}} › {{ui:Menus, teclas e mouse}}; a mudança é imediata, e este navegador a lembra.

## Os três estilos

| Estilo | O que você recebe |
|---|---|
| {{ui:CivilCraft}} | A barra de ferramentas própria do CivilCraft (Arquivo, Editar, Exibir, Exportar, Superfície, Projeto, GIS) e teclas únicas: {{key:A}} alinhamento, {{key:G}} plataforma, {{key:P}} tubos, {{key:B}} linha de quebra, {{key:O}} limite, {{key:L}} linha de feição, {{key:R}} perfil, {{key:X}} seções, {{key:E}} greides, {{key:D}} 3D, {{key:F}} ajustar, {{key:V}} selecionar. O início. |
| {{ui:Desenho clássico}} | Uma pequena faixa de opções ({{ui:Início}}, {{ui:Geometria}}, {{ui:Superfícies}}, {{ui:Implantação}}, {{ui:Corredores}}, {{ui:Drenagem e utilidades}}, {{ui:Inserir}}, {{ui:Saída}}: as mesmas ferramentas nas mesmas guias da faixa civil) e uma linha de comando, para quem digita comandos: ALIGNMENT, PAD, PIPE, FEATURELINE, BREAKLINE, FLTRIM, FLEXTEND, FLBREAK, FLJOIN, FLTERRAIN, FLGROUP, FLOFFSET, FLSLOPE, FLLONG, FLTEAM, PROFILE, SECTIONS, U (desfazer), ZOOM, 3D, PLOT, LANDXML, XATTACH, MAPIMPORT, HELP. Comece a digitar em qualquer lugar e as letras vão para a linha de comando; {{key:Enter}} executa, {{key:Enter}} sem nada repete o último comando, {{key:Esc}} limpa. O botão do meio faz pan; no 3D, {{key:Shift}} e o botão do meio orbitam, e um arraste com o botão esquerdo ou direito não faz nada. |
| {{ui:Ribbon civil}} | Guias de botões grandes da forma como os programas de projeto civil agrupam as suas ferramentas: {{ui:Início}} (dados do terreno, medição e as poucas ferramentas que não cabem em nenhuma disciplina), {{ui:Geometria}} (pontos, alinhamentos, perfis, seções e linhas de amostragem, importação e exportação), {{ui:Superfícies}} (linha de quebra, limite, terrenos, modelos de terreno, mesclar e recortar, curvas do terreno, greides, medição e movimento de terra), {{ui:Implantação}} (plataforma, estacionamento, cercas, rampa, linha de feição, grupos de feições e o grupo Linhas de feição: adicionar ao terreno, adicionar ao grupo de feições, deslocamento com desnível, talude até a superfície, feição longitudinal, aparar, estender, quebrar, unir, inverter e linhas da equipe), {{ui:Corredores}} (corredores, modelos de corredor, ferramentas de estrada e ferrovia), {{ui:Drenagem e utilidades}} (tubos, chuva, lagoas, rios; redes de utilidades, trechos de utilidades, adutoras de água), {{ui:Modificar}}, {{ui:Geolocalização}}, {{ui:Exibir}} e {{ui:Saída}}, com um menu {{ui:Arquivo}} e botões rápidos à direita. As teclas únicas permanecem. O botão do meio faz pan na planta; no 3D, o botão do meio faz pan e {{key:Shift}} com o botão do meio orbita, e um arraste com o botão esquerdo ou direito não faz nada. |

Todos os estilos mantêm as teclas {{key:Mod}}: {{key:Mod+Z}}, {{key:Mod+Y}}, {{key:Mod+S}}, {{key:Mod+O}}, {{key:Mod+P}}, {{key:Mod+C}}, {{key:Mod+X}}, {{key:Mod+V}}, {{key:Mod+D}}, {{key:Mod+A}}.

:::tip
Uma tecla que pertence ao layout próprio do CivilCraft, mas que o seu estilo deu a outro comando, não faz nada, e a linha de status diz para onde foi o seu comando ("Em Minhas teclas, Pad é Ctrl+Alt+G"). {{key:Delete}}, {{key:Esc}}, {{key:Enter}}, {{key:Tab}}, {{key:Space}} e as setas sempre mantêm o seu significado, e enquanto você desenha uma linha, os seus pontos mantêm as suas teclas ({{key:Backspace}}, {{key:Enter}}).
:::

## O que mudar o estilo altera

Um estilo altera mais do que o lugar dos botões. Ele também pode mudar os seus atalhos de teclado e o que os botões do mouse fazem. Abaixo dos cartões de estilo, {{ui:Configurações}} lista o que o estilo escolhido faz: o que aparece na tela, o que um arraste faz no 3D, quais botões fazem pan, a roda e o teclado. O layout da tela em {{ui:Configurações}} › {{ui:Global}} › {{ui:Layout}} é uma escolha separada: um layout com "Ribbon" no nome não é a mesma coisa que um estilo de menu em faixa de opções.

:::tip
**Um arraste com o botão esquerdo deixou de girar o modelo 3D?** {{ui:Desenho clássico}} e {{ui:Ribbon civil}} fazem isso de propósito, como os programas que seguem fazem. Nesses estilos, segure {{key:Shift}} e arraste com o botão do meio para orbitar, ou use o cubo de vista. Para ter de volta a órbita com o botão esquerdo, escolha o estilo próprio do aplicativo (o primeiro cartão), ou clique em {{ui:Personalizar…}}, abra {{ui:Mouse}} e defina o botão esquerdo em {{ui:Arrastar nas vistas 3D}} como orbitar.
:::

## Faça do seu jeito

1. Escolha o estilo mais próximo do que você quer, depois clique em {{ui:Personalizar…}}.
2. Em {{ui:Teclas e menus}}, encontre um comando (a caixa de busca ajuda). {{ui:Adicionar uma tecla}} e pressione a tecla, ou duas teclas em sequência para uma tecla de duas letras. Clique em uma tecla para removê-la.
3. Com uma faixa de opções, {{ui:Onde fica}} move o comando para outra guia e grupo, para o menu {{ui:Arquivo}}, ou para {{ui:Só por teclas}}.
4. Em {{ui:Mouse}}, defina a roda, os botões que fazem pan na planta e o que cada botão faz na vista 3D.
5. Dê um nome e clique em {{ui:Salvar}}.

Salvar um estilo embutido cria a sua própria cópia ("Meu Ribbon civil"); o estilo embutido nunca muda. Uma tecla dada a dois comandos, ou uma que executaria antes que uma tecla de duas letras pudesse ser digitada, aparece em vermelho e precisa ser corrigida antes que você possa salvar.

## Mouse

- **Roda do mouse**: {{ui:Rolar para cima aproxima}} (o início) ou {{ui:Rolar para cima afasta}}, e a velocidade, na planta e no 3D. O pinça do trackpad sempre dá zoom no sentido em que os seus dedos se movem.
- **Pan na planta com**: o botão do meio, o botão direito, ou os dois. {{key:Space}} e arrastar também fazem pan. O botão esquerdo sempre escolhe e desenha.
- **Arrastar na vista 3D**: {{ui:Próprio de cada vista}} mantém os botões do CivilCraft (esquerdo orbita, direito faz pan). Ou defina cada botão para orbitar, fazer pan, dar zoom ou nada; {{key:Shift}} com o botão troca orbitar e pan. Um clique sem arrastar ainda escolhe.

## Leve com você

{{ui:Exportar}} salva o estilo em uso como um pequeno arquivo `.ccinput.json`; {{ui:Importar…}} acrescenta um, de outro computador ou de um colega. Um arquivo importado só pode apontar para os comandos do próprio CivilCraft: qualquer outra coisa nele é deixada de fora e contada na linha de status. {{ui:Excluir este estilo}} remove um estilo seu.

:::note
Estas configurações ficam neste navegador. {{ui:Usar este estilo em todos os aplicativos}} sob os cartões de estilo faz cada aplicativo abrir no estilo correspondente (a sua própria barra de ferramentas, uma faixa de opções ou o Desenho clássico), com as mudanças que você fez em cada um. O CivilCraft não tem um estilo de barra de menus: quando a barra de menus de outro aplicativo é escolhida para todos, o CivilCraft mantém a sua própria barra de ferramentas.
:::

Relacionados: [Teclado e mouse](topic:keyboard) · [Configurações do CivilCraft](topic:settings) · [Vindo de outro software de projeto civil](topic:coming-from)
