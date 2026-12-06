---
title: "Projetar um perfil vertical"
summary: "Abra a vista de perfil, comece um perfil de projeto a partir do terreno, adicione e arraste PIVs, defina comprimentos de curvas verticais e leia greides, valores K e pontos altos e baixos."
keywords: "perfil, alinhamento vertical, piv, curva vertical, greide, valor k, crista, depressão, bvc, evc, vista de perfil, greide acabado, fg, perfil do terreno natural, linhas de feição no perfil, cruzamentos, projetado, meio-fio, valeta, rótulos"
from: 93fe2f8a
---

Cada alinhamento tem um perfil de projeto: uma lista de PIVs (estaca e elevação) unidos por greides retos, com uma curva vertical parabólica simétrica em qualquer PIV interno que tenha um comprimento. O perfil do terreno natural é amostrado da superfície para você.

## Abrir a vista de perfil

1. Selecione o alinhamento (clique nele com {{ui:Selecionar}}).
2. Pressione {{key:R}}, ou clique em {{ui:Vista do perfil}} na barra sob a planta ou no painel do alinhamento (no layout clássico, {{ui:Perfil}} na barra de ferramentas).
   A vista de perfil abre sob a planta com o terreno natural ao longo do alinhamento. Com dois ou mais alinhamentos, escolha um na lista à esquerda da barra de perfil.

A vista começa mostrando o alinhamento inteiro e esticando as elevações para preencher o painel; o exagero aparece no canto inferior esquerdo, por exemplo "Exagero vertical 10×".

## Dar zoom e fazer pan no perfil

- **Zoom:** gire a roda do mouse (ou pince no trackpad) e a vista dá zoom em torno do ponteiro. Segure {{key:Shift}} para dar zoom apenas nas estacas, ou {{key:Alt}} para dar zoom apenas nas elevações (isso muda o exagero). Com a vista de perfil em foco, as teclas de mais e menos dão zoom no meio.
- **Pan:** arraste com o botão direito ou do meio do mouse, ou deslize com dois dedos no trackpad.
- **Ajustar:** clique duas vezes no perfil ou pressione {{key:F}} para mostrar o alinhamento inteiro de novo.

Editar um PIV mantém o zoom que você escolheu; a vista não volta ao ajuste.

Mova o ponteiro ao longo do perfil: a barra mostra a estaca, as elevações do terreno e do projeto, o greide e o corte ou aterro ali, e um ponto acompanha o alinhamento na planta.

## Iniciar o perfil de projeto

1. No painel da direita, em **Perfil de projeto**, clique em {{ui:Começar do terreno}}.
   Dois PIVs são colocados sobre o terreno nas duas extremidades do alinhamento, unidos por um greide reto. A barra de status diz "Perfil de projeto iniciado no terreno nas duas extremidades. Ligue Adicionar PIVs e clique para adicionar quebras de greide; dê a elas um comprimento de curva na tabela."

Se o alinhamento não cruza a superfície, você recebe "Este alinhamento não tem terreno sob ele para começar." Então adicione PIVs clicando (na próxima seção).

## Adicionar PIVs

1. Pressione {{key:I}}, ou clique em {{ui:Adicionar PIVs}} na barra de perfil. Ele fica pressionado.
2. Clique no perfil onde você quer uma quebra de greide. Um PIV é adicionado nessa estaca e elevação, arredondado para 0.01, e selecionado.
3. Adicione quantos precisar, depois pressione {{key:I}} de novo para parar de adicionar.

Um clique onde já existe um PIV é recusado ("Já existe um PIV em …"). Os PIVs ficam sempre em ordem de estaca.

## Encaixar ao adicionar ou arrastar

O botão **Snap** na barra de perfil fica ligado desde o início. Enquanto ele estiver ligado, um PIV que você adicionar ou arrastar cai sobre o PIV mais próximo, o ponto do terreno, a estaca de um PIV ou a linha do terreno, e um rótulo ao lado do marcador diz qual. Segure {{key:Alt}} para um ponto livre, em qualquer lugar.

## Ajustar PIVs

