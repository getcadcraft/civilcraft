---
title: "Terraplenar uma plataforma de edificação"
summary: "Desenhe uma plataforma plana, defina a sua elevação e os seus taludes de corte e aterro, e deixe o CivilCraft fazer o pé de talude até o terreno natural e adicioná-la à superfície proposta."
keywords: "muro de arrimo, muros de arrimo, lateral vertical, muro no lugar do talude, talude por lado, aterro, plataforma, plataforma de edificação, pé de talude, linha de feição, grupo de terraplenagem, talude de corte, talude de aterro, greide acabado, superfície proposta, terraplenagem de site"
from: ea5c7719
---

Uma plataforma é uma área plana em uma só elevação. A partir da sua borda, o CivilCraft terraplena para fora na sua declividade de corte onde o terreno está mais alto que a plataforma, e na sua declividade de aterro onde ele está mais baixo, até que o talude encontre o terreno natural. Essa linha de encontro é a linha de pé de talude. A plataforma e os seus taludes substituem o terreno natural dentro da linha de pé de talude para formar a superfície proposta.

## Desenhar a plataforma

Você precisa de uma superfície de terreno natural antes.

1. Pressione {{key:G}}, ou clique em {{ui:Plataforma}} (guia Implantação, grupo Projeto do terreno; no layout clássico, o grupo **Projeto**).
   A dica diz "Plataforma: clique nos seus cantos. Enter ou duplo clique finaliza, Backspace descarta o último, Esc cancela."
2. Clique nos cantos da plataforma em ordem, em qualquer sentido. Um contorno azul acompanha o ponteiro.
3. Pressione {{key:Enter}} depois do último canto (pelo menos três).
   A plataforma é desenhada e selecionada. Ela começa na elevação do terreno no seu meio, arredondada para 0.1, com um talude de corte de 2 : 1 e um talude de aterro de 3 : 1. A barra de status diz, por exemplo, "Plataforma 1 na elevação 254.3 (o terreno no seu meio), corte 2:1, aterro 3:1. Altere-os em Propriedades."

:::warning
Finalize com {{key:Enter}}. O duplo clique também finaliza, mas nesta versão ele descarta o canto em que você deu o duplo clique. Clique uma vez no último canto e depois pressione {{key:Enter}}.
:::

O contorno da plataforma não pode cruzar a si mesmo ("O contorno da plataforma cruza a si mesmo.").

## Definir elevação e taludes

Com a plataforma selecionada, o painel da direita mostra **Plataforma**:

1. **Nome**.
2. **Elevação**: a elevação plana da plataforma. Se os cantos tiverem elevações próprias (a tabela de cantos, ou uma rampa), alterar esse valor eleva ou rebaixa a plataforma inteira: cada canto se move a mesma quantidade.
3. **Talude de corte** e **Talude de aterro**, como H:V (2 significa 2 : 1). Ambos devem ser maiores que 0.
4. **Área da plataforma** e **Cantos** são mostrados como referência.

Pressione {{key:Enter}} depois de cada valor. A linha de pé de talude, a superfície proposta e os volumes são atualizados de imediato.

Sob os campos, uma linha diz, por exemplo, "Linha de pé de talude: 48 linhas de talude (20 em corte, 28 em aterro), a mais distante a 31.20 ft para fora." A planta mostra a linha de pé de talude e as linhas de talude em magenta.

## Como o pé de talude é encontrado

- As linhas de talude saem de cada borda em ângulo reto, cerca de a cada vigésimo do tamanho da plataforma.
- Nos cantos externos, elas se abrem em leque a cada 10°, para que o talude contorne a esquina.
- Nos cantos internos, uma linha segue a bissetriz, onde os taludes das duas bordas se encontram.
- Cada linha sobe na declividade de corte ou desce na declividade de aterro até atingir o terreno.

## Taludes por lado e muros de arrimo

Em **Lados e muros de arrimo** nas Propriedades de uma plataforma, uma praça ou uma berma, cada lado pode ser terraplenado do seu próprio jeito. O lado 1 vai do primeiro canto que você clicou até o segundo, o lado 2 do segundo ao terceiro, e assim por diante.

