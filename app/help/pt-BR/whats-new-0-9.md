---
title: "Novidades na 0.9 (anterior)"
summary: "Modelos de corredor e de terreno, snaps e botões Escolher ao desenhar, análise SIG com uma tabela de atributos, estudo de sombra, produção solar, conforto e vento para um terreno, uma vista de Renderização 3D, e os complementos Nuvens de pontos e WaterWorks."
keywords: "novidades 0.9, versão anterior, novidades, notas de versão, modelos de corredor, modelos de terreno, editor de modelos, seção-tipo, vários corredores, snap, snaps, escolher, mover, copiar, girar, tangente, renderização, renderização 3d, análise sig, buffer, sobreposição, junção espacial, tabela de atributos, estilo por atributo, estudo de sombra, produção solar, utci, conforto ao ar livre, estudo de vento, openfoam, nuvens de pontos, las, laz, waterworks, vazão de incêndio, hidrante, idade da água, cloro, demandas, dicas, layout, registro de alterações, 0.8, 0.8.1, versão, novos recursos, chuva, pluvial, empoçamento, transbordamento, movimento de terra, equilíbrio, corte e aterro, transporte, melhor traçado, menor custo, alinhamento, lagoa de detenção, saída, rebaixamento, borda livre, progresso, levantamento, drone, pilha de material, endereço para terreno, lote, solo, inundação, estabilidade de taludes, bishop, recalque, junção, sinalização, distância de visibilidade, ajustamento, mínimos quadrados, poligonal, cava a céu aberto, modelo de blocos, enlace de rádio, fresnel, desvio, cruzamento, idiomas, problemas, ao vivo, dwg"
from: e3cdb109
---

Esta é a lista do que mudou no CivilCraft 0.9, em comparação com a 0.8.1. O CivilCraft 0.9 faz parte do CadCraft Studio 0.9 e dos seus oito aplicativos. As grandes partes são os modelos de corredor e de terreno, os snaps ao desenhar, a análise SIG, os estudos de sol, produção solar, conforto e vento de um terreno, e dois complementos: Nuvens de pontos e WaterWorks.

## Novo

### Modelos de corredor e de terreno

- **Modelos de corredor.** Abra {{ui:Superfície}} › {{ui:Mais}} › {{ui:Modelos de corredor…}} (ou digite {{cmd:TEMPLATES}}). Um modelo é uma pequena seção transversal com componentes, deslocamentos, declividades, materiais e códigos de ponto. Guarde-os no projeto, em {{ui:Minha biblioteca}} ou como um arquivo `.cctemplates.json`. O editor de modelos mostra um desenho em escala real e lista os problemas à medida que você digita.
- **Construir a partir de modelos por estaca.** Selecione um alinhamento e ligue {{ui:Construir a partir de modelos por estaca}} nas suas Propriedades. Cada lado de cada região tem a sua própria lista de pavimento e a sua própria condição final. {{ui:Adicionar um corredor}} em {{ui:Corredores neste alinhamento}} põe vários corredores em um alinhamento.
- **Modelos de terreno.** {{ui:Superfície}} › {{ui:Mais}} › {{ui:Modelos de terreno…}} (ou digite {{cmd:TERRAINTEMPLATES}}) sobrepõe camadas de materiais, como solo vegetal, ou pavimento e base, sobre um terreno, com área e volume por camada. Veja [Modelos de corredor e modelos de terreno](topic:corridor-templates).

### Desenho

- **Snaps.** As ferramentas Alinhamento, Plataforma, Lote, Massa, Linha de feição, Medir, Limite e Bacia de contribuição fazem snap em pontos de levantamento, PIs, cantos, vértices e estruturas, com um rótulo ao lado do marcador. Segure {{key:Alt}} para um ponto livre.
- **Botões Escolher, tangente e mover, copiar, girar.** Os cantos de plataforma, lote e linha de feição têm caixas digitáveis de Leste e Norte e um botão Escolher com mira. As Propriedades também têm {{ui:Tangente por dois pontos}} para alinhamentos e {{ui:Mover, copiar e girar}} para alinhamentos, plataformas, lotes e linhas de feição. Veja [Desenhar com snaps, cantos escolhidos e mover, copiar, girar](topic:draft-with-snaps).
- **Vista de renderização em 3D.** O botão {{ui:Renderizar}} na barra 3D desenha o terreno com cores naturais, céu, névoa e sombras suaves. Não altera o modelo. O menu {{ui:Sol}} agora tem os botões {{ui:Aplicar}} e {{ui:Fechar}}. Veja [Ver o terreno em 3D](topic:site-3d).
- **Painéis abrem uma seção de cada vez.** O painel da esquerda e o painel de Propriedades abrem uma seção e fecham as outras, e os blocos da faixa de Paisagismo que têm várias ferramentas são botões divididos.

