---
title: "Abrir um DWG ou DXF como linhas"
summary: "Abra o desenho linear de um desenho na planta, camada por camada, use as suas curvas de nível, polilinhas 3D e contornos fechados para a superfície, e transforme os seus blocos de pontos em pontos de levantamento."
keywords: "conferência de levantamento, cotas de texto, dwg, dxf, cad, desenho, linhas, curvas de nível, linhas de quebra, limite, polilinha, polilinha 3d, camadas, mapa base, topo, desenho de levantamento, blocos, referências de bloco, pontos de levantamento a partir de blocos, atributos, blocos de ponto, ponto de inserção"
from: 19e7b051
---

Um levantamento topográfico costuma chegar como um desenho: curvas de nível como polilinhas na sua elevação, linhas de quebra como polilinhas 3D, o contorno do sítio como uma polilinha fechada. O CivilCraft abre o **espaço modelo** do desenho como camadas na planta, e pode transformar essas linhas diretamente na superfície.

## Abrir o desenho

1. Clique em {{ui:Linhas}} no grupo **Superfície** (ou em {{ui:Abrir}}, ou solte o arquivo na planta) e escolha um arquivo `.dwg` ou `.dxf`. O desenho é lido neste computador; nada é enviado. São lidos DWG de 2000 a 2018 e DXF em ASCII.
2. A caixa **Linhas** lista as camadas do desenho que contêm linhas, formas fechadas ou pontos, e se elas têm **elevações**. Camadas desligadas no desenho começam desmarcadas. Texto, hachuras, cotas e outros objetos que não são linhas são contados e deixados de fora (a caixa diz quais).
3. Confira as **Unidades do desenho**. Quando o desenho informa as suas unidades, o CivilCraft as converte para as do projeto (milímetros em metros, metros em pés, polegadas em pés). Um desenho em pés é lido como pés de levantamento dos EUA sem escala: os dois diferem em 2 partes por milhão, e escalar coordenadas de plano estadual por essa diferença as deslocaria em pés. Quando o desenho não informa as suas unidades, os seus números são lidos nas unidades do projeto; escolha as unidades certas na lista se elas não estiverem corretas.
4. Em **Usar na superfície**, escolha o que cada camada dá à superfície (ou deixe **Apenas mostrar**). Camadas com nomes de curvas de nível (TOPO, CONT, CNTR) que têm elevações começam como linhas de quebra.
5. Clique em {{ui:Adicionar}}. As camadas aparecem sob **Camadas GIS** no painel à esquerda; cada uso é colocado na superfície. Cada parte é um passo próprio: {{key:Mod+Z}} as retira uma de cada vez.

## O que cada tipo de camada pode dar

| A camada contém | Usar na superfície |
|---|---|
| Curvas de nível (polilinhas em uma elevação) | Linhas de quebra na elevação própria das linhas, ou no campo ELEV |
| Polilinhas 3D | Linhas de quebra nas suas próprias elevações |
| Um contorno fechado | O limite da superfície (a maior forma fechada, ou a que você selecionou) |
| Pontos com uma elevação | Pontos de levantamento, descritos com o nome da camada |
| Linhas na elevação 0 (linhas de planta) | Nada: permanecem na planta como um desenho de base |

Um desenho que o CivilCraft gravou tem as suas linhas de feição como polilinhas 3D que lembram os seus arcos. A caixa então mostra **Linhas de feição**: deixe-a marcada para trazê-las de volta como linhas de feição com os seus arcos e usos (um passo de desfazer), ou desmarque-a para lê-las como linhas comuns, como qualquer outra camada.

Depois, use {{ui:Usar na superfície}} no menu da camada, em **Camadas GIS**, para fazer o mesmo com uma camada que você só mostrou.

## Pontos de levantamento a partir de blocos

Desenhos de levantamento costumam trazer os seus pontos como blocos: um pequeno símbolo em cada tiro, com atributos para o número do ponto, a descrição e a elevação. Quando o desenho tem referências de bloco, a caixa tem uma seção **Pontos de levantamento a partir de blocos**:

1. Marque os blocos a tomar (a tabela diz quantas referências cada um tem, em quais camadas, e quais atributos), ou marque camadas para tomar cada referência de bloco nelas.
2. Escolha de onde vem o **número**, a **descrição** e a **elevação** de cada ponto: um atributo, o nome do bloco ou da camada, os próximos números livres, ou a cota Z do ponto de inserção. O CivilCraft começa nos atributos prováveis (PT, DESC, ELEV e semelhantes), e pega a elevação de um atributo apenas quando os blocos estão em zero.
3. Escolha uma **Segunda leitura** apenas se os blocos trouxerem outro número que você queira manter no ponto (uma profundidade, uma espessura, um nível de água). Ela nunca é adivinhada: a escolha é sua, e "Nenhuma" não mantém segunda leitura. Um bloco cujo atributo não é um número não guarda nenhuma, e a linha de status diz quantos. A leitura fica no ponto como estava no bloco e é usada pelo método de contorno **Cokrigagem** (veja [Ler curvas de nível, elevações e declividades](topic:contours)).
4. Desmarque as camadas de linhas se quiser apenas os pontos, depois clique em {{ui:Adicionar}}.

Cada referência vira um ponto de levantamento no seu ponto de inserção. Apenas referências colocadas no espaço modelo contam; blocos aninhados dentro de outros blocos não. Números já existentes no projeto, ou usados duas vezes no desenho, recebem novos números depois do maior, e um atributo de elevação que não é um número deixa esse ponto sem elevação; a linha de status conta os dois casos. O desenho nunca é alterado, e cada ponto lembra o seu bloco: as suas Propriedades mostram **A partir do bloco** com o bloco, a camada e o identificador. Acrescentar os pontos é um passo só, então {{key:Mod+Z}} os retira todos.

## Cotas escritas como texto, e a conferência

Cotas pontuais escritas como texto (ou em um atributo de bloco que não é um bloco de ponto de levantamento) não são linhas. A seção **Cotas de levantamento e conferência** pode tomá-las como pontos de levantamento, e lista o que parece errado no desenho: unidades, sistema de coordenadas, distância da origem, curvas planas, cotas estranhas, pontos duplicados. Veja [Conferir um desenho de levantamento na importação](topic:survey-check).

## Como o desenho é lido

- Arcos, círculos, elipses, segmentos de polilinha com curvatura (bulge) e splines viram trechos retos curtos (a cada 5° no máximo).
- Referências de bloco são desenhadas onde estão colocadas, inclusive blocos aninhados; o que um bloco tem na camada 0 assume a camada da referência.
- Objetos desenhados em outro plano (uma direção de extrusão diferente) são colocados em coordenadas do mundo.
- Cada objeto recebe três campos: LAYER, TYPE (o tipo do objeto) e ELEV (a sua elevação quando todos os seus pontos têm uma só).
- As coordenadas são tomadas como estão: o desenho precisa usar as mesmas coordenadas do projeto (por exemplo, a mesma zona do plano estadual). Desenhos vinculados (xrefs) não são abertos: abra-os por conta própria.

:::tip
Um desenho de curvas de nível dá a melhor superfície com algumas cotas pontuais em topos de morros e em grotas, onde só as curvas deixam triângulos planos. Adicione-as como pontos de levantamento, ou a partir de uma camada de pontos do desenho.
:::
