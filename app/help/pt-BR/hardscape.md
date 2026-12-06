---
title: "Pavimentação, muros e degraus"
summary: "Pavimentação com caimento para um ralo ou uma declividade transversal, um padrão e a sua composição; caminhos que seguem o terreno; muros de arrimo e de jardim com sapatas escalonadas; meios-fios; rampas e degraus conferidos com os seus limites; saída em IFC."
keywords: "elementos construídos, pavimentação, blocos, pátio, terraço, caimento, ralo, declividade transversal, espinha de peixe, aparelho de tijolos, caminho, passeio, muro de arrimo, muro de jardim, sapata, arremate, meio-fio, borda, rampa, acessibilidade, degraus, escada, espelhos, pisos, patamar"
from: cd9e2386
---

Os elementos construídos são recalculados a partir do terreno toda vez, então acompanham o relevo e são regerados quando o terreno ou a sua linha se move. Arraste os seus cantos na planta como qualquer linha. Abra-os a partir de {{ui:Elementos construídos}} no grupo Paisagismo.

## Pavimentação

Clique nos cantos e pressione {{key:Enter}}. Nas Propriedades:

- **Nível**: vazio = a média do terreno sob ela.
- **Caimentos**: nível, uma **declividade transversal** (uma % em uma direção) ou **até um ralo**: o CivilCraft pede que você clique onde fica o ralo, e então cada canto sobe a partir do ralo no caimento. Setas na planta mostram os caimentos.
- **Padrão** (grade, aparelho de tijolos, espinha de peixe, aparelho corrido com um terço de deslocamento, cesta, alvenaria em fiadas com comprimentos aleatórios, lajota irregular, paralelepípedos ou pedras, pavers hexagonais) com o tamanho da peça, a junta e o ângulo. Os irregulares são iguais toda vez que você os desenha. Na cesta, o comprimento da peça define o bloco quadrado; nos pavers hexagonais, é a largura de canto a canto; lajotas e paralelepípedos desenham cerca de uma unidade de lado; **Largura da borda**. Em uma folha, juntas menores que um milímetro são deixadas de fora.
- A pavimentação faz parte da superfície proposta. As suas camadas (pavers, leito, base) vão para o IFC e para os quantitativos.

## Caminhos

Clique ao longo do caminho e pressione {{key:Enter}}. Ele segue o terreno, com a sua **Declividade transversal** para o lado direito. Um caminho mais inclinado que **Inclinação máxima permitida** é marcado com `!` na planta onde isso acontece, e as Propriedades dizem o quão inclinado ele fica.

Onde um caminho encontra uma estrada construída por um corredor, ele para na borda externa da estrada, no nível do passeio ou do acostamento ali, na superfície proposta e na vista 3D. Um caminho que cruza uma estrada é terraplenado e mostrado em dois trechos, e um fim desenhado a até duas vezes a largura do caminho antes da estrada é prolongado até a sua borda. A planta ainda mostra o caminho como você o desenhou, e o seu comprimento e a sua área contam a linha inteira. Veja [Varrer um corredor de estrada](topic:corridor).

## Muros

Clique ao longo do muro e pressione {{key:Enter}}. Um muro é **de arrimo** ou **livre**. Sem **Topo**, ele fica a sua **Altura** acima do terreno por toda a extensão; digite um topo para mantê-lo nivelado. A sua **sapata** fica a uma profundidade definida abaixo do terreno e desce em degraus inteiros, para que fique nivelada entre eles. As Propriedades informam o seu comprimento, as alturas, a área da face e os degraus da sapata; a planta rotula o topo e a base do muro (TW / BW) em cada extremidade.

:::warning
Um muro de arrimo com mais de 1.2 m (4 ft) de altura é sinalizado: um engenheiro o projeta.
:::

## Meios-fios

Clique ao longo do meio-fio e pressione {{key:Enter}}; defina a sua largura e a sua altura aparente.

## Rampas

Clique da base até o topo e pressione {{key:Enter}}. Os níveis vêm do terreno em cada extremidade, a menos que você os digite. Uma rampa ganha um patamar a cada desnível de 750 mm (2.5 ft) e é conferida com a **Inclinação máxima permitida** (1:12 para começar) e uma largura mínima; as Propriedades dizem o comprimento que ela precisaria ter.

## Degraus

Clique na face dianteira do degrau inferior, depois onde os degraus chegam ao topo, e pressione {{key:Enter}}. O número de espelhos vem da altura e do **Espelho maior**; o piso pela regra de conforto 2E + P ≈ 630 mm, nunca menor que o **Piso menor**; um patamar a cada **Espelhos por lance, no máximo**. As Propriedades dizem se eles cabem entre os dois pontos ou quanto mais comprimento precisam.

:::note
Os limites de rampas e degraus são padrões rotulados. Defina os que o seu código de obras exige.
:::

## Para fora do CivilCraft

- Mais › {{ui:Exportar IFC de paisagismo}}: pavimentação e caminhos como `IfcPavement`, muros como `IfcWall` (muros de arrimo como RETAININGWALL) com as suas camadas, meios-fios como `IfcKerb`, rampas como `IfcRamp`, degraus como `IfcStair` com os seus espelhos e pisos.
- A **Enviar para o TakeoffCraft** da tabela de plantio leva as áreas de pavimentação e os volumes das camadas, as áreas de face e os comprimentos dos muros, os comprimentos dos meios-fios e as contagens de degraus.
- A folha de detalhes desenha a seção de cada muro, a composição de cada pavimentação e cada lance de degraus. Veja [Folhas de paisagismo](topic:landscape-sheets).
