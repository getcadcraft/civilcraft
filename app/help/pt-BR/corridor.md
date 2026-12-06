---
title: "Varrer um corredor de estrada"
summary: "Ative um corredor para um alinhamento, defina os valores de faixa, acostamento e talude lateral, e leia as seções, as linhas de pé de talude e o movimento de terra que ele produz."
keywords: "junção, raio de meio-fio, raio de esquina, faixa de conversão, junção oblíqua, interseção, estrada encontra estrada, via lateral, junção em T, cruzamento, nível da plataforma, unir, encaixar, superelevação, super, inclinação, transição de abaulamento, tabela de taxas, declividade transversal, rotação, corredor, montagem, subconjunto, seção-tipo, estrada, faixa, acostamento, talude lateral, pé de talude, corte, aterro, seções, alvo, alvos, alvo de largura, alvo de elevação, alvo de deslocamento, alargamento, bordo do pavimento, seguir outro corredor"
from: b2f49c27
---

Um corredor varre uma seção-tipo simples (uma montagem) ao longo de um alinhamento e do seu perfil de projeto, terraplena-a no terreno natural e acrescenta o resultado à superfície proposta. Um alinhamento pode conter vários corredores em intervalos de estacas diferentes, e um corredor pode ser construído a partir de modelos reutilizáveis por estaca ([Modelos de corredor](topic:corridor-templates)). A montagem simples abaixo é igual nos dois lados; para dar a cada lado as suas próprias partes, veja [Construir cada lado a partir de partes](topic:corridor#build-each-side-from-parts).

## A montagem

Do eixo para fora, em cada lado:

1. uma **faixa** de determinada largura, descendo a partir do abaulamento na **declividade da faixa**
2. um **acostamento** de determinada largura na **declividade do acostamento**
3. um **talude lateral** a partir da borda do acostamento até encontrar o terreno: o **talude de corte** onde o terreno está acima, o **talude de aterro** onde está abaixo

Os valores iniciais são provisórios, não uma norma de projeto:

| Valor | Pés dos EUA | Metros |
|---|---|---|
| Largura da faixa | 12 ft | 3.6 m |
| Declividade da faixa | 2% | 2% |
| Largura do acostamento | 4 ft | 1.2 m |
| Declividade do acostamento | 4% | 4% |
| Talude de corte | 2 : 1 | 2 : 1 |
| Talude de aterro | 3 : 1 | 3 : 1 |
| Seção a cada | 10 ft | 5 m |

Os taludes laterais são horizontal para vertical (H:V): 3 : 1 significa 3 na horizontal para 1 na vertical.

## Construir o corredor

Você precisa de um alinhamento sem erros e de um perfil de projeto com pelo menos dois PIVs e nenhum erro.

1. Selecione o alinhamento.
2. No painel da direita, em **Corredor - deslocamentos de montagens de linhas de feição**, marque **Varrer uma montagem ao longo do perfil de projeto**.
   Os campos aparecem e o corredor é construído de imediato. A planta mostra as bordas da faixa e do acostamento e as linhas de pé de talude; com {{ui:Projetado (terraplenado)}} escolhido em **Exibição**, as curvas mostram o terreno novo.
3. Altere qualquer valor: **Largura da faixa**, **Declividade da faixa**, **Largura do acostamento**, **Declividade do acostamento**, **Talude de corte**, **Talude de aterro**, **Seção a cada**. Pressione {{key:Enter}} depois de cada um. O corte, o aterro e o espaçamento das seções devem ser maiores que 0.
4. Leia a linha abaixo dos campos, por exemplo "39 seções de 0+00.00 a 3+86.36; corte 240.2 jardas cúbicas, aterro 556.0 jardas cúbicas."

As seções são cortadas a cada passo de **Seção a cada**, nas extremidades, e no início e no fim de cada curva horizontal e vertical. Cada seção e as linhas que passam por elas (eixo, bordas da faixa e do acostamento, pé de talude) tornam-se linhas de quebra da superfície proposta.

Para desligar o corredor, desmarque a caixa. Os seus valores são mantidos para a próxima vez.

## Quando não constrói

Uma caixa vermelha abaixo dos campos diz o motivo:

| Mensagem | O que fazer |
|---|---|
| "O corredor precisa de um perfil de projeto sem erros." | Adicione PIVs, ou corrija as curvas verticais que se sobrepõem (veja [Projetar um perfil vertical](topic:profile)). |
| "O perfil de projeto não se sobrepõe ao alinhamento." | Mova os PIVs para o intervalo de estacas do alinhamento. |
| "O corredor precisa de pelo menos duas seções na superfície." | A maior parte do corredor está fora do terreno natural. |
| "4 taludes laterais saem da superfície antes de encontrar o terreno." | Perto da borda da superfície, o talude não consegue alcançar o terreno. Mantenha a estrada longe da borda, ou diminua ali a altura do aterro ou do corte. |
| "As linhas de pé de talude do corredor se cruzam (seções se sobrepõem, por exemplo na parte interna de uma curva fechada). Use um raio maior ou uma montagem mais estreita." | Seções na parte interna de uma curva acentuada se sobrepõem. Aumente o raio ou estreite a montagem. |

Um corredor com problema não é terraplenado e não conta no movimento de terra.

## Corredores e plataformas juntos

A superfície proposta é construída em ordem: primeiro todos os corredores, depois todas as plataformas. Onde a terraplenagem de uma plataforma se sobrepõe a um corredor, a plataforma prevalece. Onde um item posterior se sobrepõe a uma estrada, só a parte da estrada dentro da linha de pé de talude do item posterior é substituída; o restante da estrada, e qualquer linha de quebra do terreno que a estrada cruza, mantém a sua forma. Os volumes são calculados dentro de todas as linhas de pé de talude juntas; veja [Volumes de movimento de terra](topic:volumes).

## Superelevação

Em uma curva, a estrada pode se inclinar para o lado interno, de modo que o tráfego seja empurrado menos para fora. Marque **Superelevar as curvas** em **Superelevação** nas **Propriedades** do alinhamento:

- Cada curva circular recebe uma taxa **e** da tabela de taxas: a primeira linha cujo raio a curva alcança (uma linha com taxa vazia mantém o abaulamento normal). A tabela e a **Declividade relativa máxima** (0.5 % para começar) são provisórias, não uma norma: defina-as com os critérios de projeto da sua obra. Adicione ou remova linhas conforme precisar.
- As faixas giram em torno do eixo. Antes da curva, a faixa externa se nivela ao longo da **transição de abaulamento** (abaulamento normal ÷ e × transição de superelevação); depois, ao longo da **transição de superelevação** (largura da faixa × e ÷ a declividade), a faixa externa continua girando até que a estrada inteira fique inclinada em e para o lado interno. Dois terços da transição ficam antes da curva e um terço nela. Depois da curva, acontece o contrário.
- Um acostamento do lado baixo nunca é mais plano do que a sua faixa; do lado alto, mantém a sua própria declividade (ele gira).
- A tabela abaixo lista o raio, a taxa, a transição e a transição de abaulamento de cada curva, e onde a superelevação total começa e termina. O **diagrama de superelevação** desenha as declividades transversais das duas faixas ao longo das estacas (a faixa esquerda contínua, a direita tracejada).
- Uma curva curta demais para atingir a superelevação total, ou duas curvas cujas transições se sobrepõem, é indicada em uma caixa acima da tabela.

Seções, volumes, a vista 3D e as folhas mostram a estrada inclinada. Cada mudança é um passo: {{key:Mod+Z}} a desfaz.

## Alvos

Um alvo move um ponto de um lado da estrada até uma linha: a **Borda do pavimento** ou a **Borda do acostamento**, na **Esquerda** ou na **Direita**. Cada seção encontra a linha em ângulo reto com o eixo, indo para fora apenas daquele lado; um alvo à direita nunca move o lado esquerdo.

| Define | O que acontece onde uma seção encontra a linha |
|---|---|
| **Largura** | O ponto fica sobre a linha: a faixa (ou o acostamento) se alarga ou se estreita até ela, mantendo a sua declividade transversal. |
| **Elevação** | O ponto assume a elevação da linha ali, no seu próprio deslocamento: a declividade transversal da faixa (ou do acostamento) acompanha. |

A linha pode ser uma linha de feição (qualquer que seja o seu **Uso**) ou uma linha de outro corredor: o eixo dele, as bordas do pavimento, as bordas do acostamento ou as linhas de pé de talude. A linha de um corredor acompanha esse corredor: altere a outra estrada e esta acompanha. O CivilCraft constrói o outro corredor primeiro; dois corredores que se alvejariam em laço são recusados de um lado, e a tabela diz qual.

1. Selecione o alinhamento e ligue o seu corredor.
2. Em **Alvos**, clique em {{ui:Adicionar um alvo}}.
3. Escolha o **Lado**, o **Ponto**, o que ele **Define** e a **Até a linha**. Cada mudança é um passo de desfazer.

**Resultado** informa em quantas seções a linha foi atingida. As seções que não a alcançam (além das suas extremidades, ou onde ela fica atrás do eixo) mantêm os valores da montagem. Uma linha excluída deixa o corredor como estava antes do alvo, e a tabela informa isso. Um lado pode ter uma largura e uma elevação alvo para cada ponto.

## Construir cada lado a partir de partes

Ligue **Construir cada lado a partir de partes** nas configurações do corredor. Cada lado então tem a sua própria lista, do eixo para fora: faixas, um acostamento, uma sarjeta, um meio-fio, uma faixa ajardinada, uma calçada e, por último, o talude lateral até o terreno (com as suas próprias razões de corte e aterro). Comece com {{ui:Estrada rural}} ou {{ui:Via urbana}}, adicione e remova partes, mova-as com as setas e {{ui:Copiar}} um lado para o outro. Cada mudança é um passo de desfazer.

Uma declividade transversal é a queda para longe da estrada, então uma calçada que drena para a estrada tem valor negativo. Um meio-fio é uma face de altura que você informa, uma crista da largura que você informa e um desnível opcional na parte de trás. A superelevação gira todas as faixas da primeira linha; a sarjeta, o meio-fio, a faixa e a calçada pendem da borda das faixas como construídas. Os alvos ainda movem a extremidade das faixas e a última parte. As seções transversais marcam a linha de fluxo da sarjeta, o topo e o fundo do meio-fio, e o restante. Em uma curva com espirais, a transição é a própria espiral: abaulamento nivelado no TS, superelevação total no SC.

## Camadas do pavimento

Uma faixa, um acostamento, uma sarjeta, uma faixa ajardinada ou uma calçada pode ter a sua composição: sob a parte, {{ui:Adicionar uma camada}} acrescenta uma camada com nome, material, espessura e tipo (superfície, ligação, base, sub-base, reforço ou outro), de cima para baixo. As camadas não movem a superfície da estrada (o seu topo é a superfície de projeto); cada uma fica sob a sua parte, com a profundidade medida reta para baixo. As seções transversais desenham a base de cada camada como uma linha tracejada, e {{ui:Camadas do pavimento: quantidades}} lista a área em planta e o volume de cada camada (área ao longo do corredor a partir das suas seções, volume = área × espessura). A exportação IFC grava cada camada como o seu próprio elemento, com a sua espessura e o seu material (veja [Exportação e importação IFC](topic:ifc)). A espessura que você digita é sua: o CivilCraft não dimensiona pavimentos.

## Onde estradas encontram estradas, plataformas e caminhos

Com {{ui:Conectar as estradas e plataformas que ela encontra}} ligado (está ligado em todos os corredores), o CivilCraft une um corredor ao que ele encontra na planta:

- **Uma estrada que termina em outra estrada** (o fim do seu alinhamento está sobre a outra estrada, ou a até cerca de metade da largura do seu próprio pavimento da borda dessa estrada) é a via lateral de uma junção. A estrada encontrada abre a sua borda para o pavimento da via lateral: através da boca, o acostamento, o meio-fio, a faixa e a calçada são assentados na declividade transversal da faixa e desenhados como pavimento. A via lateral é assentada sobre a superfície da estrada principal onde as duas se sobrepõem, e suavizada para cima ou para baixo até ela na aproximação.
- **Duas estradas que se cruzam** são unidas da mesma forma nos dois lados. A estrada listada primeiro em Alinhamentos é a estrada de passagem; a outra segue a sua superfície através do cruzamento.
- **Uma estrada que termina em uma plataforma** (dentro dela, ou a até cerca de metade da largura do seu pavimento da sua borda) chega ao nível da plataforma e é suavizada até ele na aproximação.
- **Um caminho** (Paisagismo › Elementos construídos) para na borda externa de uma estrada, no nível da calçada ou do acostamento ali, em vez de passar por cima da estrada. Um caminho que cruza uma estrada vira duas partes. Um fim desenhado um pouco antes de uma estrada (dentro de duas vezes a largura do caminho) é prolongado até a sua borda.

As Propriedades informam o que cada corredor uniu, quanto foi elevado ou rebaixado ali e em que extensão. Essa extensão é o maior valor entre 10 m (30 ft) e vinte vezes a mudança, e nunca mais que 45% do corredor. **O perfil de projeto não é alterado**: a vista de perfil ainda mostra a linha de greide que você desenhou, e as seções, a superfície proposta, os volumes e a vista 3D mostram a estrada como unida. Para que a união seja exata por projeto, mova o último PIV para o nível que as Propriedades informam.

Desligue a chave em um corredor para deixá-lo exatamente como o seu perfil e a sua montagem dizem; então ele não participa de nenhuma junção, nem como via lateral nem como estrada de passagem. Estradas que se encontram quase alinhadas (abaixo de cerca de 20°) são deixadas de fora, assim como as trilhas.

### Raios de concordância, faixas de conversão e junções oblíquas

As esquinas de uma junção são arredondadas. Em **Junções** nas Propriedades de uma estrada, cada junção que ela encontra (como via lateral ou como estrada de passagem) tem um **Raio de concordância do meio-fio**, depois um raio por esquina. O retorno de uma esquina é o arco circular entre a borda do pavimento da via lateral e a da estrada de passagem: o comprimento da tangente é o raio dividido pela tangente de ψ/2, para o ângulo ψ entre as duas bordas; assim, em uma junção oblíqua a esquina aguda recebe um retorno mais longo do que a obtusa. Deixado vazio, o raio segue a interseção em planta das proximidades (Solos, estradas, levantamento, minas e ligações), ou 9 m (30 ft) quando não há nenhuma. Um raio que não cabe na estrada é reduzido, e as Propriedades informam isso.

A superfície dentro de cada retorno é terraplenada a partir da borda do pavimento da estrada de passagem, da borda do pavimento da via lateral e do arco entre elas (a sua elevação suavizada de um ponto de tangência ao outro); assim, as curvas, as seções transversais, os volumes e a vista 3D seguem a esquina arredondada. As partes de meio-fio e sarjeta não são levadas ao redor do retorno: ele é terraplenado no nível da faixa da estrada, prolongado na declividade transversal da faixa.

Uma **faixa de conversão** alarga o pavimento de uma estrada ao se aproximar de uma junção. Para cada aproximação (tráfego vindo de um lado ou do outro), escolha nenhuma faixa de conversão, uma faixa de conversão à esquerda ou uma à direita, e depois a sua largura, o comprimento da transição e o comprimento de armazenamento: nada antes da transição, a transição até a largura total, a largura total pelo comprimento de armazenamento até a junção. A borda do pavimento e tudo o que está fora dela se desloca para fora, terraplenado na declividade transversal da estrada, e o retorno do meio-fio daquele lado começa na borda alargada.

Estradas que se encontram em um ângulo diferente de 90° são unidas ao longo da borda da outra estrada nesse ângulo. Em 45° um retorno de meio-fio não pode ser assentado: as Propriedades informam isso, as esquinas permanecem retas e as estradas continuam unidas.

O que uma junção ainda não faz: não há ilhas; o meio-fio e a sarjeta não são desenhados ao redor de um retorno; uma faixa de conversão é só o alargamento (sem marcações); e um corredor construído a partir de modelos abre a sua borda do modo simples (uma valeta ou um muro na sua condição final é nivelado através da boca, sem bueiro). Para retornos de meio-fio em planta, triângulos de visibilidade e sinalização horizontal, veja [Solos, estradas, levantamento, minas e ligações](topic:soils-roads-survey-mines-links).

## O que ainda não foi construído

Alvos para a declividade do pé de talude ainda não estão disponíveis. Para um corredor que muda ao longo da estrada, com esquerda e direita separadas, use [Modelos de corredor](topic:corridor-templates). Veja [Ainda não implementado](topic:not-built-yet).
