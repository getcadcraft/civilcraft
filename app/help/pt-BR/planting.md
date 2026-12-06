---
title: "Plantas e tabelas de plantio"
summary: "Coloque plantas isoladas, canteiros preenchidos no espaçamento das plantas com mistura por porcentagem, e cercas vivas; rotule-os; conte-os em uma tabela de plantio para uma planilha ou para o TakeoffCraft."
keywords: "plano de plantio, tabela de plantio, canteiro, plantio em massa, cerca viva, árvore, arbusto, forração, espaçamento, espaçamento triangular, contagem de plantas, quantitativos, rótulos, copa, símbolos de plantas, ifc, levantamento de quantitativos"
from: 34560285
---

## Colocar plantas

1. Escolha uma planta em **Plantas**, à esquerda.
2. Clique em {{ui:Planta}}, depois clique na planta: cada clique coloca uma planta. Pressione {{key:Esc}} para parar.

O símbolo de uma planta é desenhado na sua abrangência na maturidade; Mais › {{ui:Mostrar no tamanho de plantio}} desenha cada planta no tamanho em que ela é plantada. As árvores ficam sobre o terreno sob elas: quando você terraplena o local depois, elas acompanham o terreno. Para fixar uma planta em uma elevação, digite-a em **Elevação** nas Propriedades.

## Canteiros de plantio

1. Escolha a planta principal, clique em {{ui:Canteiro}} e clique nos cantos do canteiro. Pressione {{key:Enter}} (ou clique de novo no primeiro canto) para fechá-lo.
2. O canteiro se preenche com essa planta no seu espaçamento, em padrão **triangular** (o usual: cada planta à mesma distância de outras seis), meio espaçamento para dentro da borda.
3. Nas Propriedades, **Adicionar uma planta** mistura a planta escolhida à esquerda. Defina a **% de participação** de cada planta: o canteiro recebe exatamente essa porcentagem de cada uma, espalhada por ele. **Misturar de novo** reembaralha onde elas ficam.

**Espaçamento** vazio usa o espaçamento próprio das plantas (ponderado pelas suas participações); digite um para usá-lo em todas as plantas. **Padrão** pode ser quadrado, e **Fileiras em** gira as fileiras.

## Cercas vivas

Escolha a planta da cerca, clique em {{ui:Cerca viva}}, clique ao longo da cerca e pressione {{key:Enter}}. As plantas são colocadas ao longo da linha no seu espaçamento, centralizadas para que as duas extremidades tenham a mesma margem. Uma cerca pode ter **duas fileiras, alternadas**, a uma distância definida.

## Rótulos

As plantas isoladas são rotuladas com a configuração de rótulo (`{name}` por padrão); digite o seu próprio rótulo para uma planta nas Propriedades. Os canteiros são rotulados com a contagem de cada planta, e as cercas vivas com as suas. Mais › {{ui:Rótulos das plantas}} liga e desliga os rótulos. Campos de rótulo: `{name}`, `{botanical}`, `{size}` (o recipiente), `{qty}`, `{height}`, `{spread}`, `{container}`.

**Estilos de rótulo.** Escolha como plantas, canteiros e cercas vivas são rotulados no painel de plantas, em {{ui:Estilo de rótulo para todas as plantas}}, ou dê a uma planta, a um canteiro ou a uma cerca viva o seu próprio estilo nas Propriedades em {{ui:Estilo de rótulo}}.

- **O texto do rótulo** é a configuração de rótulo acima, como antes.
- **Chave e contagem** dá a chave da planta e quantas dela o projeto tem, como `olea-europaea x12`. Um canteiro ou uma cerca viva mostra a sua própria contagem.
- **Nome botânico e nome comum** coloca o nome botânico sobre o nome comum, em duas linhas.
- **Chave em uma linha de chamada** dá apenas a chave, sempre em uma linha de chamada saindo da planta, para ler junto com a tabela de plantio.

Um rótulo que você digita para uma planta sempre prevalece sobre o estilo.

**Plantio denso.** Rótulos que se sobreporiam não se sobrepõem. Um rótulo fica no canto superior direito da planta quando há espaço; quando a sua caixa cruzaria outro rótulo, ele se move, em uma ordem definida, até o primeiro lugar livre, e recebe uma linha de chamada de volta para a sua planta. A ordem é fixa, então a mesma planta sempre dá os mesmos rótulos, e os rótulos de canteiros, áreas e cercas ficam onde estão, e os rótulos das plantas se mantêm afastados deles. Além de cerca de 500 rótulos de plantas em uma planta, os demais ficam no seu próprio lugar.

## A tabela de plantio

Mais › {{ui:Tabela de plantio…}} conta cada planta por espécie, somando plantas isoladas, canteiros e cercas vivas, com o seu tamanho de plantio. Salve-a como **CSV** ou **XLSX**, ou **Enviar para o TakeoffCraft**: um arquivo de quantitativos que o TakeoffCraft abre para precificar as plantas (com os quantitativos de elementos construídos e de irrigação ao lado).

## IFC

Mais › {{ui:Exportar IFC de paisagismo}} salva o paisagismo como um arquivo IFC (IFC 4.3) que um modelo BIM pode conter: cada planta é um `IfcGeographicElement` do tipo VEGETATION, tipificada pela sua espécie, com as propriedades da planta (nome botânico, tamanhos, resistência ao frio, água, luz), e cada canteiro e cerca viva é um elemento com as suas contagens, no terreno. O BimCraft abre-o ao lado da edificação.
