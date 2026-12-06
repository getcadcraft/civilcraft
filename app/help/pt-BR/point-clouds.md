---
title: "Nuvens de pontos de drone ou escâner"
summary: "Com o complemento Nuvens de pontos, abra um arquivo LAS, LAZ, E57 ou PLY (ou outro formato de escaneamento) com milhões de pontos, veja tudo, limpe-o, classifique-o em terreno, vegetação e edificações, construa o terreno, as curvas de nível e os volumes a partir dele, e envie o terreno ao BimCraft como terreno editável."
keywords: "nuvem de pontos, las, laz, e57, ply, pcd, ptx, xyz, pts, enviar terreno ao bimcraft, terreno, drone, fotogrametria, recap, lidar, escaneamento, terreno, classificar, ruído, pilha de material, volume, corte e aterro, curvas de nível, linha de quebra, domo de olho, ortomosaico, ortofoto, sobrepor, camada de mapa, exportar las, exportar laz, compactar"
from: ea014091
---

A maioria das pessoas nunca precisa disto, então é um complemento. Ligue {{ui:Nuvens de pontos}} em Configurações › Complementos; uma guia {{ui:Nuvens de pontos}} aparece no painel da direita. O arquivo é lido no seu navegador e cortado em blocos que são guardados no armazenamento próprio do navegador (ou em uma pasta que você escolher). **Nada é enviado.**

:::warning
Tudo o que esta guia informa é um número extraído dos seus dados, não um certificado. Ela foi testada em um sítio fictício, ainda não em um levantamento de drone real: leia os primeiros resultados com cuidado e diga-nos o que você encontrar. O profissional registrado decide o que o terreno, as curvas de nível e os volumes valem.
:::

## Abrir uma nuvem

Em {{ui:Abrir uma nuvem de pontos}}, escolha um arquivo de nuvem ou de escaneamento: LAS, LAZ, E57, PLY, OBJ, USDZ, GLB, PCD, PTX, XYZ ou PTS. Um arquivo E57 é lido página por página e todos os seus pontos são mantidos, nenhum é descartado; um arquivo PLY (ASCII ou binário) é lido da mesma forma que os outros. Um formato de malha (OBJ, USDZ, GLB) é lido como malha, com pontos postos sobre a sua superfície, e a guia informa a que distância eles estão uns dos outros. A guia informa quantos pontos ela contém, o seu sistema de coordenadas e unidades, e quanto espaço uma construção precisa; pressione {{ui:Construir a nuvem}}. Uma construção pode ser interrompida e continua com {{ui:Retomar}} (escolha o mesmo arquivo de novo). O arquivo nunca é alterado. Um arquivo de 100 milhões de pontos é construído em minutos em uma estação de trabalho, e ocupa cerca de tanto espaço quanto o próprio arquivo.

Em {{ui:Nuvens neste computador}}, você abre ou remove uma nuvem. {{ui:Manter nuvens em uma pasta…}} (Chrome, Edge e o aplicativo Studio) mantém os blocos em uma pasta que você escolher, por exemplo uma pasta de nuvens do CadCraft em Documentos, para que uma nuvem de 10 GB não precise caber no armazenamento do navegador; nuvens construídas antes permanecem onde foram construídas. O navegador pede permissão de novo depois de um reinício: pressione {{ui:Usar a pasta … de novo}}.

## Olhar para ela

{{ui:Ver em 3D}} desenha a nuvem a partir de blocos grosseiros e refina à medida que você se aproxima, sem nunca mais de {{ui:Pontos desenhados no máximo}} de uma vez (2.5 milhões; 500 mil em um celular). Colora pela cor do próprio arquivo, pela altura, pela classe, pela intensidade ou pelo resíduo. {{ui:Domo de olho}} sombreia as bordas pela profundidade para que a forma se leia sem normais (desligado em um celular); {{ui:Pontos diminuem com a distância}} torna os pontos distantes menores e os próximos maiores; {{ui:Tamanho do ponto}} define o tamanho. A planta mostra a nuvem como um raster sob o seu desenho e **refina ao dar zoom** em uma parte dela.

## Limpar

Em {{ui:Limpar}}, desenhe um laço, uma caixa ou um polígono na planta (ou em 3D, a partir da vista de cima: em 3D o contorno é tomado reto para baixo, então só é exato vista de cima). A guia mostra quantos pontos estão dentro **antes** de aplicar: {{ui:Excluir estes pontos}}, {{ui:Alterar a classe deles}}, {{ui:Restaurar pontos excluídos}} ou {{ui:Recortar até este limite}}. {{ui:Desfazer}} e {{ui:Refazer}} percorrem o registro de edições; o arquivo em si nunca é alterado. {{ui:Filtro de ruído…}} marca pontos perdidos como pontos baixos (classe 7) ou ruído alto (classe 18).

## Classificar

{{ui:Encontrar o terreno}} trabalha bloco por bloco e marca terreno (classe 2) e pontos baixos; a tolerância é de 0.15 m, ou 0.08 m com a chave de qualidade de levantamento. Ele informa costuras entre blocos que não concordam. {{ui:Classificar vegetação e edificações}} em seguida marca vegetação baixa, média e alta e edificações a partir da altura acima do terreno e de quão planos são os arredores. Não há aprendizado de máquina, então um galpão de telhado plano sob árvores pode estar errado: confira.

## Terreno, curvas de nível, linhas de quebra

