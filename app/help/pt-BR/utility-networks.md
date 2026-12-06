---
title: "Redes de utilidades e OpenStreetMap"
summary: "Trechos de água, esgoto, drenagem pluvial, gás, energia e telecomunicações com material, diâmetro, recobrimento e proprietário; dados do OpenStreetMap a partir de um arquivo JSON do Overpass; cruzamentos, seções de vala e volumes; camadas de serviço em DWG, DXF e PDF; segmentos IFC de tubos e cabos."
keywords: "utilidade, utilidades, rede, osm, openstreetmap, overpass, tubo, cabo, gás, esgoto, drenagem, telecom, energia, água, hidrante, poço de visita, vala, cruzamento, folga, recobrimento, profundidade, dwg, ifc, georreferenciado, camadas"
from: 037b88b8
---

Desenhe os serviços enterrados de um sítio como uma rede por serviço, verifique onde eles se cruzam, e envie-os como camadas de desenho e como IFC.

## Fazer trechos

Abra **Superfície, Mais, Redes de utilidades...** (na faixa de opções: a guia {{ui:Drenagem e utilidades}}, grupo {{ui:Utilidades}}).

- **Fazer um trecho a partir da seleção** transforma o alinhamento, a linha de feição ou o tubo selecionados em um trecho do serviço que você escolher. Depois, preencha na tabela o material, o diâmetro (mm), o recobrimento (a profundidade até o topo do tubo ou do cabo) e o proprietário.
- **Ler dados do OpenStreetMap** lê um arquivo JSON do Overpass que você salvou (uma consulta com `out geom;`). O projeto precisa de um sistema de coordenadas primeiro, porque as posições do OpenStreetMap são latitude e longitude. São lidos oleodutos e gasodutos (por substância), cabos subterrâneos de energia e telecomunicações, hidrantes, poços de visita e bueiros; qualquer outra coisa é contada como deixada de fora e informada na mensagem. Linhas aéreas são deixadas de fora.
- **Acrescentar o mapa do OpenStreetMap** acrescenta o mapa do OpenStreetMap sob a planta. Ele só é desenhado enquanto as camadas de mapa da internet estiverem ligadas nas Configurações.

## Verificações e saídas

- **Cruzamentos**: trechos de serviços diferentes que se cruzam na planta são listados com a altura livre entre eles, onde há uma superfície de terreno; o mínimo é um valor provisório que você define, não o número de uma norma.
- **Vala**: cada trecho recebe uma vala (diâmetro do tubo mais a folga de cada lado, talude lateral, berço) com um volume. O total aparece na janela e no CSV.
- **Desenho**: trechos e pontos ficam em camadas de serviço (por exemplo U-WATR-RUN, U-POWR-RUN), para que cheguem ao PDF, DXF e DWG.
- **IFC**: os trechos entram na exportação IFC como segmentos de tubulação e segmentos de cabo, com hidrantes, válvulas e câmaras, um sistema por serviço, no sistema de coordenadas do projeto.

## Dados do OpenStreetMap

Os dados do OpenStreetMap são de copyright dos colaboradores do OpenStreetMap e licenciados sob a ODbL. A atribuição é acrescentada ao desenho, ao CSV e ao IFC. Se você compartilhar um arquivo que contém dados do OpenStreetMap, mantenha a atribuição e leia os termos de compartilhamento pela mesma licença da licença.

## O que não está feito

Trechos ainda não são desenhados ponto a ponto na planta com uma ferramenta, e os cruzamentos ainda não são desenhados na vista de perfil (o cálculo está construído). Profundidades, tamanhos e folgas começam como valores provisórios: use os números da sua própria norma.
