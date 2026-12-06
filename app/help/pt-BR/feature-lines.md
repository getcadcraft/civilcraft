---
title: "Linhas de feição"
summary: "Desenhe linhas 3D que você terraplena vértice por vértice, faça deslocamentos escalonados delas e use-as como linhas de quebra do terreno ou como plataformas inclinadas no projeto."
keywords: "comandos de linhas de feição, executar e depois escolher, faixa de opções, adicionar ao terreno, adicionar ao grupo de feições, aplicar declividade à superfície, feição longitudinal, linhas da equipe, FLTRIM, FLEXTEND, FLBREAK, FLJOIN, FLREVERSE, FLTERRAIN, FLGROUP, FLOFFSET, FLSLOPE, FLLONG, FLTEAM, elemento de construção, linha de construção, linha de controle, linha oculta, linha de controle de valeta, faixa de domínio, alargamento, alvo, curva tangente, PI, ponto de interseção, curva quebrada, não tangente, concordância, aparar, estender, quebrar, unir, inverter, arco, curva, raio, arco 3D, hélice, meio-fio curvo, sobreposição de greide, sobreposição de elevação, setas de greide, linha de feição, greide, declividade, elevação, deslocamento escalonado, deslocamento, linha de quebra, meio-fio, valeta, berma, plataforma inclinada, pé de talude, terraplenagem, polilinha 3D"
from: 801453b9
---

Uma linha de feição é uma linha com uma elevação em cada vértice: um meio-fio, uma linha de fluxo de valeta, o topo de uma berma, a borda de uma plataforma inclinada. Você define as suas elevações por número ou por greide, copia-a para o lado com um degrau para cima ou para baixo, e escolhe o que as superfícies fazem com ela.

## Desenhar uma

1. Escolha **Superfície** › {{ui:Mais}} › {{ui:Linha de feição}}, ou pressione {{key:L}}.
2. Clique nos seus vértices na planta. Um clique sobre um ponto de levantamento assume o lugar e a elevação do ponto; em qualquer outro lugar, o vértice assume a elevação do terreno natural ali.
3. Pressione {{key:Enter}} para terminar uma linha aberta, ou clique de novo no primeiro vértice para fechá-la.

A nova linha fica selecionada e começa como uma linha de quebra do terreno natural, assentada sobre o terreno.

## Curvas

Uma curva em uma linha de feição é uma **curva tangente**: um arco que sai da linha antes dela e encontra a linha depois dela sem uma quina. Você a posiciona pelo seu **PI**, o canto onde as suas duas tangentes se encontram, como na ferramenta de Alinhamento. As suas extremidades ficam nas próprias elevações, o seu greide corre uniformemente ao longo do arco, e o seu comprimento é medido ao longo da curva.

**Enquanto desenha**

1. Com a ferramenta Linha de feição ligada, uma barra no canto superior esquerdo da planta mostra {{ui:Curva}}, {{ui:Raio}} e {{ui:Raio a partir de um ponto}}.
2. Pressione {{key:C}} (ou {{ui:Curva}}) para ligar as curvas. Digite o raio na barra e pressione {{key:Enter}}.
3. Clique nos vértices. Cada um que você clicar enquanto as curvas estiverem ligadas é um PI: quando a linha segue além dele, ele é arredondado com uma curva daquele raio, tangente à linha dos dois lados. A planta mostra a curva como ela ficará, e os PIs unidos por uma linha tracejada fina.
4. Para tirar o raio do desenho, em vez disso, posicione o vértice depois do PI, pressione {{key:R}} (ou {{ui:Raio a partir de um ponto}}) e clique em um ponto pelo qual a curva deve passar. Você pode fazer snap nele.
5. Pressione {{key:C}} de novo para voltar às tangentes retas. As curvas já posicionadas permanecem, e os vértices que você clicar depois são cantos simples. Você pode ligar e desligar as curvas quantas vezes quiser em uma mesma linha.

Se uma curva não cabe (o seu comprimento de tangente é maior que a linha ao lado dela, ou ela invadiria a curva seguinte), a linha aparece tracejada na cor de aviso, e {{key:Enter}} diz qual vértice é o problema. Use um raio menor ou avance mais antes do próximo vértice.

**Depois**, selecione a linha. As **Propriedades** têm uma tabela **Curvas (por PI)** com uma linha para cada canto e cada curva:

- Digite um **raio** para alterar uma curva. O PI e as duas tangentes permanecem onde estão; as extremidades da curva deslizam ao longo das tangentes, nos greides das próprias tangentes.
- Digite um raio em um canto simples para arredondá-lo.
- Esvazie a caixa para tirar a curva. O canto volta para o PI.
- A mira move o PI para um lugar que você clicar. O alvo pega o raio de um ponto pelo qual a curva deve passar.
- Na planta, arraste um PI (o pequeno triângulo) e a curva segue, ainda tangente.

A tabela também informa a deflexão de cada curva, o comprimento da tangente e o comprimento do arco. Na tabela de **Vértices**, uma curva é listada pelo seu **PI** (o vértice que você desenhou, onde as duas tangentes se encontram), com os seus PC e PT nas linhas ao lado, para as suas elevações e greides. Digite um **Raio** em qualquer vértice interno para arredondá-lo com uma curva tangente, sendo o vértice o PI, exatamente como nas propriedades de curva do alinhamento; altere o raio de uma curva existente na linha do seu PI; esvazie a caixa para tirar a curva, voltando ao vértice. Um raio que não cabe é recusado com a mesma mensagem da tabela acima. O primeiro e o último vértice não têm caixa de raio. Um desfazer desfaz qualquer uma dessas ações.

:::note
Uma curva que **não** é tangente (uma curva quebrada) ainda pode vir de um arquivo, ou de uma linha desenhada antes da versão 0.12 (a tabela **Vértices** não cria mais uma: um raio ali é sempre uma curva tangente no vértice). As **Propriedades** então informam quantas juntas não são tangentes e as marcam com um anel na planta. {{ui:Tornar tangente}} põe uma curva do mesmo raio no PI, onde as duas linhas se encontram. Onde um arco encontra outro arco com um ângulo, não há uma única resposta, então esse caso fica para você.
:::

As espirais não são construídas: as curvas de uma linha de feição são arcos circulares.

A linha selecionada mostra o raio de cada arco ao lado do seu greide. **Comprimento** é ao longo dos arcos em planta; **Comprimento 3D** também conta a subida e a descida. Os deslocamentos escalonados mantêm os arcos: um arco do lado externo de uma curva cresce, um do lado interno diminui, e um deslocamento além do centro de um arco é recusado.

As superfícies, a vista 3D e o DXF e o DWG tomam cada arco como pequenos trechos retos que ficam dentro de 0.01 da curva. O LandXML os mantém como arcos (veja **Arcos em outros arquivos** abaixo).

## Os comandos de linha de feição

As ferramentas que trabalham sobre uma linha de feição são comandos que você executa primeiro e depois aponta para uma linha, do mesmo jeito que outros programas de projeto civil fazem. Elas ficam no grupo **Linhas de feição** da guia {{ui:Implantação}} do {{ui:Ribbon civil}} (ao lado de {{ui:Plataforma}}, {{ui:Linha de feição}} e {{ui:Grupos de feições}}; o botão grande é {{ui:Adicionar ao terreno}}, os demais ficam na seta do grupo), em **Superfície** › {{ui:Mais}} na barra de ferramentas, na guia {{ui:Implantação}} também no {{ui:Desenho clássico}}, e digitados na linha de comando:

| Comando | Digitado | Escolhe | Depois |
|---|---|---|---|
| {{ui:Aparar linha}} | FLTRIM | uma linha | a linha contra a qual aparar, depois a parte a retirar |
| {{ui:Estender linha}} | FLEXTEND | uma linha | a linha até a qual estendê-la |
| {{ui:Quebrar linha}} | FLBREAK | uma linha | o lugar onde quebrá-la |
| {{ui:Unir linhas}} | FLJOIN | uma linha | a linha a unir a ela |
| {{ui:Inverter linha}} | FLREVERSE | uma linha | nada: ela é invertida |
| {{ui:Adicionar ao terreno}} | FLTERRAIN, ADDTOTERRAIN | uma ou várias linhas | um painel pequeno: um terreno ao qual adicioná-las, ou um novo terreno |
| {{ui:Adicionar ao grupo de feições}} | FLGROUP, ADDTOGROUP | uma ou várias linhas | um painel pequeno: um grupo, ou um novo grupo |
| {{ui:Deslocamento com desnível}} | FLOFFSET, STEPOFFSET | uma ou várias linhas | um painel pequeno: distância, desnível ou declividade |
| {{ui:Talude até a superfície}} | FLSLOPE, SLOPETOSURFACE | uma ou várias linhas | um painel pequeno: lado, declividade, superfície; cada linha em todo o seu comprimento quando várias são escolhidas |
| {{ui:Feição longitudinal}} | FLLONG, LONGITUDINAL | uma linha | um painel pequeno: um deslocamento que muda ao longo da linha |
| {{ui:Linhas da equipe}} | FLTEAM, TEAMLINES | uma linha | um painel pequeno: compartilhar, enviar, obter a versão da equipe, parar |