### Análise SIG

- **Analisar.** {{ui:Superfície}} › {{ui:Mais}} › {{ui:Analisar}} oferece buffer, sobreposição, junção espacial, seleção por atributo ou forma, e medição. Cada ferramenta faz uma camada nova em um passo de desfazer.
- **Tabela de atributos.** O menu de três pontos de uma camada tem {{ui:Tabela de atributos…}} e {{ui:Estilo por atributo…}}. Veja [Analisar camadas SIG](topic:gis-analysis) e [Trabalhar com a tabela de atributos de uma camada](topic:gis-table).

### O terreno: sol, produção solar, conforto e vento

- **Seção de Ambiente.** Selecione uma massa: a seção {{ui:Ambiente}} fica sob {{ui:Horas de sol}} nas suas Propriedades. Ela tem um estudo de sombra (mapa, tabela, animação, CSV), produção solar a partir de um arquivo meteorológico de ano típico (.epw) e conforto ao ar livre (UTCI).
- **Vento, somente triagem.** {{ui:Executar estudo de vento}} colore o terreno de sentado a desconfortável para cada direção de vento no arquivo meteorológico. Não é validado, e o painel diz isso.
- **Complemento de vento de pedestres (OpenFOAM).** Desligado até você ligá-lo em {{ui:Configurações}} › {{ui:Complementos}}. O OpenFOAM é um software que você instala por conta própria. Veja [Sombra, produção solar e conforto ao ar livre](topic:environment).

### Nuvens de pontos (complemento)

- Ligue {{ui:Nuvens de pontos}} em {{ui:Configurações}} › {{ui:Complementos}}; uma guia Nuvens de pontos aparece no painel da direita. Abra um arquivo LAS ou LAZ, limpe-o, classifique-o em terreno, vegetação e edificações, construa o terreno, as curvas de nível e os volumes, e exporte LAS ou LAZ. Veja [Nuvens de pontos de drone ou escâner](topic:point-clouds).

### WaterWorks (complemento)

- Ligue {{ui:WaterWorks}} em {{ui:Configurações}} › {{ui:Complementos}}; uma guia WaterWorks aparece. Ela tem demandas dos clientes, vazão de incêndio em cada hidrante, qual interrupção de adutora importa mais, e idade da água e cloro, cada um salvo como CSV. Veja [WaterWorks: demandas, vazão de incêndio, interrupções e idade da água](topic:waterworks).

### Trabalho em conjunto

- Em uma sessão Ao vivo, você vê os cursores e os nomes uns dos outros na planta. Plantas da biblioteca: o Paisagismo do CivilCraft começa pela sua coleção padrão da Biblioteca, {{ui:Paisagismo do CivilCraft}}.

## Em todos os aplicativos

- As dicas aparecem como balões do Bootstrap, e a dica inicial pode ser fechada.
- Uma faixa de guias de painel que não cabe rola em vez de ser cortada.
- Os títulos das abas do navegador dizem `<documento> - CivilCraft | CadCraft`.
- {{ui:Configurações}} tem uma seção de Layout, em que os layouts são uma lista suspensa de opções de duas linhas.
- Unidades de peso e temperatura ficam em {{ui:Configurações}} › {{ui:Global}} › {{ui:Unidades}}.
- A lista de idiomas mostra os idiomas para os quais a versão tem arquivos. Os idiomas diferentes do inglês são rascunhos de máquina.

## Corrigido

- O complemento de busca de endereço e o de verificação EnergyPlus não podiam ser ligados; agora podem.
- A ajuda agora diz que o complemento Nuvens de pontos grava uma nuvem limpa como LAS 1.4 ou LAZ.
- Clicar na alça da própria seleção não inicia mais um arraste de alça que interrompia uma Escolha em espera.

## Limites honestos

- Os modelos de corredor de exemplo são valores provisórios que não vêm de nenhuma norma; um engenheiro deve conferi-los. Os modelos de terreno não acrescentam superfície e não são desenhados em 3D nem na vista de seção. O segundo corredor de um alinhamento não está na exportação IFC. Não há transição entre dois modelos por estaca.
- As nuvens de pontos foram testadas com arquivos fictícios, não com um levantamento de drone real. Apenas LAS e LAZ são lidos.
- A análise SIG foi testada com camadas fictícias.
- Sombra, produção solar e conforto são estimativas de planejamento; o vento é uma triagem não validada. Nada disso é um valor de projeto.
- WaterWorks é um auxílio de cálculo verificado com redes fictícias. Um engenheiro de água decide o que os números valem.
- Idiomas além do inglês são rascunhos de máquina.
- Os instaladores do Windows não têm assinatura de código, e a imagem de disco do macOS não é notarizada.

