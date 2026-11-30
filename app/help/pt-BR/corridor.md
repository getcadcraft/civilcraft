---
title: Varrer um corredor viário
summary: Ative um corredor para um alinhamento, defina os valores de faixa, acostamento e talude, e leia as seções, linhas de pé de talude e terraplenagem que ele produz.
keywords: entroncamento, raio de concordância, raio de canto, faixa de conversão, entroncamento oblíquo, interseção, via cruza via, via secundária, entroncamento em T, cruzamento, nível da plataforma, junção, amarração, superelevação, super, inclinação transversal, transição, afastamento, tabela de taxas, rotação, corredor, montagem, subconjunto, seção típica, via, faixa, acostamento, talude, pé de talude, seções, alvo, alvos, alvo de largura, alvo de cota, alvo de afastamento, alargamento, bordo da pista, seguir outro corredor
from: db36a597
---

Um corredor varre uma seção típica simples (uma montagem) ao longo de um alinhamento e do seu perfil de projeto, aterra-a no terreno natural e adiciona o resultado à superfície projetada. Um alinhamento pode ter vários corredores em intervalos de estacas diferentes, e um corredor pode ser construído a partir de modelos reutilizáveis por estaca ([Modelos de corredor](topic:corridor-templates)). A montagem simples abaixo é a mesma nos dois lados; para dar a cada lado suas próprias partes, veja [Construir cada lado a partir de partes](topic:corridor#build-each-side-from-parts).

## A montagem

Do eixo para fora, em cada lado:

1. uma **faixa** de uma dada largura, descendo a partir do abaulamento na **inclinação da faixa**
2. um **acostamento** de uma dada largura na **inclinação do acostamento**
3. um **talude lateral** a partir da borda do acostamento até onde encontra o terreno: o **talude de corte** onde o terreno está acima, e o **talude de aterro** onde está abaixo

Os valores iniciais são provisórios, não uma norma de projeto:

| Valor | Pés dos EUA | Metros |
|---|---|---|
| Largura da faixa | 12 ft | 3.6 m |
| Inclinação da faixa | 2% | 2% |
| Largura do acostamento | 4 ft | 1.2 m |
| Inclinação do acostamento | 4% | 4% |
| Talude de corte | 2 : 1 | 2 : 1 |
| Talude de aterro | 3 : 1 | 3 : 1 |
| Seção a cada | 10 ft | 5 m |

Os taludes laterais são em horizontal por vertical (H:V): 3 : 1 significa 3 na horizontal para 1 na vertical.

## Construir o corredor

Você precisa de um alinhamento sem erros e de um perfil de projeto com pelo menos dois PIVs e sem erros.

1. Selecione o alinhamento.
2. No painel direito, em **Corredor**, marque **Varrer uma montagem ao longo do perfil de projeto**.
   Os campos aparecem e o corredor é construído de imediato. A planta mostra as bordas da faixa e do acostamento e as linhas de pé de talude; com {{ui:Projetado (terraplenado)}} escolhido em **Exibição**, as curvas de nível mostram o novo terreno.
3. Altere qualquer valor: **Largura da faixa**, **Inclinação da faixa**, **Largura do acostamento**, **Inclinação do acostamento**, **Talude de corte**, **Talude de aterro**, **Seção a cada**. Pressione {{key:Enter}} após cada um. Corte, aterro e espaçamento de seções devem ser maiores que 0.
4. Leia a linha sob os campos, por exemplo "39 seções de 0+00.00 a 3+86.36; corte 240.2 jd³, aterro 556.0 jd³."

As seções são cortadas a cada passo de **Seção a cada**, nas extremidades, e no início e no fim de cada curva horizontal e vertical. Cada seção e as linhas que passam por elas (eixo, bordas da faixa e do acostamento, pé de talude) tornam-se linhas de quebra da superfície projetada.

Para desligar o corredor, desmarque a caixa. Seus valores são mantidos para a próxima vez.

## Quando ele não constrói

Uma caixa vermelha sob os campos diz o motivo:

| Mensagem | O que fazer |
|---|---|
| "O corredor precisa de um perfil de projeto sem erros." | Adicione PIVs, ou corrija curvas verticais sobrepostas (veja [Projetar um perfil vertical](topic:profile)). |
| "O perfil de projeto não se sobrepõe ao alinhamento." | Mova os PIVs para o intervalo de estacas do alinhamento. |
| "O corredor precisa de pelo menos duas seções na superfície." | A maior parte do corredor está fora do terreno natural. |
| "4 taludes laterais saem da superfície antes de encontrar o terreno." | Perto da borda da superfície, o talude não alcança o terreno. Mantenha a estrada afastada da borda, ou reduza a altura do aterro ou do corte ali. |
| "As linhas de pé de talude do corredor se cruzam (seções se sobrepõem, por exemplo na parte interna de uma curva fechada). Use um raio maior ou uma montagem mais estreita." | Seções na parte interna de uma curva acentuada se sobrepõem. Aumente o raio ou estreite a montagem. |

Um corredor com problema não é terraplenado e não conta na terraplenagem.

## Corredores e plataformas juntos

A superfície projetada é construída em ordem: primeiro todos os corredores, depois todas as plataformas. Onde a terraplenagem de uma plataforma se sobrepõe a um corredor, a plataforma prevalece. Onde um item posterior se sobrepõe a uma estrada, só a parte da estrada dentro da linha de pé de talude do item posterior é substituída; o restante da estrada, e qualquer linha de quebra do terreno que a estrada cruza, mantém a sua forma. Os volumes são calculados dentro de todas as linhas de pé de talude juntas; veja [Volumes de terraplenagem](topic:volumes).

## Superelevação

Em uma curva a estrada pode se inclinar para dentro, de modo que o tráfego é empurrado menos para fora. Marque **Superelevar as curvas** em **Superelevação**, nas **Propriedades** do alinhamento:

- Cada curva circular recebe uma taxa **e** da tabela de taxas: a primeira linha cujo raio a curva alcança (uma linha com taxa vazia mantém o abaulamento normal). A tabela e o **Greide relativo máximo** (0,5 % para começar) são provisórios, não uma norma: defina-os com seus próprios critérios de projeto. Adicione ou remova linhas conforme precisar.
- As faixas giram em torno do eixo. Antes da curva, a faixa externa se achata ao longo do **afastamento** (abaulamento normal ÷ e × transição); depois, ao longo da **transição** (largura da faixa × e ÷ o greide), a faixa externa continua girando até que toda a estrada incline com e para dentro. Dois terços da transição ficam antes da curva e um terço sobre ela. Depois da curva, o mesmo acontece em sentido inverso.
- Um acostamento do lado baixo nunca é mais plano que sua faixa; no lado alto, ele mantém a própria inclinação (rola sobre).
- A tabela abaixo lista o raio, a taxa, a transição e o afastamento de cada curva, e onde a superelevação plena começa e termina. O **diagrama de superelevação** desenha as inclinações transversais das duas faixas ao longo das estacas (a faixa esquerda contínua, a direita tracejada).
- Uma curva curta demais para atingir a superelevação plena, ou duas curvas cujas transições se sobrepõem, é indicada em uma caixa acima da tabela.

Seções, volumes, a visualização 3D e as folhas mostram a estrada inclinada. Cada alteração é uma etapa: {{key:Mod+Z}} a desfaz.

## Alvos

Um alvo move um ponto de um lado da estrada até uma linha: a **Borda da pista** ou a **Borda do acostamento**, na **Esquerda** ou na **Direita**. Cada seção encontra a linha em ângulo reto com o eixo, indo para fora somente naquele lado, de modo que um alvo à direita nunca move o lado esquerdo.

| Define | O que acontece onde a seção encontra a linha |
|---|---|
| **Largura** | O ponto fica sobre a linha: a faixa (ou o acostamento) se alarga ou se estreita até ela, mantendo sua inclinação transversal. |
| **Cota** | O ponto assume a cota da linha ali, no seu próprio afastamento: a inclinação transversal da faixa (ou do acostamento) acompanha. |

A linha pode ser uma linha de feição (qualquer que seja seu **Uso**) ou uma linha de outro corredor: seu eixo, bordas da pista, bordas do acostamento ou linhas de pé de talude. A linha de um corredor acompanha esse corredor: se você alterar a outra estrada, esta acompanha. O CivilCraft constrói primeiro o outro corredor; dois corredores que se tomariam como alvo em laço são recusados de um lado, e a tabela diz qual.

1. Selecione o alinhamento e ligue o corredor dele.
2. Em **Alvos**, clique em {{ui:Adicionar um alvo}}.
3. Escolha o **Lado**, o **Ponto**, o que ele **Define** e a **Até a linha**. Cada alteração é uma etapa de desfazer.

**Resultado** informa em quantas seções a linha foi alcançada. Seções que não a alcançam (além de suas extremidades, ou onde ela fica atrás do eixo) mantêm os valores da montagem. Uma linha excluída deixa o corredor como estava antes do alvo, e a tabela informa isso. Um lado pode ter uma largura e uma cota de alvo para cada ponto.

## Construir cada lado a partir de partes

Ative **Construir cada lado a partir de partes** nas configurações do corredor. Cada lado passa a ter sua própria lista, do eixo para fora: faixas, um acostamento, uma sarjeta, um meio-fio, uma faixa de plantio, uma calçada e, por último, o talude lateral até o terreno (com suas próprias razões de corte e aterro). Comece por {{ui:Estrada rural}} ou {{ui:Via urbana}}, adicione e remova partes, mova-as com as setas, e {{ui:Copiar}} um lado para o outro. Cada alteração é uma etapa de desfazer.

Uma inclinação transversal é a queda para longe da estrada, então uma calçada que drena em direção à estrada é negativa. Um meio-fio é uma face com a altura que você informar, um topo com a largura que você informar e uma queda opcional na parte de trás. A superelevação gira toda faixa na primeira linha; a sarjeta, o meio-fio, a faixa de plantio e a calçada pendem da borda das faixas como construídas. Os alvos ainda movem a extremidade das faixas e a última parte. As seções transversais marcam a linha de fluxo da sarjeta, o topo e a parte de trás do meio-fio, e o restante. Em uma curva com espirais, a transição é a própria espiral: abaulamento plano no TS, superelevação plena no SC.

## Camadas de pavimento

Uma faixa, um acostamento, uma sarjeta, uma faixa de plantio ou uma calçada pode ter sua composição de camadas: sob a parte, {{ui:Adicionar uma camada}} adiciona uma camada com nome, material, espessura e tipo (superfície, ligação, base, sub-base, reforço do subleito ou outro), de cima para baixo. As camadas não movem a superfície da estrada (seu topo é a superfície de projeto); cada uma fica sob sua parte, com a profundidade medida na vertical para baixo. As seções transversais desenham a base de cada camada como uma linha tracejada, e {{ui:Camadas do pavimento: quantidades}} lista a área em planta e o volume de cada camada (área ao longo do corredor a partir de suas seções, volume = área × espessura). A exportação IFC grava cada camada como seu próprio elemento, com sua espessura e material (veja [Exportação e importação IFC](topic:ifc)). A espessura que você digitar é sua: o CivilCraft não dimensiona pavimentos.

## Onde estradas encontram estradas, plataformas e caminhos

Com {{ui:Conectar as estradas e plataformas que ela encontra}} ligado (ele está ligado em todo corredor), o CivilCraft une um corredor ao que ele encontra na planta:

- **Uma estrada que termina em outra estrada** (o fim do seu alinhamento está sobre a outra estrada, ou a menos de cerca de metade da largura de pista própria da borda dessa estrada) é a via secundária de um entroncamento. A estrada que ela encontra abre sua borda para o pavimento da via secundária: na boca, o acostamento, o meio-fio, a faixa e a calçada são assentados na inclinação transversal da faixa e desenhados como pavimento. A via secundária é assentada sobre a superfície da via principal onde as duas se sobrepõem, e suavizada até ela na aproximação.
- **Duas estradas que se cruzam** são unidas do mesmo modo nos dois lados. A estrada listada primeiro em Alinhamentos é a via principal; a outra segue a superfície dela através do cruzamento.
- **Uma estrada que termina em uma plataforma** (dentro dela, ou a menos de cerca de metade da largura do pavimento da sua borda) chega ao nível da plataforma e é suavizada até ela na aproximação.
- **Um caminho** (Paisagismo › Pavimentação dura) para na borda externa de uma estrada, no nível do passeio ou do acostamento ali, em vez de ficar sobre a estrada. Um caminho que cruza uma estrada vira duas partes. Um fim desenhado um pouco antes de uma estrada (a menos de duas vezes a largura do caminho) é prolongado até a borda dela.

As Propriedades informam o que cada corredor uniu, quanto foi elevado ou rebaixado ali e em que comprimento. Esse comprimento é o maior entre 10 m (30 ft) e vinte vezes a variação, e nunca mais que 45% do corredor. **O perfil de projeto não é alterado**: a vista de perfil ainda mostra a linha de greide que você desenhou, e as seções, a superfície projetada, os volumes e a visualização 3D mostram a estrada como unida. Para tornar a junção exata por projeto, mova o último PIV para a cota que as Propriedades informam.

Desligue a chave em um corredor para deixá-lo exatamente como o perfil e a montagem dizem; ele então não participa de nenhum entroncamento, nem como via secundária nem como via principal. Estradas que se encontram quase alinhadas (abaixo de cerca de 20°) são deixadas em paz, assim como as trilhas.

### Raios de concordância, faixas de conversão e entroncamentos oblíquos

Os cantos de um entroncamento são arredondados. Em **Entroncamentos**, nas Propriedades de uma estrada, cada entroncamento que ela encontra (como via secundária ou via principal) tem um **Raio de concordância do meio-fio**, depois um raio por canto. A concordância de um canto é o arco circular entre a borda do pavimento da via secundária e a da via principal: o comprimento da tangente é o raio dividido por tan(ψ/2) para o ângulo ψ entre as duas bordas, de modo que, em um entroncamento oblíquo, o canto agudo recebe uma concordância mais longa que o obtuso. Deixado vazio, o raio segue a interseção em planta nas proximidades (Solos, estradas, levantamento, minas e ligações), ou 9 m (30 ft) quando não há nenhuma. Um raio que não cabe na estrada é reduzido, e as Propriedades informam isso.

A superfície dentro de cada concordância é terraplenada a partir da borda do pavimento da via principal, da borda do pavimento da via secundária e do arco entre elas (sua cota suavizada de um ponto de tangência ao outro), de modo que as curvas de nível, as seções transversais, os volumes e a visualização 3D acompanham o canto arredondado. As partes de meio-fio e sarjeta não são levadas em volta da concordância: ela é terraplenada no nível da faixa da estrada, prolongada na inclinação transversal da faixa.

Uma **faixa de conversão** alarga o pavimento de uma estrada à medida que ela se aproxima de um entroncamento. Para cada aproximação (tráfego de um lado ou do outro), escolha nenhuma faixa de conversão, uma faixa de conversão à esquerda ou uma à direita, depois sua largura, comprimento de afunilamento e comprimento de armazenamento: nada antes do afunilamento, o afunilamento até a largura total, a largura total pelo comprimento de armazenamento até o entroncamento. A borda do pavimento e tudo o que fica fora dela se desloca para fora, terraplenado na inclinação transversal da estrada, e a concordância do meio-fio daquele lado começa a partir da borda alargada.

Estradas que se encontram em ângulo diferente de 90° são unidas ao longo da borda da outra estrada naquele ângulo. Abaixo de **45°** não é possível assentar uma concordância de meio-fio: as Propriedades informam isso, os cantos permanecem retos e as estradas continuam unidas.

O que um entroncamento ainda não faz: não tem ilhas; o meio-fio e a sarjeta não são desenhados em volta de uma concordância; uma faixa de conversão é apenas o alargamento (sem marcações); e um corredor construído a partir de modelos abre sua borda do modo simples (uma valeta ou um muro em sua condição final é nivelado através da boca, sem bueiro). Para concordâncias de meio-fio em planta, triângulos de visada e sinalização horizontal, veja [Solos, estradas, levantamento, minas e ligações](topic:soils-roads-survey-mines-links).

## O que ainda não está construído

Alvos para o talude até o pé de talude ainda não estão disponíveis. Para um corredor que muda ao longo da estrada, com esquerda e direita separadas, use [Modelos de corredor](topic:corridor-templates). Veja [Ainda não implementado](topic:not-built-yet).