**Execute e depois escolha.** Inicie o comando; a linha de status diz o que clicar. Se uma linha de feição já estiver selecionada, ela é usada e nada mais é pedido. Para os comandos que recebem várias linhas, clique em cada linha (ela recebe um anel na planta; clique de novo para tirá-la) e depois pressione {{key:Enter}}; {{key:Esc}} cancela. Cada execução é um passo para {{key:Mod+Z}}, não importa quantas linhas tenha pegado.

**Nas Propriedades**, uma linha selecionada tem uma fileira compacta de botões **Ferramentas** que iniciam os mesmos comandos com essa linha já escolhida, e uma linha dizendo em quais terrenos e grupos de feições ela está.

## Aparar, estender, quebrar e unir

Execute {{ui:Aparar linha}}, {{ui:Estender linha}}, {{ui:Quebrar linha}}, {{ui:Unir linhas}} ou {{ui:Inverter linha}} (ou selecione uma linha e use a fileira **Ferramentas**):

| Botão | O que faz |
|---|---|
| {{ui:Aparar linha}} | Clique na linha contra a qual cortar, depois na parte da linha selecionada a retirar. A linha termina no cruzamento, na sua própria elevação ali. Uma parte retirada do meio deixa duas linhas. |
| {{ui:Estender linha}} | Clique na linha a alcançar. A extremidade mais próxima da linha selecionada é prolongada até encontrar essa linha: uma extremidade reta segue reta, um arco segue o seu próprio círculo. A elevação continua no greide próprio da extremidade. |
| {{ui:Quebrar linha}} | Clique onde cortar a linha em duas. Uma linha fechada é aberta ali. |
| {{ui:Unir linhas}} | Clique na linha a acrescentar a esta. As extremidades mais próximas são unidas. Se não se encontrarem, um segmento reto faz a ponte, e a mensagem diz a largura do vão e a diferença de elevação. |
| {{ui:Inverter linha}} | A linha corre no sentido contrário: as estacas começam pela outra extremidade e os greides mudam de sinal. |

Linhas e arcos são encontrados com exatidão, não nos pequenos trechos com que um arco é desenhado. Cada um destes é um passo para {{key:Mod+Z}}. Um pedaço cortado de uma linha permanece nos terrenos em que a sua linha estava (veja [Terrenos a partir de linhas de feição](topic:terrains)).

## Definir elevações e greides

As **Propriedades** listam os vértices com a sua distância ao longo da linha, a sua **Elevação** e o **Greide até o próximo** (em porcentagem). Digite um ou outro e pressione {{key:Enter}}:

- Uma elevação move apenas esse vértice.
- Um greide define a elevação na outra extremidade do seu segmento; os vértices depois dele permanecem onde estão, então o greide do próximo segmento muda.

Também nas **Propriedades**:

| Ação | O que faz |
|---|---|
| **Elevar ou rebaixar tudo em** | Soma a altura que você digitar a cada vértice. |
| {{ui:Elevações do terreno}} | Põe cada vértice de volta sobre o terreno natural (vértices fora da superfície mantêm as suas, e são listados). |
| {{ui:Um único greide, do primeiro ao último}} | Mantém a primeira e a última elevação e põe os vértices entre elas em um greide uniforme. |

A linha selecionada mostra as suas elevações nos vértices e os seus greides ao longo dos segmentos na planta. Arraste um vértice com {{ui:Selecionar}} para movê-lo; a sua elevação permanece.

## Deslocamentos escalonados

Execute {{ui:Deslocamento com desnível}} e escolha uma ou várias linhas. No seu painel, digite uma **Distância** (positiva à direita da direção da linha, negativa à esquerda), depois uma altura (para cima ou para baixo em) ou uma declividade em porcentagem, e clique em {{ui:Criar a linha deslocada}}. A cópia é uma nova linha de feição: por exemplo, a face de trás de um meio-fio 0.5 ft para o lado e 0.5 ft mais alta, ou a borda de uma valeta 6 ft para fora a 2 %. Uma distância que dobraria a cópia sobre si mesma em uma curva fechada é recusada.

