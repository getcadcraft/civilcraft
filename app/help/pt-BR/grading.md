---
title: Terraplenar uma plataforma de edificação
summary: Desenhe uma plataforma plana, defina sua cota e os taludes de corte e aterro, e deixe o CivilCraft fazê-la encontrar o pé de talude no terreno natural e incluí-la na superfície projetada.
keywords: muro de arrimo, muros de arrimo, lado vertical, muro em vez de talude, talude por lado, aterro, terraplenagem, plataforma, plataforma de edificação, pé de talude, linha de feição, grupo de terraplenagem, talude de corte, talude de aterro, cota acabada, superfície projetada, terraplenagem do lote
from: d4587b0a
---

Uma plataforma é uma área plana em uma cota. A partir da sua borda, o CivilCraft terraplena para fora com o seu talude de corte onde o terreno está mais alto que a plataforma e com o seu talude de aterro onde está mais baixo, até o talude encontrar o terreno natural. Essa linha de encontro é a linha de pé de talude. A plataforma e seus taludes substituem o terreno natural dentro da linha de pé de talude para formar a superfície projetada.

## Desenhar a plataforma

Você precisa de uma superfície de terreno natural antes.

1. Pressione {{key:G}}, ou clique em {{ui:Plataforma}} no grupo **Projeto**.
   A dica diz "Plataforma: clique nos cantos. Enter ou clique duplo finaliza, Backspace remove o último, Esc cancela."
2. Clique nos cantos da plataforma em ordem, em qualquer sentido. Um contorno azul acompanha o ponteiro.
3. Pressione {{key:Enter}} após o último canto (pelo menos três).
   A plataforma é desenhada e fica selecionada. Ela começa na cota do terreno no seu meio, arredondada a 0.1, com um talude de corte 2 : 1 e um talude de aterro 3 : 1. A barra de status diz, por exemplo, "Plataforma 1 na cota 254.3 (o terreno no meio), corte 2:1, aterro 3:1. Altere em Propriedades."

:::warning
Finalize com {{key:Enter}}. Clique duplo também finaliza, mas nesta versão ele remove o canto em que você clicou duas vezes. Clique uma vez no último canto e depois pressione {{key:Enter}}.
:::

O contorno da plataforma não pode se cruzar ("O contorno da plataforma se cruza.").

## Definir cota e taludes

Com a plataforma selecionada, o painel direito mostra **Plataforma**:

1. **Nome**.
2. **Cota**: a cota plana da plataforma. Se os cantos tiverem suas próprias cotas (a tabela de cantos, ou uma rampa), alterar a cota eleva ou rebaixa a plataforma inteira: todos os cantos se movem na mesma medida.
3. **Talude de corte** e **Talude de aterro**, em H:V (2 significa 2 : 1). Ambos devem ser maiores que 0.
4. **Área da plataforma** e **Cantos** são mostrados apenas para referência.

Pressione {{key:Enter}} após cada valor. A linha de pé de talude, a superfície projetada e os volumes são atualizados de imediato.

Sob os campos, uma linha diz, por exemplo, "Linha de pé de talude: 48 linhas de talude (20 em corte, 28 em aterro), a mais distante a 31.20 ft para fora." A planta mostra a linha de pé de talude e as linhas de talude em magenta.

## Como o pé de talude é encontrado

- Linhas de talude saem de cada borda em ângulo reto, cerca de a cada vigésimo do tamanho da plataforma.
- Nos cantos externos, elas se abrem a cada 10°, para que o talude contorne o canto.
- Nos cantos internos, uma linha corre pela bissetriz, onde os taludes das duas bordas se encontram.
- Cada linha sobe no talude de corte ou desce no talude de aterro até alcançar o terreno.

## Taludes por lado e muros de arrimo

Em **Lados e muros de arrimo**, nas Propriedades de uma plataforma, de uma plataforma de rampa ou de uma berma, cada lado pode ser terraplenado de seu próprio modo. O lado 1 vai do primeiro canto que você clicou até o segundo, o lado 2 do segundo ao terceiro, e assim por diante.

