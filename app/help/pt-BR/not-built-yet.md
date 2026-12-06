---
title: Ainda não implementado
summary: O que esta versão do CivilCraft ainda não faz, e o que fazer em vez disso hoje.
keywords: faltando, limitações, roteiro, não disponível, espirais, alargamento, dwg, dxf, bocas de lobo, detenção, seções transversais, próximas versões, limites
from: cebb4395
---

O CivilCraft está no começo. Esta página lista o que a versão atual não faz, para que você não procure por isso. Nada aqui tem data prometida.

## Pontos

| Ainda não implementado | Em vez disso, hoje |
|---|---|
| Adicionar um segundo arquivo de pontos ao primeiro | Una os arquivos em um editor de texto ou planilha antes |
| Exportar um arquivo de texto de pontos | Exporte LandXML (os pontos saem como CgPoints), use a {{ui:Exportar}} do GIS (pontos com os campos P, N, E, Z e D), ou {{ui:Copiar}} os pontos para uma planilha |
| Estilos de rótulo de pontos, símbolos por chave de descrição, curvas (arcos) a partir de códigos de linha, um arquivo de chaves de descrição para compartilhar entre projetos | Os rótulos mostram o número, a cota e a descrição, ou menos ([Configurações do CivilCraft](topic:settings)); as chaves ficam guardadas no arquivo do projeto |
| Conversão de unidades | Converta o arquivo antes de importar; **Unidades** apenas reidentifica |

## Superfícies

