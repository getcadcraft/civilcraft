---
title: Plataformas de casa em terreno inclinado
summary: Terraplene uma plataforma em uma encosta: muros de arrimo como bordas da plataforma, o mapa de corte e aterro sombreado pela profundidade com cotas pontuais (planta e 3D), uma seção desenhada em qualquer lugar pelo terreno e pelo projeto, e rampas ou plataformas inclinadas para entradas de garagem.
keywords: plataforma, plataforma de casa, terreno inclinado, muro de arrimo, corte e aterro, mapa de corte e aterro, cotas pontuais, seção livre, linha de seção, desenhos da prefeitura, entrada de garagem, rampa, plataforma inclinada, greide, fator de empolamento, terraplenagem
from: dc717f35
---

Uma plataforma de casa é uma **plataforma** (**Projeto** › {{ui:Plataforma}}): um polígono plano em um nível, terraplenado no terreno. Quatro coisas ajudam em uma encosta.

## Muros de arrimo como bordas da plataforma

Selecione a plataforma e defina um lado como {{ui:Vertical (muro de arrimo)}} em vez de talude (**Propriedades** › {{ui:Lados e muros de arrimo}}, ou {{ui:Verticais: muros de arrimo}} para todos os lados de uma vez). A altura do muro é lida do terreno ao longo dele: topo no terreno, base na plataforma, mostrada nas duas extremidades e no ponto mais alto na planta, com um aviso quando ele é mais alto que o limite que você definiu. Muros e taludes podem ser misturados lado a lado.

## O mapa de corte e aterro

Marque {{ui:Mapa de corte e aterro}} em **Exibição**. A planta é sombreada conforme a profundidade do corte ou do aterro, em passos iguais (corte quente, aterro azul, quase nivelado em tom claro), com uma legenda; e as **cotas pontuais** são impressas sobre a plataforma: a variação de nível em pontos de uma grade, e o corte mais profundo e o aterro mais alto marcados com ▲. As células são as mesmas usadas pelos volumes de terraplenagem, então o mapa e os números sempre concordam.

Na visualização 3D, escolha **Corte e aterro** na lista de cores para distribuir as mesmas cores sobre o terreno e o projeto.

Um fator de empolamento ou de contração fica na ferramenta de diagrama de massas (**Projeto** › {{ui:Diagrama de massas}}); ele não é aplicado aos volumes de uma plataforma.

## Uma seção livre

Em **Superfície** › {{ui:Mais}}, escolha {{ui:Seção livre}}, clique nos pontos da linha de seção em qualquer lugar (ela pode se dobrar) e pressione {{key:Enter}}. Uma caixa de diálogo desenha a seção: o terreno natural, o projeto terraplenado (tracejado) e o corte e o aterro entre eles, sombreados, com suas áreas (o projeto conta somente dentro das plataformas e estradas). {{ui:Exagero vertical}} vem por padrão para caber no desenho; {{ui:Salvar como SVG}} e {{ui:Salvar como CSV}} oferecem um desenho para a prefeitura e os números. A seção também mostra o que a linha atravessa: camadas de modelos de terreno, tubos, estruturas, linhas que cruzam e volumes de edificações ([Cortar uma seção pelo modelo](topic:model-cut)).

## Rampas e plataformas inclinadas

Em **Superfície** › {{ui:Mais}}, escolha {{ui:Rampa ou plataforma inclinada}}, clique na extremidade baixa e depois na extremidade alta, pressione {{key:Enter}} e informe a largura, a cota na extremidade baixa e o greide. A plataforma é uma faixa cujos cantos carregam essas cotas (a aresta entre dois cantos corre com um greide constante), e ela se terraplena no terreno como qualquer plataforma. Os cantos de qualquer plataforma também podem ter suas próprias cotas, de modo que uma entrada de garagem, uma rampa ou um terraço inclinado é uma plataforma com uma cota em cada canto.
