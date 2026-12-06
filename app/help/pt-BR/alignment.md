---
title: Traçar um alinhamento horizontal
summary: Desenhe um alinhamento pelos seus PIs, defina os raios das curvas e a estaca inicial, mova PIs e leia os dados da curva e a estaca e afastamento.
keywords: alinhamento, sem solução, curva não cabe, maior raio, menor raio, raio mínimo, velocidade de projeto, sobreposição, eixo, pi, curva horizontal, raio, estaqueamento, tangente, criar alinhamento, layout do alinhamento, pc, pt, estaca afastamento
from: 81f61339
---

Um alinhamento no CivilCraft é uma cadeia de tangentes ligadas por pontos de interseção (PIs), com uma curva circular em qualquer PI interno que tenha um raio. Ele é estaqueado a partir de uma estaca inicial que você escolhe. Um projeto pode ter vários alinhamentos.

## Desenhar o alinhamento

1. Pressione {{key:A}} ou clique em {{ui:Alinhamento}} no grupo **Projeto**.
   A dica diz "Alinhamento: clique nos PIs em ordem. Enter ou clique duplo finaliza, Backspace remove o último, Esc cancela."
2. Clique no primeiro PI (o início do alinhamento).
3. Clique em cada PI seguinte, em ordem. Uma linha vermelha acompanha o ponteiro e mostra o comprimento e o rumo da tangente que você está desenhando, por exemplo "212.40 ft  N 63°12'05" E".
4. Clique no último PI (o fim do alinhamento).
5. Pressione {{key:Enter}}.
   O alinhamento é desenhado com estaqueamento e fica selecionado. A barra de status diz, por exemplo, "Alinhamento 1: 386.36 ft, curvas de raio 100 ft onde couberem. Edite os raios em Propriedades; Perfil (R) para projetar o greide."

Enquanto desenha: {{key:Backspace}} remove o último PI, {{key:Esc}} cancela, e arrastar em espaço vazio movimenta a visualização sem adicionar um PI.

:::warning
Finalize com {{key:Enter}}. Clique duplo também finaliza, mas nesta versão ele remove o PI em que você clicou duas vezes. Clique uma vez no último PI e depois pressione {{key:Enter}}.
:::

Todo PI interno recebe uma curva de 100 ft (30 m em projeto métrico), ou o maior raio inteiro que caiba na metade de cada tangente se 100 ft não couber. PIs muito agudos ou retos não recebem curva.

## Definir raios e coordenadas

Com o alinhamento selecionado, o painel direito mostra **Alinhamento**:

1. **Nome** e **Estaca inicial**. Digite uma estaca como `10+00` (pés) ou `0+500` (metros), ou como número simples. Veja [Unidades, estacas e formatos de número](topic:units-and-stations).
2. **Comprimento** e **Estaca final** são calculados para você.
3. A tabela **PIs** lista a **Leste** e a **Norte** de cada PI, e um **Raio** para cada PI interno. Digite um novo valor e pressione {{key:Enter}}.
   - Raio 0 cria um ponto de ângulo sem curva.
   - O primeiro e o último PI nunca têm raio.
   - O pequeno x no fim de uma linha remove esse PI (um alinhamento mantém pelo menos dois).
4. Leia a lista **Curvas**: para cada curva, as estacas PC e PT, o raio R, a deflexão Δ e o sentido (esquerda ou direita), o comprimento L, a tangente T, a externa E e a corda.
5. A linha abaixo das curvas dá o rumo da primeira tangente.

## Quando uma curva não cabe

Se as curvas precisam de mais tangente do que existe entre seus PIs, o alinhamento não tem solução: ele não é desenhado corretamente até você corrigir, e fica de fora das exportações LandXML. Uma caixa vermelha explica o motivo, em números, e oferece o que caberia:

- "As curvas nos PI 2 e PI 3 precisam de 240.00 ft de tangente entre elas (130.00 + 110.00), mas os PIs estão a 180.00 ft de distância." — ou, quando só uma delas tem curva, "A curva no PI 2 precisa de 240.00 ft de tangente em direção ao PI 1 …".
- Um botão para cada PI define **o maior raio que cabe** ali, mantendo a outra curva como está (ele também precisa caber na outra tangente do PI). Quando os dois PIs têm curvas, **Ambos** reduz os dois raios proporcionalmente para que se encontrem exatamente.
- Quando uma única curva é maior que a tangente, a caixa diz que nenhuma curva no outro PI cabe enquanto ela estiver desse tamanho.
- Um PI que volta em linha reta não pode receber curva; a caixa oferece **Sem curva no PI n**.

Cada botão é um passo: {{key:Mod+Z}} devolve os raios. Os raios oferecidos são arredondados para baixo em 0.01, para sempre caberem.

### Um raio mínimo de projeto

Digite um **Raio mínimo de projeto** (por exemplo, a partir da sua velocidade de projeto) para que cada curva seja verificada contra ele; deixe vazio para não verificar. Uma curva abaixo dele aparece com um botão para **o menor raio que atende ao mínimo**, quando esse raio cabe. Quando não cabe, a caixa diz isso e informa o maior raio que as tangentes permitem, para que você saiba mover um PI ou reduzir o mínimo.