| Ainda não implementado | Em vez disso, hoje |
|---|---|
| Mais de uma superfície construída a partir de pontos | Um projeto por superfície |
| Ocultar limites internos | Use **Aresta externa mais longa** ou um limite externo |
| Selecionar ou editar uma linha de quebra desenhada | {{key:Mod+Z}}, ou {{ui:Remover linhas de quebra desenhadas}} e desenhe de novo |
| Editar uma superfície lida de LandXML (linhas de quebra, limite) | {{ui:Reconstruir a superfície a partir dos pontos}} |
| Editar uma superfície feita de uma grade de cotas | Importe a grade de novo com outras opções |
| Converter uma superfície lida de LandXML quando o sistema de coordenadas muda | Primeiro {{ui:Reconstruir a superfície a partir dos pontos}} |
| Cotas pontuais rotuladas e valores de inclinação | Leia-os na barra de status, ou colorir a superfície por inclinação com **Análise de declividade** na área de trabalho de Paisagismo ([Terraplenagem para paisagismo](topic:landscape-grading#grading-checks)) |

## Alinhamentos e perfis

| Ainda não implementado | Em vez disso, hoje |
|---|---|
| Espirais diferentes de clotoide; uma espiral entre duas curvas (transições compostas) | Espirais clotoide nas extremidades de uma curva estão disponíveis; as outras são nomeadas e ignoradas na importação de LandXML |
| Inserir um PI entre dois outros | Desenhe o alinhamento de novo, ou digite as coordenadas dos PIs |
| Alinhamentos a partir de objetos, deslocamentos, alargamentos | Desenhe por PIs |
| Digitar K para uma curva vertical | Digite L (K é mostrado) |
| Curvas verticais circulares e não simétricas | Somente curvas parabólicas simétricas |
| Mais de um perfil de projeto por alinhamento | Um alinhamento por variante |
| Aproximar a vista de perfil, faixas de perfil sob o perfil | A vista de perfil ajusta todo o alinhamento; plote-a em [folhas de planta e perfil](topic:plan-profile-sheets) |
| Seções em DWG ou LandXML | Folhas de seções em PDF; {{ui:CSV}} das áreas e volumes |
| Linhas de amostragem em ângulo, ou de larguras diferentes ao longo da estrada | Uma largura de cada lado para todo o alinhamento |

## Corredores

| Ainda não implementado | Em vez disso, hoje |
|---|---|
| Canteiros centrais, barreiras e uma superelevação que gira modelos | Desenhe-os como modelos ([Modelos de corredor](topic:corridor-templates)); modelos por estaca ainda não aceitam superelevação |
| Uma mudança gradual entre os modelos de duas regiões (transições, afunilamentos) | Mude o modelo em uma estaca, ou dê a um ponto um alvo de largura para uma linha desenhada como o afunilamento |
| Rotação em torno de uma borda, superelevação em LandXML | A superelevação gira em torno do eixo nas curvas circulares; alargue uma faixa com um alvo de largura para uma linha de feição |
| Alvos para os taludes laterais (pé de talude até uma linha ou superfície), superfícies de corredor próprias | Os alvos movem as bordas da pista e dos acostamentos ([Corredores](topic:corridor)); o corredor é terraplenado na superfície projetada |
| Meios-fios, concordâncias e ilhas terraplenadas em um entroncamento; a extremidade de uma via secundária cortada até a borda da via principal em um cruzamento oblíquo; um caminho ligado a uma estrada na planta, no seu comprimento e na área | Estradas que se encontram são unidas em esquadro, com a borda da via principal aberta e a via secundária suavizada até ela ([Onde estradas se encontram](topic:corridor#where-roads-meet-roads-pads-and-paths)); um caminho para na borda da estrada na superfície projetada e em 3D |
| Corredores exportados como vias LandXML; um segundo corredor em um alinhamento na exportação IFC | A superfície projetada é exportada |
| Modelos de terreno que alteram a superfície projetada | Eles dão áreas e volumes de cada camada e são desenhados em seções e em 3D ([Modelos de terreno](topic:corridor-templates#terrain-templates), [Cortar uma seção pelo modelo](topic:model-cut)) |
| Trajetórias de giro com velocidade, derrapagem de pneus, tempo de esterçamento, reboques com direção ou folga da carroceria; uma biblioteca de veículos de projeto padrão; uma trajetória de giro desenhada arrastando o veículo | Trajetórias de giro em baixa velocidade ao longo de uma linha de feição ou de um alinhamento, com os tamanhos de veículo que você informar ([Trajetórias de veículos](topic:swept-paths)) |

## Terraplenagem e volumes

| Ainda não implementado | Em vez disso, hoje |
|---|---|
| Bermas, linhas de feição abertas terraplenadas no projeto, terraplenagem até uma linha de feição de outro lugar | Feche a linha de feição ([Linhas de feição](topic:feature-lines)), ou use-a como linha de quebra do terreno natural |
| Inserir ou remover um vértice de linha de feição | Desenhe a linha de novo, ou faça um deslocamento escalonado dela |
| Arcos em linhas de quebra desenhadas (através de pontos de levantamento), espirais em linhas de feição | Desenhe uma linha de feição com arcos e use-a como linha de quebra do terreno natural |
| Terraplenagem até uma distância, uma cota ou outra superfície | Pé de talude até o terreno natural apenas |
| Adicionar ou remover um canto de plataforma | Exclua a plataforma e desenhe-a de novo |
| Volumes TIN a TIN (prismas), escolha do tamanho da célula da grade | Método de grade, tamanho de célula escolhido para você |
| Empolamento e contração, capa vegetal, espessuras de pavimento | Aplique os fatores aos números informados você mesmo |
| Custos de transporte livre e de sobretransporte, transporte entre alinhamentos diferentes, áreas de empréstimo e bota-foras posicionadas na planta | O diagrama de massas com pontos de equilíbrio, volumes movimentados e distâncias médias de transporte |

## Redes de tubos

| Ainda não implementado | Em vez disso, hoje |
|---|---|
| Mais de uma rede por projeto | Projetos separados para pluvial e esgoto |
| Redes de água: qualidade e idade da água, controles baseados em regras, outros tipos de válvula (controle de vazão, estrangulamento, sustentação), bombas dadas por potência, demanda que depende da pressão, uma opção Darcy–Weisbach, um catálogo de tubos com espessuras de parede e classes de pressão. O restante das redes de pressão está em laboratório: [Redes de água](topic:water-mains) | Verifique esses pontos em um software de distribuição de água; as vazões de projeto de esgoto estão em [Vazões de projeto de esgoto](topic:sanitary-design) |
| Vazões de esgoto ao longo do tempo (hidrogramas, roteamento dinâmico, armazenamento, bombas, extravasores) | [Vazões de projeto de esgoto](topic:sanitary-design) dá a vazão de pico em regime permanente que uma planilha de projeto usa |
| Capacidade de boca de lobo, espraiamento na sarjeta, roteamento de detenção, hidrogramas, perdas de energia além de um coeficiente de junção | Verifique em outros softwares; vazões, dimensões e as linhas de energia estão em [Drenagem pluvial](topic:storm-drainage) |
| Bacias de contribuição no PDF, DWG, DXF ou LandXML; bacias de contribuição a partir da superfície (divisores de água) | Desenhe as bacias à mão; elas são salvas no arquivo do projeto |
| Catálogos de tubos, tubos não circulares, estruturas que não são caixas ou cilindros verticais (cones, degraus, banquetas), uma categoria de drenagem na biblioteca | Tipos de estrutura a partir de parâmetros ([Rede de tubos](topic:pipe-network)); tubos com um diâmetro |
| Tubos no perfil, tubos curvos | Leia as cotas de fundo e a cobertura no painel direito |

## Parcelas

| Ainda não implementado | Em vez disso, hoje |
|---|---|
| Loteamento por área ou testada, parcelas a partir das linhas em volta delas, faixa de domínio | Desenhe cada parcela pelos seus cantos, ou digite as suas chamadas |
| Tabelas de curvas e tabelas de linhas na planta; rótulos movidos à mão | Cada segmento é rotulado ao longo de si mesmo |
| Parcelas no LandXML | As parcelas são salvas no arquivo do projeto e vão para o PDF, DWG e DXF |

## Poligonais

| Ainda não implementado | Em vez disso, hoje |
|---|---|
| Ajuste por mínimos quadrados, a regra do transito, ponderação de ângulos contra distâncias | A regra da bússola |
| Ângulos de deflexão, ângulos zenitais e distâncias inclinadas, cotas por nivelamento trigonométrico | Reduza às distâncias e aos ângulos horizontais corretamente, ou aos rumos |
| Tomadas laterais, arquivos de dados brutos de coletores de dados | Importe os pontos como um arquivo de pontos |

## Locação

| Ainda não implementado | Em vez disso, hoje |
|---|---|
| Estacas de afastamento (pontos de referência recuados da estaca), estacas de talude no ponto de captura | Locar nos afastamentos de que você precisa, inclusive além do acostamento |
| Enviar as estacas diretamente no formato próprio de um coletor de dados | O CSV abre no software de escritório da maioria dos coletores de dados |
| Locar tubos, plataformas e parcelas | Use pontos de levantamento perto de um alinhamento, ou os segmentos da parcela |

## Arquivos e saídas

| Ainda não implementado | Em vez disso, hoje |
|---|---|
| Textos, hachuras e cotas de DWG ou DXF; espaço de papel; desenhos vinculados (xrefs); DXF binário | Traçados do espaço modelo são abertos ([Abrir um DWG ou DXF como traçado](topic:open-dwg-dxf)); abra desenhos vinculados sozinhos |
| Mover vários pontos de uma vez arrastando | Recorte e cole, ou edite-os um de cada vez |
| Folhas retrato, legendas próprias, viewports que você organiza, folhas de planta e perfil em DWG | Uma folha de planta paisagem por PDF, ou folhas de planta e perfil ao longo de um alinhamento (PDF) |
| Plotar bandas de cota e perfis | As bandas existem só na tela; faça uma captura de tela se precisar delas |
| Alterar nomes de camadas, cores ou estilos de rótulo | Altere-os em um programa de CAD depois da exportação DXF |
| Salvamento na nuvem e histórico de versões | Salve os arquivos `.civilcraft` e mantenha-os com backup; para trabalhar em um projeto em conjunto, use uma sessão ao vivo no CadCraft Studio ([Projete um site em conjunto, ao vivo](topic:work-live)) |
| CadCraft Studio para iPad e iPhone, e pelo Google Play | Use o CivilCraft no navegador do próprio dispositivo; no Android, o CadCraft Studio é instalado pelo APK em getcadcraft.com/download |
| Abrir vários arquivos de pontos ou de projeto ao mesmo tempo | Um arquivo por abertura (arquivos de GIS que pertencem juntos, como as partes de um shapefile, abrem juntos) |

## Paisagismo

| Ainda não implementado | Em vez disso, hoje |
|---|---|
| Cabeçotes e bicos de fabricantes | Cabeçotes genéricos, ou adicione os seus próprios a partir de um arquivo; os dados dos fabricantes entram à medida que eles autorizam |
| Comprimentos laterais máximos para linhas de gotejamento, vazões ao longo do tempo, bombas, redes de tubos em malha | Mantenha os trechos de gotejamento dentro do comprimento publicado pelo fabricante; a verificação precisa de uma rede ramificada |
| O contorno exato de um objeto de forma livre côncavo; seu volume abaixo do solo medido com exatidão | O fecho convexo é terraplenado, e o volume abaixo do solo é uma estimativa (informada nas Propriedades) |
| Plantas no recurso Place from library do BimCraft e do ModelCraft | Exporte o IFC de paisagismo e abra-o no BimCraft ao lado da edificação |
| Modelos de planta detalhados (folhas, galhos, estações) na visualização 3D; objetos de forma livre e irrigação na visualização 3D | As plantas aparecem em 3D como formas simples dimensionadas pela lista de plantas ([Ver o site em 3D](topic:site-3d)); a dispersão do ModelCraft faz imagens de plantio |
| Muros de pavimentação dura que retêm um nível terraplenado atrás deles na superfície | Dê a uma plataforma ou a uma berma lados verticais: são muros de arrimo na superfície ([Terraplenagem](topic:grading)) |
| Transformações SVG em seus próprios símbolos; texturas e cores de modelos GLB de plantas próprios; geometria GLB compactada | Aplaine as transformações no seu programa de desenho primeiro; os modelos são desenhados na cor da planta; exporte o GLB sem compressão ([Representações gráficas das plantas](topic:plant-graphics)) |
| Sua própria lista de plantas mantida na sua conta da Biblioteca (editada no aplicativo) | Edite a lista própria do projeto na Tabela de plantas e salve-a como um arquivo de plantas |
| As ferramentas de paisagismo para assistentes sem a janela (o servidor de arquivos e a linha de comando) | Funcionam com a janela do CivilCraft aberta ([Deixe um assistente de IA trabalhar com o seu site](topic:assistants)) |

## Linhas de transmissão

| Ainda não implementado | Em vez disso, hoje |
|---|---|
| Normas de um país embutidas (hipóteses de carga, afastamentos, fatores) | Defina os valores da sua norma em {{ui:Hipóteses de carga e limites…}} e salve-os, com a sua biblioteca, como um pacote para reutilizar e compartilhar ([Pacotes](topic:sag-and-tension#packs-rules-and-a-library-for-a-country)) |
| A distância lateral de um condutor até a copa de uma árvore ou um muro ao lado da linha | A folga na vertical sobre plantas e muros que a linha cruza ([Verificações de linhas de transmissão](topic:power-line-checks#clearances)) |
| Fluência do condutor e alongamento de um condutor novo | Considere-os pelas temperaturas na tabela de lançamento |
| Capacidade térmica de cabos enterrados (capacidade de corrente a partir da forma como são instalados) | Informe a capacidade de corrente do seu fornecedor no item do cabo |
| Estudos de curto-circuito, proteção e aterramento | Use um programa elétrico dedicado; o CivilCraft dá os comprimentos e cabos da rede |
| Torres treliçadas dimensionadas barra a barra, e tirantes de ancoragem no solo | Os suportes são verificados pela carga nominal; os tirantes pela carga nominal |
| Um arquivo de estudo `.DON` verificado no programa que o lê | Verifique o arquivo lá; envie-nos uma amostra para testarmos com um arquivo real |
| Linhas de transmissão na visualização 3D e no IFC | A planta, o perfil da linha, as folhas e as camadas de GIS |
| As ferramentas de linhas de transmissão para assistentes sem a janela | Funcionam com a janela do CivilCraft aberta ([Deixe um assistente de IA trabalhar com o seu site](topic:assistants)) |

## Massas de edificação

| Ainda não implementado | Em vez disso, hoje |
|---|---|
| Uma biblioteca de códigos de zoneamento ou das regras de qualquer município | Digite os limites da sua própria lei ([Limites de zoneamento](topic:zoning-limits)) |
| Luz do céu nas paredes (luz de fachada), vento | [Horas de sol](topic:sun-hours) conta somente o sol direto |
| Sombra de árvores, plantas ou de qualquer coisa que não seja desenhada como massa | Desenhe as edificações vizinhas como massas |
| Formas de telhado em massas | Massas com topo plano |
| Aberturas, telhados e tipos de parede quando uma massa é desenvolvida no BimCraft | O BimCraft constrói paredes externas simples em cada pavimento e um piso; acrescente o restante lá |

## GIS e sistemas de coordenadas

| Ainda não implementado | Em vez disso, hoje |
|---|---|
| File Geodatabase; estilos, ícones, sobreposições de solo e links de rede de KML | Converta para GeoPackage, shapefile ou GeoJSON antes; marcas de KML são lidas sem os estilos |
| Editar feições de GIS ou seus atributos | Edite-as em um programa de GIS e importe de novo. O painel Analisar cria camadas novas (zona de influência, sobreposição, junção, seleção) e adiciona campos de área e comprimento, mas não edita uma feição no lugar |
| Análise de rede e de raster, zonas de influência com extremidades planas ou quadradas e unilaterais, adicionar ou excluir linhas e alterar o tipo de um campo na tabela de atributos, cores de classe manuais, uma legenda de estilo nos gráficos | Use Selecionar para escolher feições e criar uma camada a partir delas; extremidades planas não são oferecidas. Colorir por atributo e a tabela de atributos já existem: veja [Estilizar uma camada por um atributo](topic:gis-symbology) e [Trabalhar com a tabela de atributos de uma camada](topic:gis-table) |
| Estilos de rótulo (tamanho, posicionamento) e rótulos que evitam uns aos outros | Os rótulos têm um tamanho só e podem se sobrepor onde as feições são densas |
| Datums verticais e modelos de geoide | As elevações são usadas como o arquivo as informa; confira o datum vertical você mesmo |
| Mudanças de grade além das da NAD83 a partir da NAD27 sugeridas pela área (OSTN15, NTv2 para outros datums funcionam quando você adiciona o arquivo), várias grades ao mesmo tempo, grades verticais | Adicione o arquivo de grade do seu datum você mesmo; uma grade por projeto |
| Camadas de mapa no DXF ou nas exportações 3D | As camadas de mapa vão para o traçado PDF, e junto ao DWG como uma imagem |
| Servidores de mapas que exigem login, chave ou token | Use serviços públicos, ou um arquivo de imagem georreferenciado |
| Gravar arquivos LAS ou LAZ a partir de uma superfície, do modelo do terreno ou das ferramentas de grade de elevação e LiDAR | Exporte superfícies como uma grade de elevação GeoTIFF. O complemento [Nuvens de pontos](topic:point-clouds) grava uma nuvem limpa como LAS 1.4 ou LAZ |
| Intensidade, cor e retornos de LiDAR; grades de elevação com várias bandas; arquivos de grade ou LiDAR acima de 200 MB | O LiDAR é filtrado somente por classe, e as grades usam a primeira banda; divida arquivos grandes em blocos antes |

## Entrada

| Ainda não implementado | Em vez disso, hoje |
|---|---|
| Seleção por caixa no toque (exige {{key:Shift}}) | Mantenha pressionado cada ponto de levantamento para adicioná-lo |
| Coordenadas ou distâncias digitadas enquanto desenha | Desenhe aproximadamente, depois digite as coordenadas exatas dos PIs na tabela de PIs do alinhamento |
| Digitar coordenadas para cantos de plataforma e estruturas | Arraste suas alças; aproxime para precisão e acompanhe E e N na barra de status |
| Snap em objetos (que não sejam pontos de levantamento para linhas de quebra) | Aproxime e acompanhe a barra de status |

## Visualização 3D

| Ainda não implementado | Em vez disso, hoje |
|---|---|
| Desenhar ou editar na visualização 3D | Desenhe e edite na planta; a visualização 3D acompanha cada edição |
| Selecionar linhas de feição de corredor ou feições de GIS clicando em 3D | Clique nelas na planta |
| Exportar a vista exagerada ou em pés | As exportações são em escala verdadeira, em metros; veja [Exportar o site em 3D](topic:export-3d) |
| Rótulos em exportações GLB ou OBJ, tamanhos e estilos de rótulo em 3D | Os rótulos aparecem só na visualização 3D, em um tamanho; veja [Ver o site em 3D](topic:site-3d) |
| Texturas a partir de fotos, gravar um percurso como vídeo, sombras vindas de fora do site, horas de sol mostradas na visualização 3D | Camadas de mapa distribuídas sobre as superfícies; percorra e veja a posição do sol em um momento; [horas de sol](topic:sun-hours) para um dia ou uma estação na planta |
