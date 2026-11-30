---
title: Linhas de feição
summary: Desenhe linhas 3D que você terraplena vértice por vértice, crie deslocamentos escalonados delas e use-as como linhas de quebra do terreno ou como plataformas inclinadas no projeto.
keywords: curva tangente, PI, ponto de interseção, curva quebrada, não tangente, concordância, aparar, estender, quebrar, unir, inverter, arco, curva, raio, arco 3D, hélice, meio-fio curvo, sobreposição de greide, sobreposição de cotas, setas de greide, linha de feição, greide, inclinação, cota, deslocamento escalonado, deslocamento, linha de quebra, meio-fio, valeta, berma, plataforma inclinada, pé de talude, terraplenagem, polilinha 3D
from: 0ed1e762
---

Uma linha de feição é uma linha com uma cota em cada vértice: um meio-fio, a linha de fluxo de uma valeta, o topo de uma berma, a borda de uma plataforma inclinada. Você define suas cotas por número ou por greide, copia-a para o lado com um degrau para cima ou para baixo, e escolhe o que as superfícies fazem com ela.

## Desenhar uma

1. Escolha **Superfície** › {{ui:Mais}} › {{ui:Linha de feição}}, ou pressione {{key:L}}.
2. Clique nos seus vértices na planta. Um clique sobre um ponto de levantamento toma o lugar e a cota do ponto; em qualquer outro lugar, o vértice recebe a cota do terreno natural ali.
3. Pressione {{key:Enter}} para finalizar uma linha aberta, ou clique no primeiro vértice de novo para fechá-la.

A nova linha fica selecionada e começa como linha de quebra do terreno natural, apoiada sobre o terreno.

## Curvas

Uma curva em uma linha de feição é uma **curva tangente**: um arco que deixa a linha antes dela e encontra a linha depois dela sem uma quebra. Você a posiciona pelo seu **PI**, o canto onde as duas tangentes se encontram, como na ferramenta Alinhamento. Suas extremidades ficam em suas próprias cotas, seu greide corre uniformemente ao longo do arco, e seu comprimento é medido sobre a curva.

**Durante o desenho**

1. Com a ferramenta Linha de feição ligada, uma barra no canto superior esquerdo da planta mostra {{ui:Curve}}, {{ui:Raio}} e {{ui:Radius from a point}}.
2. Pressione {{key:C}} (ou {{ui:Curve}}) para ligar as curvas. Digite o raio na barra e pressione {{key:Enter}}.
3. Clique nos vértices. Cada um que você clicar com as curvas ligadas é um PI: assim que a linha continua além dele, ele é arredondado com uma curva daquele raio, tangente à linha dos dois lados. A planta mostra a curva como ficará, e os PIs unidos por uma linha tracejada fina.
4. Para tirar o raio do desenho, coloque o vértice depois do PI, pressione {{key:R}} (ou {{ui:Radius from a point}}) e clique em um ponto por onde a curva deve passar. Você pode usar o snap nele.
5. Pressione {{key:C}} de novo para voltar às tangentes retas. As curvas já colocadas permanecem, e os vértices que você clicar depois são cantos simples. Você pode ligar e desligar as curvas quantas vezes quiser em uma mesma linha.

Se uma curva não couber (seu comprimento de tangente é maior que a linha ao lado, ou ela invadiria a próxima curva), a linha aparece tracejada na cor de aviso e {{key:Enter}} indica qual vértice. Use um raio menor ou avance mais antes do próximo vértice.

**Depois**, selecione a linha. As **Propriedades** têm uma tabela **Curvas (por PI)** com uma linha para cada canto e cada curva:

- Digite um **raio** para alterar uma curva. O PI e as duas tangentes permanecem onde estão; as extremidades da curva deslizam ao longo das tangentes, nos greides próprios das tangentes.
- Digite um raio em um canto simples para arredondá-lo.
- Esvazie a caixa para tirar a curva. O canto volta ao PI.
- A mira move o PI para um lugar que você clicar. O alvo toma o raio de um ponto por onde a curva deve passar.
- Na planta, arraste um PI (o pequeno triângulo) e a curva acompanha, sempre tangente.