## Mover PIs na planta

1. Com {{ui:Selecionar}} ativo, clique no alinhamento para selecioná-lo. Alças quadradas aparecem nos seus PIs.
2. Arraste uma alça. O alinhamento, seu estaqueamento, o perfil e o corredor acompanham.
3. Solte. O movimento é uma etapa de desfazer.

Adicionar um PI entre dois existentes ainda não está disponível: remova o alinhamento e desenhe-o de novo, ou digite novas coordenadas para os PIs que você tem.

## Ler estaca e afastamento

Mova o ponteiro sobre a planta. A barra de status mostra o alinhamento mais próximo (ou o selecionado) com a estaca e o afastamento, **L** ou **R** olhando para a frente da estaca, por exemplo "Alinhamento 1: Est 2+15.30, afastamento 18.42 R". Além de qualquer uma das extremidades, acrescenta "(além do fim)".

## O que é desenhado

Na planta, no DXF e no PDF: o eixo (tangentes como linhas, curvas como arcos verdadeiros), um traço a cada 50 ft (20 m), com um traço mais longo e um rótulo de estaca a cada 100 unidades, e traços de PC e PT rotulados com suas estacas.

## Excluir um alinhamento

Selecione-o e pressione {{key:Delete}}, ou clique em {{ui:Excluir}} na barra de ferramentas ou na parte inferior do painel direito. Seu perfil e seu corredor são excluídos junto. {{key:Mod+Z}} o traz de volta.

:::mac
Em teclado Mac, a tecla rotulada **delete** é {{key:Backspace}} para o navegador e não exclui uma seleção. Pressione {{key:Delete}} (Fn e delete), ou use o botão {{ui:Excluir}}.
:::

## Próximo

- [Projetar um perfil vertical](topic:profile).

## Velocidade e classe de projeto

Nas **Propriedades** do alinhamento, **Velocidade de projeto** (km/h ou mph) e **Classe de projeto** são mantidas com o alinhamento, salvas no projeto e gravadas no IFC (Pset_RoadDesignCriteriaCommon). Elas não são verificadas por si mesmas: para verificar um alinhamento contra uma norma nacional, use **Verificar contra uma norma nacional** (próxima seção), ou defina o **Raio mínimo** pela sua própria norma de projeto.

## Espirais

Uma curva pode ter uma espiral clotoide em qualquer extremidade: tangente, espiral, curva, espiral, tangente. Na tabela de PIs, digite um comprimento em **Espiral de entrada** e **Espiral de saída** para um PI que tenha raio. O PI permanece onde está; a curva se aproxima para abrir espaço, de modo que a distância tangencial cresce pelo deslocamento da espiral. Os dois comprimentos podem ser diferentes, e um PI com apenas um comprimento recebe espiral só naquela extremidade.

A lista de curvas então mostra TS, SC, CS e ST (tangente–espiral, espiral–curva, curva–espiral, espiral–tangente), com o ângulo da espiral θs, as distâncias tangenciais e a distância externa. As estacas seguem as espirais como em todo lugar. Espirais que juntas giram mais que a curva são recusadas, com o PI nomeado; uma espiral maior que a tangente permite é uma sobreposição, como para qualquer curva. A superelevação usa a espiral como sua transição (veja [Corredor](topic:corridor)).

## Verificar contra uma norma nacional

Nas **Propriedades** do alinhamento, **Verificar contra uma norma nacional** permite escolher uma norma e uma de suas categorias. Então o CivilCraft verifica a planta e o perfil de projeto do alinhamento e lista cada achado em **Problemas** e nesse bloco, indicando o número e onde ele está impresso (documento, edição, página, tabela ou seção).

O que é verificado, quando a norma dá um valor: um raio abaixo do mínimo, uma curva abaixo do limiar de transição sem transição ou com uma transição curta demais, a relação de raios e o comprimento reto entre curvas sucessivas, o greide máximo, e os raios de curvas convexas e côncavas (um raio abaixo do raio normal é uma nota; abaixo do mínimo, um aviso).

Fontes, cada uma inserida a partir do documento que sua editora publica, em 25/11/2026:

- **ICTAAL**, edição 2015 com a atualização de 2021 (Cerema): categorias L1 e L2 para a pista principal, e as classes de ramo e de rampa do capítulo 5.
- **ICTAVRU**, reedição de março de 2009 (Certu, hoje Cerema): categorias A 80, A 100, U 60 e U 80.
- **ARP 1994**: nenhum valor é inserido. A edição de 1994 não está disponível como documento da sua editora, e os valores nunca são tirados de outras cópias.

O bloco também lista cada número usado para a categoria escolhida, com sua página, e o que não foi inserido. Cada norma informa que foi inserida a partir do documento publicado e **ainda não verificada por um engenheiro rodoviário**. Esta é uma verificação contra tabelas inseridas, não uma declaração de conformidade: o profissional habilitado decide, com a norma impressa em mãos. A declividade transversal, nos termos da própria norma, é usada apenas para dimensionar as transições. A estrutura comporta tabelas de outros países no mesmo formato.