## Aplicar declividade à superfície

Execute {{ui:Talude até a superfície}} e escolha uma ou várias linhas. No seu painel, escolha o **Lado**, o trecho da linha e a declividade (por exemplo 3:1), e gere a linha de pé de talude ou o contorno fechado do talude. Um talude corre em ângulo reto com a linha, para cima onde a superfície está mais alta e para baixo onde ela está mais baixa, até encontrar a superfície.

Em uma esquina no lado **externo** de uma curva, onde a linha se afasta do lado que você escolheu, o talude é varrido ao redor da esquina: um leque de linhas de talude em torno do ponto de canto, de modo que a linha de pé de talude é uma curva arredondada e não deixa um ponto agudo nem uma falha. No lado **interno** de uma curva, os dois taludes se cortam na esquina e a linha de pé de talude encontra a si mesma de forma limpa. Uma curva que já tem raio é seguida ao longo da sua curva, como antes.

## Greides e elevações na tela

Pressione {{key:E}}, ou marque **Greides e elevações nas linhas de feição** em **Exibição**, para ver o greide de cada linha de feição ao longo de cada segmento (com uma pequena seta apontando morro abaixo) e a sua elevação nos vértices. Eles aparecem só na tela: nada é acrescentado ao desenho, e o PDF, o DXF e o DWG permanecem como estão. Segmentos curtos e vértices apertados ficam sem rótulo até você dar zoom. A linha selecionada sempre mostra os seus próprios greides e elevações.

## Na vista de perfil

Uma linha de feição que cruza um alinhamento aparece na vista de perfil desse alinhamento, com o seu nome e a sua elevação no cruzamento; linhas que correm ao lado dela podem ser mostradas também. Veja [Projetar um perfil vertical](topic:profile).

## Elementos de construção

Um **elemento de construção** é uma linha usada apenas para projeto: uma linha de controle para o fundo de uma valeta, o pé ou o topo de um talude, um limite de faixa de domínio que a terraplenagem deve respeitar, uma linha que alarga um pavimento, ou uma forma pela qual você recorta. Marque **Elemento de construção** nas Propriedades da linha.

- Ele é desenhado **tracejado na sua própria cor** (violeta) na sua própria camada, C-GRAD-CONS.
- Ele **não terraplena nada**: não faz parte da superfície proposta e nunca é uma linha de quebra de um terreno, de um grupo de feições ou de um filtro de terreno (um filtro não o escolhe, e adicioná-lo a um terreno não acrescenta nada). Os seus volumes e áreas são zero.
- Ele **continua funcionando** como forma de recorte de limite, como forma de modelo de terreno e como alvo para um corredor ou um modelo de feição, onde quer que uma linha de feição possa ser escolhida. As listas de escolha o marcam como "(elemento de construção)".
- Você pode ocultá-lo. Em **Mostrar**, desmarque {{ui:Elementos de construção}} para limpar a tela. Uma linha oculta continua controlando todo modelo, alvo e recorte exatamente como antes; só a tela muda (e ela não pode ser clicada enquanto estiver oculta, então ligue-a de volta para selecioná-la).
- Ele é **deixado de fora das folhas impressas, do PDF, do DXF, do DWG e do LandXML** por padrão. As caixas de DXF/DWG e PDF têm {{ui:Incluir elementos de construção}}, desligada até você marcá-la. O LandXML nunca leva elementos de construção.
- Desmarque a caixa e a linha volta a ser uma linha comum, com o uso que tinha antes.
- Um **alinhamento** também pode ser um elemento de construção: marque **Elemento de construção** nas suas Propriedades. Ele é desenhado apenas como um eixo central tracejado, e os corredores e alvos continuam a usá-lo.

Versões antigas abrem o arquivo e mostram uma linha de construção como uma linha que apenas é desenhada.