- **Arraste** um PIV no perfil para movê-lo. Ele não pode passar dos seus vizinhos. O movimento é um passo de desfazer.
- **Digite** valores exatos na tabela de PIVs no painel da direita: **Estaca**, **Elevação**, **Declividade %** e **Curva L** (comprimento da curva vertical). Pressione {{key:Enter}} depois de cada um.
- **Escolha** um valor no perfil: o pequeno botão ao lado da estaca ou da elevação de um PIV espera um clique na vista de perfil e preenche esse valor. O clique faz snap como Adicionar PIVs; segure {{key:Alt}} para um ponto livre; {{key:Esc}} cancela.
- **Declividade %** é o greide da tangente que começa naquele PIV e vai até o próximo. Digitá-la move a elevação do **próximo** PIV (a sua estaca nunca muda). Se o próximo PIV estiver travado, a elevação do PIV anterior é movida.
- **Trave** um PIV com o cadeado no fim da sua linha. Um PIV travado não é arrastado, e uma edição de declividade não o move. Se as duas extremidades de uma tangente estiverem travadas, a sua declividade não pode mudar: a barra de status diz isso, e você precisa destravar uma das extremidades primeiro. A trava é salva no arquivo.
- **Remova** um PIV com o x no fim da sua linha, ou selecione-o (clique nele) e pressione {{key:Delete}}. Quando a vista de perfil tem o foco, {{key:Backspace}} também o remove.

O primeiro e o último PIV nunca recebem uma curva.

## Curvas verticais

1. Digite um comprimento em **Curva L** para um PIV interno, por exemplo 200.
2. A curva é desenhada centrada no PIV. O perfil e o painel da direita mostram o seu tipo (crista ou depressão), L e K, as estacas e elevações de BVC e EVC, e o seu ponto alto ou baixo quando ele cai dentro da curva.

K é calculado a partir de L (K = L dividido pela diferença algébrica dos greides, em porcentagem). Você digita L; digitar K diretamente ainda não está disponível.

Se uma curva vertical não cabe, uma caixa vermelha diz por quê: ela invade o PIV ou a curva anterior, ou passa do próximo PIV, e quanto espaço há naquele lado (uma curva precisa de metade do seu comprimento de cada lado do seu PIV). O seu botão define **a curva mais longa que cabe**, com o seu K, como um passo ({{key:Mod+Z}} a desfaz). Ou afaste os PIVs.

## Ler os dados

Sob a tabela de PIVs, uma lista informa cada greide em porcentagem ("Greide 1: +1.25%") e cada curva, por exemplo "Crista na 2+00.00: L 200.00, K 85.3, BVC 1+00.00 (253.10), EVC 3+00.00 (252.40)", depois "Ponto alto 1+62.40, 254.12".

Se os PIVs não alcançam as duas extremidades do alinhamento, uma nota informa isso. Um corredor só é construído onde o perfil e o alinhamento se sobrepõem.

## Linhas de feição no perfil

As linhas de feição também aparecem na vista de perfil, para que você veja um meio-fio, uma valeta ou o topo de um muro contra o perfil da estrada.

- Onde uma linha de feição **cruza** o alinhamento, o perfil mostra um pequeno losango nessa estaca e elevação, rotulado com o nome da linha e a sua elevação ali (a elevação da própria linha, calculada ao longo do segmento que cruza).
- Digite uma distância em {{ui:Ao lado, em até}} para desenhar também as linhas de feição que **correm ao lado** do alinhamento dentro dessa distância, como linhas tracejadas nas suas próprias elevações. Vazio ou 0 mostra apenas os cruzamentos.
- As marcas e os rótulos seguem cada mudança: mova um vértice, digite um greide ou eleve a linha, e o perfil mostra as novas elevações de imediato.
- Clique no losango de um cruzamento para selecionar essa linha de feição; a linha selecionada é desenhada na cor de destaque.
- {{ui:Linhas de feição}} na barra de perfil oculta ou mostra todas elas. As duas configurações são salvas com o projeto.

## Pontos no perfil

**Pontos** na barra de perfil mostra os pontos de levantamento e de projeto na sua própria estaca e elevação: um ponto para um ponto de levantamento, um losango para um ponto de projeto, cada um rotulado com o seu número, estaca, deslocamento (E ou D do alinhamento) e elevação, e listado em uma tabela sob a barra. Escolha quais pontos: os que estão dentro de uma faixa de cada lado do alinhamento (15 m ou 50 ft até que você mude; a faixa padrão e a faixa própria deste alinhamento são ambas caixas na tira), os pontos selecionados na planta (**Usar os pontos selecionados**), ou um grupo de pontos. As estacas vêm do próprio alinhamento, curvas incluídas; pontos além de qualquer extremidade são deixados de fora e contados. A figura acompanha os pontos: mova um e ela se move aqui. **CSV** baixa a tabela. As escolhas são salvas com o projeto.

Veja [Linhas de feição](topic:feature-lines).

## Próximos

- [Varrer um corredor de estrada](topic:corridor) ao longo do alinhamento e deste perfil.
- O perfil é gravado em LandXML junto com o alinhamento; veja [Trocar LandXML](topic:landxml).
