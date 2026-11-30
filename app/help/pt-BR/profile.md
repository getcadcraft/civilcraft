---
title: Projetar um perfil vertical
summary: Abra a vista de perfil, comece um perfil de projeto a partir do terreno, adicione e arraste PIVs, defina comprimentos de curva vertical, e leia greides, valores K e pontos altos e baixos.
keywords: perfil, alinhamento vertical, piv, curva vertical, greide, valor k, convexa, côncava, bvc, evc, vista de perfil, greide acabado, gc, perfil do terreno existente, linhas de feição no perfil, cruzamentos, projetado, meio-fio, valeta, rótulos
from: bd5aba52
---

Cada alinhamento tem um perfil de projeto: uma lista de PIVs (estaca e cota) ligados por greides retos, com uma curva vertical parabólica simétrica em qualquer PIV interno que tenha um comprimento. O perfil do terreno natural ao longo do alinhamento é amostrado da superfície para você.

## Abrir a vista de perfil

1. Selecione o alinhamento (clique nele com {{ui:Selecionar}}).
2. Pressione {{key:R}}, ou clique em {{ui:Perfil}} na barra de ferramentas, ou em {{ui:Vista do perfil}} na parte inferior do painel direito.
   A vista de perfil abre sob a planta, com o terreno natural ao longo do alinhamento. Com dois ou mais alinhamentos, escolha um na lista à esquerda da barra do perfil.

A vista começa mostrando o alinhamento inteiro e esticando as cotas para preencher o painel; o exagero aparece no canto inferior esquerdo, por exemplo "Exagero vertical 10×".

## Aproximar e deslocar o perfil

- **Zoom:** gire a roda do mouse (ou faça pinça no trackpad) e a vista aproxima em torno do ponteiro. Segure {{key:Shift}} para aproximar apenas as estacas, ou {{key:Alt}} para aproximar apenas as cotas (isso muda o exagero). Com a vista de perfil em foco, as teclas de mais e de menos aproximam no meio.
- **Deslocar:** arraste com o botão direito ou o do meio do mouse, ou deslize com dois dedos no trackpad.
- **Ajustar:** clique duas vezes no perfil ou pressione {{key:F}} para mostrar o alinhamento inteiro de novo.

Editar um PIV mantém o zoom que você escolheu; a vista não volta ao ajuste.

Mova o ponteiro ao longo do perfil: a barra mostra a estaca, as cotas do terreno e do projeto, o greide e o corte ou aterro ali, e um ponto acompanha no alinhamento na planta.

## Começar o perfil de projeto

1. No painel direito, em **Perfil de projeto**, clique em {{ui:Começar do terreno}}.
   Dois PIVs são colocados no terreno nas duas extremidades do alinhamento, ligados por um greide reto. A barra de status diz "Perfil de projeto começado no terreno nas duas extremidades. Ligue Adicionar PIVs e clique para acrescentar quebras de greide; dê um comprimento de curva na tabela."

Se o alinhamento não cruza a superfície, aparece "Este alinhamento não tem terreno sob ele para começar." Então adicione PIVs clicando (na próxima seção).

## Adicionar PIVs

1. Pressione {{key:I}}, ou clique em {{ui:Adicionar PIVs}} na barra do perfil. O botão fica pressionado.
2. Clique no perfil onde quer uma quebra de greide. Um PIV é adicionado nessa estaca e cota, arredondado para 0.01, e fica selecionado.
3. Adicione quantos precisar, depois pressione {{key:I}} de novo para parar de adicionar.

Um clique onde já existe um PIV é recusado ("Já existe um PIV em …"). Os PIVs ficam sempre em ordem de estaca.

## Snap ao adicionar ou arrastar

O botão **Snap** da barra do perfil vem ligado. Enquanto estiver ligado, um PIV que você adiciona ou arrasta cai sobre o PIV, o ponto do terreno, a estaca de um PIV ou a linha do terreno mais próximos, e um rótulo ao lado do marcador diz qual. Segure {{key:Alt}} para um ponto livre, em qualquer lugar.

## Ajustar PIVs