- **Todos os lados**: **Inclinado** usa os taludes de corte e aterro acima em todos os lados; **Vertical: muros de arrimo** põe um muro em cada lado.
- Por lado: **Taludes acima**, **Taludes próprios** (digite um talude de corte e um de aterro para aquele lado) ou **Vertical (muro de arrimo)**.
- Digite um talude como `3` ou `3:1` (horizontal para 1 vertical), `33%` ou `18.4°`; ele é mostrado como H:1. O **Talude de corte** e o **Talude de aterro** da própria plataforma aceitam o mesmo.
- Um lado vertical não tem aterro: um muro de arrimo segue a borda, da plataforma para baixo até o terreno natural (em aterro) ou do terreno para baixo até a plataforma (em corte). A **Espessura do muro** (0.3 m ou 1 ft para começar) é o quanto o terreno dá um degrau da borda da plataforma até o terreno natural. Os volumes de corte e aterro deixam de fora o aterro que esse lado não tem mais.
- Onde um muro encontra um lado inclinado, o talude contorna a extremidade do muro; dois muros se encontram em meia-esquadria.
- Sob os campos: o comprimento dos muros, a face exposta (altura × comprimento), a altura máxima e a média.

A planta desenha a face externa de cada muro com pequenos traços transversais e a sua altura nas duas extremidades e na mais alta (na camada de muros de arrimo, que também vai para o DXF e o DWG). A vista 3D mostra os muros como sólidos (Mostrar › Muros de arrimo), e as exportações GLB, OBJ e USD os incluem. As seções que cruzam a borda mostram o degrau.

**Avisos** (nas Propriedades e no painel de Problemas): um muro mais alto que **Avisar acima de uma altura de muro de** (1.0 m ou 3.3 ft para começar) "pode precisar de um muro projetado por engenheiro ou de uma licença; confira as regras locais", e, quando você digita o **Talude mais íngreme que o solo sustenta**, qualquer lado cujo talude de corte ou de aterro seja mais íngreme que isso. Eles são avisos: a terraplenagem é construída mesmo assim. Cada mudança é um passo para {{key:Mod+Z}}.

## Mover cantos

Selecione a plataforma e arraste uma alça quadrada em um canto. Cada arraste é um passo de desfazer. Acrescentar ou remover um canto ainda não está disponível: exclua a plataforma e desenhe-a de novo.

## Quando ela não terraplena

Uma caixa vermelha sob **Movimento de terra** nomeia a plataforma e o problema:

| Mensagem | O que fazer |
|---|---|
| "3 linhas de talude saem da superfície antes de encontrá-la: a plataforma está perto demais da borda da superfície ou alta/baixa demais." | Mova a plataforma para dentro, afastando-a da borda da superfície, ou aproxime a sua elevação do terreno. |
| "A linha de pé de talude se cruza (linhas de taludes de lados diferentes da plataforma se chocam). Refaça o contorno ou altere os taludes." | Típico de plataformas estreitas ou em L em corte profundo ou aterro alto. Alargue a plataforma, reduza a diferença ou torne os taludes mais íngremes. |
| "O contorno da plataforma cruza a si mesmo." | Refaça os cantos em ordem ao redor da plataforma. |

Uma plataforma com problema fica de fora da superfície proposta e dos volumes até ser corrigida.

## Ver o resultado

1. No navegador do projeto, em **Superfícies**, clique em {{ui:Projetado (terraplenado)}}. (No layout clássico, defina **Superfície** para ela em **Exibição**.)
   As curvas agora correm planas pela plataforma e seguem os taludes até a linha de pé de talude.
2. Passe o ponteiro sobre a plataforma: a barra de status mostra as elevações **Terreno** e **Terraplenado**.
3. Leia corte e aterro em **Movimento de terra**; veja [Volumes de movimento de terra](topic:volumes).

As plataformas são terraplenadas depois dos corredores, na ordem em que foram desenhadas. Uma plataforma posterior substitui qualquer coisa anterior dentro da sua própria linha de pé de talude.

## Excluir uma plataforma

Selecione-a e pressione {{key:Delete}} (no Mac, Fn e delete), ou clique em {{ui:Excluir}}.

## Não construído ainda

As plataformas são planas: plataformas inclinadas, linhas de feição com greide variável, bermas, e terraplenagem até uma distância ou um alvo de elevação ainda não estão disponíveis. Veja [Ainda não implementado](topic:not-built-yet).