A tabela também dá a deflexão, o comprimento de tangente e o comprimento do arco de cada curva. Na tabela **Vértices**, uma curva é listada pelo seu **PI** (o vértice que você desenhou, onde as duas tangentes se encontram), com seus PC e PT nas linhas ao lado para suas cotas e greides. Digite um **Raio** em qualquer vértice interno para arredondá-lo com uma curva tangente, sendo o vértice o PI, exatamente como nas propriedades de curva do alinhamento; altere o raio de uma curva existente na linha do seu PI; esvazie a caixa para tirar a curva, voltando ao vértice. Um raio que não cabe é recusado com a mesma mensagem da tabela acima. O primeiro e o último vértice não têm caixa de raio. Uma etapa de desfazer desfaz qualquer uma dessas ações.

:::note
Uma curva que **não** é tangente (uma curva quebrada) ainda pode vir de um arquivo, ou de uma linha desenhada antes da versão 0.12 (a tabela **Vértices** não cria mais uma: um raio ali é sempre uma curva tangente no vértice). **Propriedades** então informa quantas juntas não são tangentes e as circula na planta. {{ui:Make tangent}} coloca uma curva de mesmo raio no PI onde suas duas linhas se encontram. Quando um arco encontra outro arco em um ângulo, não há uma única resposta, então esse caso fica para você.
:::

Espirais não são construídas: as curvas de uma linha de feição são arcos circulares.

A linha selecionada mostra o raio de cada arco ao lado do seu greide. **Comprimento** é ao longo dos arcos na planta; **Comprimento 3D** também conta a subida e a descida. Os deslocamentos escalonados mantêm os arcos: um arco do lado externo de uma curva cresce, um do lado interno diminui, e um deslocamento além do centro de um arco é recusado.

As superfícies, a visualização 3D, o DXF e o DWG tratam cada arco como pequenos trechos retos que ficam a até 0,01 da curva. O LandXML os mantém como arcos (veja **Arcos em outros arquivos** abaixo).

## Aparar, estender, quebrar e unir

Selecione uma linha de feição. Em **Aparar, estender, quebrar, unir** nas **Propriedades**:

| Botão | O que faz |
|---|---|
| {{ui:Trim}} | Clique na linha contra a qual cortar, depois na parte da linha selecionada a remover. A linha termina no cruzamento, na sua própria cota ali. Uma parte retirada do meio deixa duas linhas. |
| {{ui:Extend}} | Clique na linha a alcançar. A extremidade mais próxima da linha selecionada é prolongada até encontrar essa linha: uma extremidade reta segue reta, um arco segue o próprio círculo. A cota continua no greide próprio da extremidade. |
| {{ui:Break}} | Clique onde cortar a linha em duas. Uma linha fechada é aberta ali. |
| {{ui:Junção}} | Clique na linha a acrescentar a esta. As extremidades mais próximas são unidas. Se não se encontram, um segmento reto faz a ponte entre elas, e a mensagem diz quão larga era a falha e quão distantes estavam as cotas. |
| {{ui:Reverse}} | A linha passa a correr no sentido oposto: as estacas começam pela outra extremidade e os greides trocam de sinal. |

Linhas e arcos são tratados exatamente, não nos pequenos trechos com que um arco é desenhado. Cada uma dessas ações é uma etapa para {{key:Mod+Z}}. Um pedaço cortado de uma linha permanece nos terrenos em que sua linha estava (veja [Terrenos a partir de linhas de feição](topic:terrains)).

## Definir cotas e greides

**Propriedades** lista os vértices com sua distância ao longo da linha, sua **Cota** e o **Greide até o próximo** (em porcentagem). Digite um dos dois e pressione {{key:Enter}}:

- Uma cota move somente aquele vértice.
- Um greide define a cota na extremidade distante do seu segmento; os vértices depois dele permanecem onde estão, de modo que o greide do segmento seguinte muda.

Também nas **Propriedades**:

| Ação | O que faz |
|---|---|
| **Elevar ou rebaixar tudo em** | Soma a altura que você digitar a cada vértice. |
| {{ui:Elevações do terreno}} | Recoloca cada vértice no terreno natural (vértices fora da superfície mantêm os seus e são listados). |
| {{ui:Um único greide, do primeiro ao último}} | Mantém a primeira e a última cotas e coloca os vértices entre elas em um greide uniforme. |

A linha selecionada mostra suas cotas nos vértices e seus greides ao longo dos segmentos na planta. Arraste um vértice com {{ui:Selecionar}} para movê-lo; sua cota permanece.

## Deslocamentos escalonados