## Antes: 0.8 e 0.8.1

Esta é a lista do que mudou no CivilCraft 0.8 (2026-11-01) e 0.8.1 (2026-11-02), em comparação com a 0.7. As grandes partes novas são as ferramentas que testam a sua terraplenagem e o seu terreno (chuva, movimento de terra, trajetos, lagoas, progresso), e seis janelas de cálculo para terreno, estradas, levantamento, minas, enlaces e ferrovia.

### Novo

**Testar a sua terraplenagem**

- **Fazer chover.** {{ui:Fazer chover…}} (em {{ui:Superfície}}) lança uma tempestade sobre o terreno terraplenado. Você vê a água escorrer das plataformas, empoçar nos cantos baixos e transbordar das lagoas que são pequenas demais. A execução é animada e dá os volumes, a vazão de pico e um CSV de cada lagoa. A célula padrão é grossa para que uma primeira olhada seja rápida; uma célula mais fina é mais lenta. Lagoas que transbordam também aparecem no painel de Problemas.
- **Equilibrador de movimento de terra.** {{ui:Equilibrador de movimento de terra…}} eleva ou rebaixa uma plataforma até que o corte seja igual ao aterro, e mostra a tabela de transporte entre eles.
- **Melhor traçado.** {{ui:Melhor traçado…}}: escolha um início e um fim, e o CivilCraft encontra o caminho mais barato pelo terreno que respeita os seus limites de greide e de curva, e então faz um alinhamento a partir dele.
- **Lagoas de detenção.** {{ui:Lagoas de detenção…}} calcula cota e armazenamento a partir do seu terreno, aceita dispositivos de saída (orifício, vertedouro, vertedouro em V, sangradouro), faz passar uma tempestade pela lagoa e confere a vazão de pico retida, o tempo de esvaziamento e a borda livre.
- **Progresso a partir de levantamentos.** {{ui:Progresso a partir de levantamentos…}} compara superfícies de drone ou de escaneamento de datas diferentes com o terreno como era e com o projeto: percentual concluído por volume, áreas escavadas em excesso e aterradas em excesso, pilhas de material, e quando a obra termina neste ritmo (marcado como estimativa).

**Conhecer o terreno**

- **Endereço para terreno.** {{ui:Endereço para terreno…}} alinha os dados abertos de lote, edificação, zoneamento, solo, inundação e terreno em um só terreno. Você pode guardar o terreno no arquivo do projeto: o endereço digitado, cada fonte com o dia em que a obteve e a sua licença, e o que voltou. Reabra ou compartilhe o projeto e o terreno continua lá, sem nada ser buscado de novo. Você também pode salvá-lo como arquivo de terreno ou enviá-lo ao BimCraft. Veja [Endereço para terreno](topic:address-to-site).

**Terreno, estradas, levantamento, minas, enlaces e ferrovia**

- **Solos e taludes.** {{ui:Solos e taludes…}} desenha o perfil do solo entre as sondagens que você digita. O método de Bishop então busca o círculo crítico no seu terreno, com um nível d'água, uma sobrecarga e um coeficiente sísmico; o recalque de uma sapata recebe adensamento, recalque imediato e tempo.
- **Junções e sinalização.** {{ui:Junções e sinalização…}} junta pernas com retornos de meio-fio (um raio por perna, ou retornos de três centros), a distância de visibilidade para a velocidade de projeto, uma verificação dos triângulos de visibilidade, faixas de pedestres, linhas de parada, marcações e sinais com um cronograma de sinais. São desenhados na planta e salvos como um .dxf com camadas nomeadas.
- **Ajustamento de levantamento.** {{ui:Ajustamento de levantamento…}} faz um ajustamento pelos mínimos quadrados de uma poligonal ou rede: coordenadas ajustadas, elipses de erro, o teste qui-quadrado e uma marcação na medição que não se encaixa. Redes livres, fechamento de poligonal pela regra da bússola, e arquivos de campo RW5, GSI, JobXML ou CSV estão incluídos, e os pontos ajustados são salvos como CSV.
- **Cavas a céu aberto.** {{ui:Cavas a céu aberto…}} transforma amostras de sondagem em um modelo de blocos e na cava final dentro do seu ângulo de talude, com a razão de estéril, uma tabela por banqueta e uma curva de teor e tonelagem. Cavas aninhadas pelo fator de receita e um cronograma de produção com um fluxo de caixa descontado também estão incluídos.
- **Enlaces de rádio.** {{ui:Enlaces de rádio…}} confere a linha de visada sobre o seu terreno com a curvatura da terra, a primeira zona de Fresnel, o balanço do enlace, a margem de desvanecimento e a interrupção por multipercurso, e dá a altura de mastro que desobstruiria o caminho. Também faz orçamentos de perda de fibra, quantitativos de rota e o vento sobre uma torre.
- **Desvios ferroviários.** {{ui:Desvios ferroviários…}} faz um desvio a partir do seu número de jacaré, cruzamentos entre trilhos paralelos e um gabarito de estrutura inclinado pelo sobrelevação e alargado em uma curva. Um desvio pode ficar em uma estaca de um alinhamento.

