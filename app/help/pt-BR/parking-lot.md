---
title: "Layout de estacionamento"
summary: "Distribua vagas, corredores de circulação, vagas para deficientes e para vans, e ilhas dentro de um contorno; terraplene o estacionamento com caimentos para os ralos contra o terreno natural; depois pavimente e plante. Também disponível para um assistente."
keywords: "estacionamento, vaga, corredor, deficiente, acessível, van, ilha, ralo, caimento, greide, corte, aterro, pavimentação, blocos, plantio, árvores, terreno, nuvem de pontos, mcp, assistente"
from: a49f1f4c
---

Encaixe um estacionamento em um lote, em uma plataforma ou em uma linha de feição fechada, e obtenha as contagens, a terraplenagem e a pavimentação em um único passo.

## Montar o layout

1. Selecione um lote, uma plataforma ou uma linha de feição fechada na planta.
2. Abra **Superfície, Mais, Estacionamento...** (na faixa de opções: a guia {{ui:Implantação}}, grupo {{ui:Projeto do terreno}}).
3. Escolha as regras, o ângulo da vaga (90, 75, 60, 45, 30 graus ou paralelo) e os corredores de mão única ou de mão dupla. Os tamanhos de vaga, corredor e ilha começam pela tabela, e cada um pode ser digitado por cima.
4. Escolha **Montar layout**.

As fileiras correm ao longo da borda do contorno que dá o maior número de vagas (ou no ângulo que você digitar). Uma vaga só conta se estiver inteiramente dentro do contorno. Onde sobra espaço para uma fileira e um corredor, uma faixa de fileira simples é acrescentada. A janela lista os espaços, as vagas acessíveis e para vans, as ilhas, os ralos e a área por vaga, e a planta mostra as vagas, as vagas acessíveis com os seus corredores de acesso hachurados, as ilhas, as linhas de centro dos corredores e os ralos em camadas próprias (C-PARK-...), para que cheguem ao PDF, DXF e DWG.

## Vagas acessíveis

Com as regras dos Estados Unidos, a contagem segue a tabela 208.2 das Normas ADA de 2010 para as vagas previstas (uma em cada seis, arredondada para cima, é vaga para van), colocadas o mais perto possível do primeiro canto do contorno (a entrada), cada uma com um corredor de acesso; duas dividem um. Uma vaga mais estreita que a largura acessível, ou um caimento mais íngreme que 1:48 nas vagas acessíveis, aparece como problema. **Estes números foram digitados da norma como lembrada e não foram conferidos contra a norma impressa.** Os tamanhos típicos de vaga e corredor vêm de guias de projeto de estacionamentos e também não foram conferidos. Confira os dois, e o seu código local, antes de confiar neles. Escolha **Personalizado** para digitar a sua própria contagem de vagas acessíveis.

## Vagas no Reino Unido

A lista de {{ui:Regras}} também contém {{ui:Reino Unido (não verificado contra a norma)}}, {{ui:Austrália e Nova Zelândia (não verificado contra a norma)}}, {{ui:Europa continental, genérico (não verificado contra a norma)}}, {{ui:Reino Unido (Surrey)}} e {{ui:Reino Unido (Buckinghamshire, vagas para deficientes)}}. As duas regiões do Reino Unido nomeadas mostram de onde vem cada tamanho. Sob a nota da região, cada tamanho diz {{ui:Citado: <fonte>}} ou {{ui:Não conferida com a fonte impressa}}.

- **Reino Unido (Surrey)** usa o Healthy Streets for Surrey do Conselho do Condado de Surrey, seção 10.4: vaga de 2.4 x 4.8 m, vaga paralela de 2.0 x 6.0 m, vaga para deficientes de 2.8 x 4.8 m, com uma zona de 1.2 m compartilhada entre duas vagas para deficientes. Essa fonte não define as larguras de corredor, então elas são valores típicos, e isso é dito.
- **Reino Unido (Buckinghamshire, vagas para deficientes)** cita o guia de Blue Badge do Conselho de Buckinghamshire (Tabela 13) apenas para as vagas acessíveis: vaga fora da via ao lado da calçada de 3.8 x 5.1 m, paralela de 3.8 x 6.6 m, em ângulo na via pública de 3.3 x 5.1 m. A vaga padrão dele está marcada como não conferida com a fonte impressa.
- Em todas as regiões do Reino Unido, a contagem de vagas acessíveis fica em nenhuma: digite-a você mesmo depois de ler o seu código local.

Confira qualquer tamanho, e o seu código local, antes de confiar neles; digite por cima de qualquer tamanho na janela. Um estacionamento montado em uma região mantém essa região, e a nota de que os tamanhos não foram conferidos permanece sob o lote.

## Um sítio com o BimCraft

Um lote montado aqui pode ser enviado ao BimCraft, onde ele é uma laje de estacionamento real com as suas vagas desenhadas como curvas, e a sua região e o seu ângulo de vaga podem ser alterados nas Propriedades do BimCraft. Veja [Um sítio no CivilCraft e no BimCraft](topic:site-link).

## Caimentos para os ralos, corte e aterro

A menos que você desligue, o lote vira uma área de terraplenagem na área de trabalho de Paisagismo. Os ralos são colocados nas linhas de centro dos corredores, a cada cerca de 100 pés (30 m); a superfície sobe a partir de cada ralo no caimento que você informar (1.5 por cento para começar), de modo que cada ponto cai até o seu ralo mais próximo. O nível é escolhido para que o corte e o aterro do lote se equilibrem no terreno natural. O terreno natural é a superfície existente do projeto, que pode vir de pontos de levantamento, de LandXML, de uma nuvem de pontos lidar ou de escaneamento transformada em superfície, ou de curvas de nível. A janela mostra a estimativa de corte e aterro; os volumes do próprio projeto mostram o valor exato depois. A área de terraplenagem mantém a sua borda no terreno natural, então, onde a nova superfície difere do terreno na borda, você tem um degrau, e a janela diz de que tamanho ele é.

## Pavimentação e plantio

O contorno inteiro recebe uma pavimentação de blocos (um padrão de aparelho de tijolos que você pode alterar em Paisagismo, Elementos construídos), e cada ilha recebe um canteiro de arbustos e, onde ela é larga o bastante, uma árvore, tirada da lista de plantas. Depois disso, tudo é um objeto comum de Paisagismo: edite-o, ou escolha **Montar o layout de novo** para substituir o que o lote fez. Remover o lote remove o que ele fez.

## A partir de um assistente

O mesmo lote pode ser pedido por MCP: `parking_layout` faz uma prévia, `parking_build` grava, `parking_remove` retira um lote. Peça pelo nome do lote ou envie o contorno.

## O que não está feito

Não se verifica se os corredores chegam a uma rua. A pavimentação cobre o contorno inteiro, então a sua área inclui as ilhas. Materiais de pavimentação escolhidos na Biblioteca e um tipo da Biblioteca para as vagas não estão construídos; o padrão de pavimentação é o de Elementos construídos. A contagem de vagas acessíveis é feita apenas para as regras dos Estados Unidos; as outras regiões a deixam para você.