Em **Deslocamento escalonado**, digite uma **Distância** (positiva para a direita da direção da linha, negativa para a esquerda), depois uma altura (para cima ou para baixo em) ou um talude em porcentagem, e clique em {{ui:Criar a linha deslocada}}. A cópia é uma nova linha de feição: por exemplo, o dorso de um meio-fio 0,5 ft para o lado e 0,5 ft mais alto, ou a borda de uma valeta 6 ft para fora a 2%. Uma distância que faria a cópia se dobrar sobre si mesma em uma curva fechada é recusada.

## Greides e cotas na tela

Pressione {{key:E}}, ou marque **Greides e cotas em linhas de feição** em **Exibição**, para ver o greide de cada linha de feição ao longo de cada segmento (com uma pequena seta apontando para baixo) e sua cota nos vértices. Eles aparecem apenas na tela: nada é acrescentado ao desenho, e o PDF, o DXF e o DWG permanecem como estão. Segmentos curtos e vértices apertados ficam sem rótulo até você aproximar. A linha selecionada sempre mostra seus próprios greides e cotas.

## Na vista de perfil

Uma linha de feição que cruza um alinhamento aparece na vista de perfil desse alinhamento, com seu nome e sua cota no cruzamento; linhas que correm ao lado dela também podem ser mostradas. Veja [Projetar um perfil vertical](topic:profile).

## O que as superfícies fazem com ela

Escolha **Uso**:

| Uso | O que acontece |
|---|---|
| Linha de quebra do terreno natural | O terreno natural passa pela linha em suas cotas, como uma linha de quebra desenhada. |
| Terraplenada no projeto | Uma linha **fechada** vira uma plataforma inclinada: a superfície projetada dentro dela é terraplenada até sua borda. Ligue **Pé de talude até o terreno** para executar taludes de corte e aterro (horizontal por vertical 1) a partir da sua borda até o terreno, como faz uma plataforma; cada talude começa na cota da própria borda ali. |
| Somente desenhada | Ela fica na planta e sai no DXF, DWG e PDF (camada C-GRAD-FEAT, polilinhas 3D), mas as superfícies a ignoram. |

Volumes, seções e a visualização 3D incluem as linhas de feição terraplenadas no projeto, como as plataformas. Cada alteração é uma etapa: {{key:Mod+Z}} a desfaz.

## Intervalo de discretização e etiquetas

Nas **Propriedades** de uma linha de feição:

- **Intervalo de discretização** adiciona vértices ocultos ao longo dos segmentos retos da linha, afastados por esse valor (em branco = 10 ft, ou 3 m em projeto métrico; 0 = desligado). Eles são usados apenas para triangular onde a linha é uma linha de quebra de um terreno ou do terreno natural, de modo que uma linha de 500 ft com dois vértices ao lado de uma linha com um vértice a cada 5 ft não forma mais triângulos longos e finos que geram curvas de nível ruins. Os vértices ocultos nunca são guardados como vértices da linha e nunca aparecem, e suas cotas seguem o greide do segmento. As curvas já estão em pequenos trechos e são deixadas como estão. O valor é salvo com o arquivo; versões anteriores o ignoram.
- **Etiqueta** é texto livre, como *Lagoa 1*. {{ui:Adicionar por filtro…}} no menu de um terreno escolhe linhas pela etiqueta (veja [Terrenos a partir de linhas de feição](topic:terrains)).

## Compartilhar linhas com sua equipe

Em um desenho aberto a partir dos seus arquivos na nuvem no CadCraft Studio, em um plano de equipe, as Propriedades do projeto (sem nada selecionado) têm uma seção **Equipe** com {{ui:Linhas da equipe…}}: as linhas que sua equipe compartilhou, cada uma com sua revisão, sem precisar selecionar antes uma linha de feição. Selecione uma linha para compartilhá-la, enviar uma nova revisão, puxar a da equipe ou parar de compartilhar. Fora dessa configuração, a seção diz o que ela precisa.

## Arcos em outros arquivos

| Arquivo | O que acontece com uma linha de feição com arcos |
|---|---|
| Projeto do CivilCraft | Mantida exatamente. |
| LandXML | Gravada como uma feição de planta de linhas e arcos com suas cotas, e lida de volta com seus arcos. Uma linha de feição de outro programa entra como **Somente desenhada**: escolha seu **Uso** para colocá-la em uma superfície. |
| DWG e DXF | Uma polilinha 3D não pode conter um arco, então a linha é gravada como pequenos trechos a até 0,01 de cada arco. O CivilCraft também registra no desenho quais trechos eram arcos: ao abrir o desenho como traçado, {{ui:Linhas de feição}} traz as linhas de volta como linhas de feição com seus arcos. Outros programas veem uma polilinha 3D comum. |