Veja [Solos, junções, ajustamento de levantamento, cavas, enlaces de rádio e desvios ferroviários](topic:soils-roads-survey-mines-links).

### Em todos os aplicativos

- **Idiomas.** 54 idiomas, dez deles novos. Os idiomas diferentes do inglês são rascunhos de máquina até que um falante nativo os leia. Os tópicos de ajuda ainda estão, em sua maioria, em inglês.
- **Linhas da barra de ferramentas.** {{ui:Configurações}} › {{ui:Geral}} › {{ui:Linhas da barra de ferramentas}}: Quebrar (como antes), 2 linhas ou 1 linha. A faixa de opções do CivilCraft mostra a ferramenta mais usada grande, as seguintes pequenas, e as restantes atrás da seta do nome do grupo.
- **Dispositivos de entrada.** Trackpad, caneta, mouse 3D, controle e MIDI podem controlar os aplicativos.
- **Problemas.** Um painel de Problemas que avisa em todos os aplicativos, com verificações que leem pacotes de regulamentação.
- **Ao vivo.** Uma vista de quem está onde em uma sessão Ao vivo.
- **Complementos.** Uma lista de complementos, com complementos de iluminação.
- **Conecte a sua IA.** Qualquer assistente que você conectar pode operar as ferramentas do CivilCraft. Ele vem com uma nota de que a conexão com um clique dentro do CadCraft Studio e o conector hospedado ainda não estão prontos. Veja [Deixe um assistente de IA trabalhar com o seu terreno](topic:assistants).

### Corrigido na 0.8.1

- **Seção de classes do DWG.** Era lida com o tipo errado (GitHub cadcraft#5). Corrigido no CivilCraft junto com o CadCraft, o BimCraft, o ModelCraft e o TakeoffCraft.
- **Trocar o idioma durante a execução.** O CadCraft Studio e as edições empacotadas podem trocar o idioma em tempo de execução. Antes, eram só em inglês. Ainda não testado em todas as plataformas: avise-nos se o idioma não mudar.

### Ainda não nesta versão

- **Estes são auxílios de cálculo.** Cada resultado das novas janelas precisa da conferência de um engenheiro. Resistências do solo começam com valores típicos do grupo de solo, e a janela diz isso.
- **Fazer chover.** Uma execução no terreno de exemplo pode levar mais de dois minutos no navegador com uma célula fina. Foi conferida com casos feitos à mão e com uma bacia em forma de V, mas ainda não com um terreno real terraplenado.
- **Endereço para terreno.** Lê arquivos de dados abertos que você traz, e foi testada apenas com arquivos nossos. Árvores não são uma fonte. Buscar fontes por você depende do texto de privacidade.
- **Progresso a partir de levantamentos.** Testado apenas com levantamentos fictícios. Progresso em folhas e marcações (MarkupCraft) e escaneamento contra modelo (BimCraft) não estão construídos.
- **Solos e taludes.** Apenas superfícies circulares: sem busca de cunha ou de bloco e sem fissura de tração.
- **Junções.** Um raio por perna, sem trajetórias de veículos de carga, e ainda não entram no corredor.
- **Arquivos de campo.** Os leitores foram escritos a partir de descrições públicas de formatos e testados em arquivos que fizemos. São necessários arquivos reais de instrumentos.
- **Enlaces e ferrovia.** Enlaces de rádio: apenas perda em espaço livre e multipercurso (sem desvanecimento por chuva nem diagramas de antena), e nenhuma norma ferroviária: cada limite ferroviário é um valor provisório, com números de rascunho que nenhum engenheiro ferroviário conferiu.
- **Windows e macOS.** A 0.8 não tem assinatura de código. O Windows pode avisar, e o macOS pede clique com o botão direito e depois Abrir.

Tudo o mais está em [Ainda não implementado](topic:not-built-yet). Para a versão anterior, veja [Novidades na 0.7](topic:whats-new-0-7).