- **Todos os lados**: **Inclinado** usa os taludes de corte e aterro acima em todos os lados; **Verticais: muros de arrimo** põe um muro em cada lado.
- Por lado: **Taludes acima**, **Taludes próprios** (digite um talude de corte e um de aterro para aquele lado) ou **Vertical (muro de arrimo)**.
- Digite um talude como `3` ou `3:1` (horizontal para 1 vertical), `33%` ou `18.4°`; ele é mostrado como H:1. Os campos **Talude de corte** e **Talude de aterro** da própria plataforma aceitam o mesmo.
- Um lado vertical não tem aterro: um muro de arrimo corre ao longo da borda, da plataforma para baixo até o terreno natural (em aterro) ou do terreno para baixo até a plataforma (em corte). **Espessura do muro** (0.3 m ou 1 ft para começar) é o quanto o terreno dá degrau da borda da plataforma até o terreno natural. Os volumes de corte e aterro deixam de fora o aterro que esse lado não tem mais.
- Onde um muro encontra um lado inclinado, o talude contorna a extremidade do muro; dois muros se encontram em meia-esquadria.
- Sob os campos: o comprimento dos muros, a face exposta (altura × comprimento), a altura maior e a média.

A planta desenha a face externa de cada muro com pequenos traços transversais e sua altura nas duas extremidades e no ponto mais alto (na camada de muros de arrimo, que também vai para DXF e DWG). A visualização 3D mostra os muros como sólidos (Mostrar › Muros de arrimo), e as exportações GLB, OBJ e USD os incluem. Seções transversais da borda mostram o degrau.

**Avisos** (nas Propriedades e no painel **Problemas**): um muro mais alto que **Avisar acima de uma altura de muro de** (1.0 m ou 3.3 ft para começar) "pode precisar de um muro projetado ou de uma licença; verifique as regras locais", e, quando você digita o **Talude mais íngreme que o solo sustenta**, qualquer lado cujo talude de corte ou aterro seja mais íngreme que isso. São avisos: a terraplenagem ainda é construída. Cada alteração é uma etapa para {{key:Mod+Z}}.

## Mover cantos

Selecione a plataforma e arraste uma alça quadrada em um canto. Cada arraste é uma etapa de desfazer. Adicionar ou remover um canto ainda não está disponível: exclua a plataforma e desenhe-a de novo.

## Quando ela não terraplena

Uma caixa vermelha sob **Terraplenagem** nomeia a plataforma e o problema:

| Mensagem | O que fazer |
|---|---|
| "3 linhas de talude saem da superfície antes de encontrá-la: a plataforma está perto demais da borda da superfície ou alta/baixa demais." | Mova a plataforma para dentro, afastando-a da borda da superfície, ou aproxime sua cota do terreno. |
| "A linha de pé de talude se cruza (taludes de lados diferentes da plataforma se chocam). Refaça a forma da plataforma ou altere os taludes." | Típico de plataformas estreitas ou em L, em corte profundo ou aterro alto. Alargue a plataforma, reduza a diferença ou torne os taludes mais íngremes. |
| "O contorno da plataforma se cruza." | Desenhe os cantos de novo, em ordem, ao redor da plataforma. |

Uma plataforma com problema fica fora da superfície projetada e dos volumes até ser corrigida.

## Ver o resultado

1. Em **Exibição**, defina **Superfície** como {{ui:Projetado (terraplenado)}}.
   As curvas de nível agora correm planas pela plataforma e seguem os taludes até a linha de pé de talude.
2. Mova o ponteiro sobre a plataforma: a barra de status mostra as cotas **Terreno** e **Terraplenado**.
3. Leia corte e aterro em **Terraplenagem**; veja [Volumes de terraplenagem](topic:volumes).

As plataformas são terraplenadas depois dos corredores, na ordem em que foram desenhadas. Uma plataforma posterior substitui tudo o que existia antes dentro da sua própria linha de pé de talude.

## Excluir uma plataforma

Selecione-a e pressione {{key:Delete}} (em Mac, Fn e delete), ou clique em {{ui:Excluir}}.

## Ainda não implementado

As plataformas são planas: plataformas inclinadas, linhas de feição com greide variável, bermas e terraplenagem até uma distância ou uma cota de alvo ainda não estão disponíveis. Veja [Ainda não implementado](topic:not-built-yet).