{{ui:Construir terreno}} faz o terreno natural a partir dos pontos de terreno e o acrescenta ao projeto do mesmo modo que uma importação LAS faz (um passo de desfazer). Em seguida, compara os pontos com ele: a média, o RMS, o percentil 95, a parcela dentro da tolerância, e os dez lugares que mais diferem, cada um com {{ui:Ir até lá}}. {{ui:Residual}} em cor mostra onde o terreno e a nuvem discordam. O terreno sai igual de um arquivo E57 ou PLY e de um arquivo LAS com os mesmos pontos.

## Enviar o terreno ao BimCraft

Depois de {{ui:Construir terreno}}, aparece o botão {{ui:Enviar terreno ao BimCraft}}. Pressione-o: o terreno do projeto vai ao BimCraft pelo vínculo do sítio (ele inicia o vínculo e abre o BimCraft se ainda não há nenhum, e envia o terreno mais recente quando já há). O BimCraft o mantém como o seu terreno, que você pode então editar lá: plataformas, pavimentação e regiões de terreno que você acrescentar no BimCraft são mantidas quando chega um terreno mais novo. Os outros objetos do sítio que você pode manter em sincronia são descritos em [Um sítio no CivilCraft e no BimCraft](topic:site-link). O lado do próprio BimCraft para o terreno está em [Terreno](app:bimcraft/terrain).

Uma **linha de quebra** (um meio-fio, uma valeta ou o topo de um barranco) é escolhida na nuvem: {{ui:Escolher uma linha de quebra na nuvem}} na vista 3D pega o ponto desenhado mais próximo a cada clique, e {{ui:Escolher uma linha de quebra na planta}} pega o ponto da nuvem mais próximo (terreno primeiro) sob cada clique; clique duas vezes ou pressione {{key:Enter}} para terminar a linha. A próxima {{ui:Construir terreno}} a usa. {{ui:Mostrar curvas de nível}} desenha as curvas de nível sobre a nuvem em uma pequena figura e define o intervalo do projeto.

## Volumes

{{ui:Volume de pilha de material…}} calcula o volume da superfície acima de uma base dentro de um limite que você desenha. Desenhe o limite sobre terreno nivelado ao redor da pilha e escolha a base: o ponto mais baixo do limite, um plano, uma base curva suave, uma superfície que passa pelo limite, ou um nível que você digita. Em terreno inclinado ou curvo, use o plano ou a base curva; o ponto mais baixo lê alto demais. Pontos do limite que se erguem acima dos demais (uma árvore sobre a linha) são deixados de fora da base. {{ui:Voo a voo}} dá o corte e o aterro entre duas nuvens. Ambos podem ser salvos como CSV.

## Ortomosaico

Em {{ui:Ortomosaico (imagem vista de cima)}}, escolha o ortomosaico do drone junto com o seu arquivo-mundo e o seu `.prj`, quando os tiver: um GeoTIFF, ou um PNG ou JPEG. Ele se torna uma **camada de mapa** do projeto, então a planta o mostra sob o seu desenho, e a vista 3D (cor {{ui:Mapa}}) o pinta sobre o terreno que você construiu, então {{ui:Construir terreno}} primeiro. A guia informa quanto da nuvem a imagem cobre, e avisa quando ela não cobre nenhuma: a causa usual é um sistema de coordenadas diferente, então informe o arquivo `.prj` junto com ela. Sem um `.prj`, o programa pergunta onde estão as coordenadas. A imagem é guardada dentro do arquivo do projeto; um GeoTIFF com mais de 200 MB é recusado, e um mosaico muito grande é reduzido para 16 megapixels, então, para um levantamento grande, recorte o mosaico no sítio primeiro.

## Exportar

{{ui:Exportar}} grava a nuvem limpa e classificada como um arquivo novo (todos os pontos, as classes limpas, ou apenas o terreno). Em {{ui:Tipo de arquivo}}, escolha:

- **LAS 1.4 (sem compactação)**: formato de ponto 6, ou 7 com cor.
- **LAZ (compactado)**: os mesmos pontos compactados sem perda, então cada ponto volta exatamente. É gravado como formato de ponto 0, ou 2 com cor, em um arquivo LAS 1.4. No sítio fictício de 300 m, o LAZ teve cerca de um quinto do tamanho do arquivo LAS 1.4. Os formatos LAZ 0 e 2 contêm apenas as classes 0 a 31: um ponto com classe maior é recusado com uma mensagem, então exporte essa nuvem como LAS 1.4.

O LAZ é gravado pelo compactador próprio do CadCraft, feito a partir da especificação LAZ publicada. Verificamos que o nosso próprio leitor e dois leitores LAZ independentes (laz-perf, que o aplicativo usa para abrir arquivos LAZ, e laspy com lazrs) leem cada ponto de volta exatamente, e que arquivos LAZ feitos pelo laspy saem byte a byte iguais quando regravamos os seus pontos. Outros programas ainda não foram testados, então, se um deles não abrir um arquivo, diga-nos qual.

Quando o navegador consegue gravar um arquivo à medida que o produz, você escolhe o arquivo primeiro e uma nuvem muito grande é gravada nele um bloco por vez, em vez de ser reunida na memória; caso contrário, o arquivo é reunido e baixado, o que serve bem até algumas centenas de megabytes.

## O que não faz

Abre um arquivo por vez (vários arquivos de um mesmo voo não são unidos), não reprojeta uma nuvem (o sistema do projeto e os metros são assumidos), não lê arquivos RCP ou RCS da Autodesk, não faz uma superfície a partir de fotografias, e não encontra sozinho postes, meios-fios ou tubos.