- **Arraste** um PIV no perfil para movê-lo. Ele não pode passar pelos vizinhos. O movimento é uma etapa de desfazer.
- **Digite** valores exatos na tabela de PIVs no painel direito: **Estaca**, **Cota**, **Inclinação %** e **Curva L** (comprimento da curva vertical). Pressione {{key:Enter}} após cada um.
- **Escolha** um valor no perfil: o pequeno botão ao lado da estaca ou da cota de um PIV espera um clique na vista de perfil e preenche esse valor. O clique usa snap como Adicionar PIVs; segure {{key:Alt}} para um ponto livre; {{key:Esc}} cancela.
- **Inclinação %** é o greide da tangente que começa naquele PIV e vai até o próximo. Digitá-la move a cota do **próximo** PIV (sua estaca nunca se move). Se o próximo PIV estiver travado, a cota do PIV anterior é que se move.
- **Trave** um PIV com o cadeado no fim da sua linha. Um PIV travado não é arrastado, e uma edição de inclinação não o move. Se as duas extremidades de uma tangente estiverem travadas, a inclinação dela não pode mudar: a barra de status diz isso, e você precisa destravar uma extremidade primeiro. A trava é salva no arquivo.
- **Remova** um PIV com o x no fim da sua linha, ou selecione-o (clique nele) e pressione {{key:Delete}}. Quando a vista de perfil tem o foco, {{key:Backspace}} também o remove.

O primeiro e o último PIV nunca recebem uma curva.

## Curvas verticais

1. Digite um comprimento em **Curva L** para um PIV interno, por exemplo 200.
2. A curva é desenhada centrada no PIV. O perfil e o painel direito mostram o tipo (convexa ou côncava), L e K, as estacas e cotas do BVC e do EVC, e seu ponto alto ou baixo quando ele existe dentro da curva.

K é calculado a partir de L (K = L dividido pela diferença algébrica dos greides, em porcentagem). Você digita L; digitar K diretamente ainda não está disponível.

Se uma curva vertical não couber, uma caixa vermelha diz por quê: ela invade o PIV ou a curva anterior, ou ultrapassa o próximo PIV, e quanto espaço há naquele lado (uma curva precisa de metade do seu comprimento em cada lado do seu PIV). O botão dela define **a curva mais longa que cabe**, com o seu K, como uma etapa ({{key:Mod+Z}} desfaz). Ou afaste os PIVs.

## Ler os dados

Sob a tabela de PIVs, uma lista dá cada greide em porcentagem ("Greide 1: +1.25%") e cada curva, por exemplo "Convexa em 2+00.00: L 200.00, K 85.3, BVC 1+00.00 (253.10), EVC 3+00.00 (252.40)", depois "Ponto alto 1+62.40, 254.12".

Se os PIVs não alcançarem as duas extremidades do alinhamento, uma nota avisa. Um corredor é construído somente onde o perfil e o alinhamento se sobrepõem.

## Linhas de feição no perfil

As linhas de feição também aparecem na vista de perfil, para que você veja um meio-fio, uma valeta ou o topo de um muro em relação ao perfil da estrada.

- Onde uma linha de feição **cruza** o alinhamento, o perfil mostra um pequeno losango naquela estaca e cota, rotulado com o nome da linha e a cota dela ali (a própria cota da linha, calculada ao longo do segmento que cruza).
- Digite uma distância em {{ui:Ao lado, em até}} para desenhar também as linhas de feição que **correm ao lado** do alinhamento dentro dessa distância, como linhas tracejadas em suas próprias cotas. Vazio ou 0 mostra somente os cruzamentos.
- As marcas e os rótulos acompanham cada alteração: mova um vértice, digite um greide ou eleve a linha, e o perfil mostra as novas cotas de imediato.
- Clique no losango de um cruzamento para selecionar essa linha de feição; a linha selecionada é desenhada na cor de destaque.
- {{ui:Linhas de feição}} na barra do perfil oculta ou mostra todas. As duas configurações são salvas com o projeto.

## Pontos no perfil

**Pontos** na barra do perfil mostra os pontos de levantamento e de projeto em sua própria estaca e cota: um ponto para um ponto de levantamento, um losango para um ponto de projeto, cada um rotulado com seu número, estaca, afastamento (E ou D do alinhamento) e cota, e listado em uma tabela sob a barra. Escolha quais pontos: os que estão dentro de uma faixa de cada lado do alinhamento (50 ft ou 15 m até você mudar; a faixa padrão e a própria faixa deste alinhamento são duas caixas na barra), os pontos selecionados na planta (**Usar pontos selecionados**), ou um grupo de pontos. As estacas vêm do próprio alinhamento, incluindo as curvas; pontos além de qualquer extremidade ficam de fora e são contados. A figura acompanha os pontos: mova um e ele se move aqui. **CSV** baixa a tabela. As escolhas são salvas com o projeto.

Veja [Linhas de feição](topic:feature-lines).

## Próximo

- [Varrer um corredor viário](topic:corridor) ao longo do alinhamento e deste perfil.
- O perfil é gravado em LandXML junto com o alinhamento; veja [Trocar LandXML](topic:landxml).