Um corredor do tipo **Corredor - deslocamentos de montagens de linhas de feição** (veja [Corredores como objetos](topic:corridors#the-two-ways-to-build-a-corridor)) faz as suas bordas de faixa, acostamento e talude como linhas de feição deslocadas a partir do alinhamento; um corredor **por modelos** toma os seus pontos de modelos e pode usar uma linha de feição como alvo.

## O que as superfícies fazem com ela

Escolha o **Uso**:

| Uso | O que acontece |
|---|---|
| Linha de quebra do terreno natural | O terreno natural passa pela linha nas suas elevações, como uma linha de quebra desenhada. |
| Terraplenada no projeto | Uma linha **fechada** vira uma plataforma inclinada: a superfície proposta dentro dela é terraplenada até a sua borda. Marque **Pé de talude até o terreno** para fazer taludes de corte e aterro (horizontal para 1 vertical) da sua borda até o terreno, como uma plataforma faz; cada talude começa na elevação própria da borda ali. |
| Apenas desenhada | Ela permanece na planta e sai no DXF, no DWG e no PDF (camada C-GRAD-FEAT, polilinhas 3D), mas as superfícies a ignoram. |

Volumes, seções e a vista 3D incluem as linhas de feição terraplenadas no projeto, como as plataformas. Cada mudança é um passo: {{key:Mod+Z}} a desfaz.

## Grupos de feições

Uma linha de feição pode estar em qualquer número de [grupos de feições](topic:feature-groups). Execute {{ui:Adicionar ao grupo de feições}} e escolha uma ou várias linhas para colocá-las em um grupo, ou para criar um novo grupo a partir delas. As Propriedades de uma linha dizem em quais grupos ela está. O mesmo vale para [terrenos](topic:terrains): {{ui:Adicionar ao terreno}}.

## Feição longitudinal

Execute {{ui:Feição longitudinal}} e escolha uma linha. No seu painel, escolha o **Lado**, o trecho da linha, o deslocamento em cada extremidade e como as elevações mudam (por declividade, até elevações, por greide a partir de uma elevação, ou por declividade até uma elevação alvo). O resultado é uma nova linha de feição cuja distância da linha escolhida e cujas elevações mudam ao longo dela.

## Intervalo de traçado e etiquetas

Nas Propriedades de uma linha de feição:

- **Intervalo de traçado** acrescenta vértices ocultos ao longo dos segmentos retos da linha, nessa distância entre si (em branco = 10 ft, ou 3 m em um projeto métrico; 0 = desligado). Eles são usados apenas para triangular onde a linha é uma linha de quebra de um terreno ou do terreno natural, de modo que uma linha de 500 ft com dois vértices ao lado de uma linha com um vértice a cada 5 ft não cria mais triângulos longos e finos que mal se contornam. Os vértices ocultos nunca são armazenados como vértices da linha e nunca são mostrados, e as suas elevações seguem o greide do segmento. As curvas já estão em trechos curtos e são deixadas como estão. O valor é salvo com o arquivo; versões antigas o ignoram.
- **Etiqueta** é um texto livre, como *Lagoa 1*. {{ui:Adicionar por filtro…}} no menu de um terreno escolhe linhas pela etiqueta (veja [Terrenos a partir de linhas de feição](topic:terrains)).

## Compartilhar linhas com a sua equipe

Em um desenho aberto a partir dos seus arquivos na nuvem no CadCraft Studio, em um plano de equipe, as Propriedades do projeto (nada selecionado) têm uma seção **Equipe** com {{ui:Linhas da equipe…}}: as linhas que a sua equipe compartilhou, cada uma com a sua revisão, sem selecionar antes uma linha de feição. Para compartilhar uma linha, execute {{ui:Linhas da equipe}} (FLTEAM) e escolha-a; o seu painel compartilha, envia uma nova revisão, puxa a da equipe ou para de compartilhar. Fora dessa configuração, o painel diz o que ele precisa.

## Arcos em outros arquivos

| Arquivo | O que acontece com uma linha de feição com arcos |
|---|---|
| Projeto do CivilCraft | Mantida exatamente. |
| LandXML | Gravada como uma feição de planta de linhas e arcos com as suas elevações, e lida de volta com os seus arcos. Uma linha de feição de outro programa entra como **Apenas desenhada**: escolha o seu **Uso** para colocá-la em uma superfície. |
| DWG e DXF | Uma polilinha 3D não pode conter um arco, então a linha é gravada como pequenos trechos dentro de 0.01 de cada arco. O CivilCraft também anota no desenho quais trechos eram arcos: ao abrir o desenho como linhas, {{ui:Linhas de feição}} traz as linhas de volta como linhas de feição com os seus arcos. Outros programas veem uma polilinha 3D comum. |
