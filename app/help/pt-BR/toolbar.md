---
title: Referência da barra de ferramentas
summary: Cada botão da barra de ferramentas do CivilCraft, o que faz, a sua tecla, e quando ele fica cinza ou recusa.
keywords: barra de ferramentas, botões, comandos, ferramentas, arquivo, exportar, superfície, projeto, editar, exibir, menu
from: 5f38e52c
---

A barra de ferramentas percorre o topo do aplicativo em sete grupos: {{ui:Arquivo}}, {{ui:Editar}} e {{ui:Exibir}} primeiro, depois {{ui:Exportar}}, {{ui:Superfície}}, {{ui:Projeto}} e {{ui:GIS}}. Cada botão mostra sua dica e sua tecla quando você passa o ponteiro sobre ele. Em um layout com linhas de ferramentas, caixa de ferramentas ou conjuntos de ferramentas, Arquivo, Editar, Exibir e um grupo {{ui:Área de trabalho}} (Civil, Paisagismo, Linhas de transmissão) vêm primeiro, e só as ferramentas da área de trabalho em que você está aparecem depois deles.

## Arquivo

| Botão | Tecla | O que faz |
|---|---|---|
| {{ui:Novo}} | nenhuma | Inicia um projeto vazio. Pergunta antes se há alterações não salvas. |
| {{ui:Abrir}} | {{key:Mod+O}} | Abre um arquivo de pontos (CSV, TXT), LandXML ou um projeto do CivilCraft. |
| {{ui:Salvar}} | {{key:Mod+S}} | Baixa o projeto como `<nome>.civilcraft`. |

## Exportar

| Botão | Tecla | O que faz |
|---|---|---|
| {{ui:LandXML}} | nenhuma | Baixa `<nome>.xml`: pontos, superfícies, alinhamentos, perfis e a rede de tubos como LandXML 1.2. "Nada para exportar ainda." quando o projeto está vazio. |
| {{ui:DXF}} | nenhuma | Baixa `<nome>.dxf`: os traçados da planta como DXF R12. |
| {{ui:PDF}} | {{key:Mod+P}} | Abre **Plotar a planta em PDF**. "Nada para plotar ainda." quando o projeto está vazio. |

## Superfície

| Botão | Tecla | O que faz |
|---|---|---|
| {{ui:Linha de quebra}} | {{key:B}} | Clique nos pontos de levantamento em ordem, {{key:Enter}} para finalizar. A linha de quebra assume as cotas dos pontos. |
| {{ui:Limite}} | {{key:O}} | Clique nos cantos do limite externo, {{key:Enter}} para finalizar. Substitui qualquer limite. |

Ambos dizem "Não há superfície ainda: abra primeiro os pontos de levantamento." quando não há superfície.

## Projeto

| Botão | Tecla | O que faz |
|---|---|---|
| {{ui:Alinhamento}} | {{key:A}} | Clique nos PIs em ordem, {{key:Enter}} para finalizar. |
| {{ui:Plataforma}} | {{key:G}} | Clique nos cantos da plataforma, {{key:Enter}} para finalizar. Como as ferramentas de superfície, avisa quando não há superfície; uma plataforma só é terraplenada sobre uma. |
| {{ui:Tubos}} | {{key:P}} | Clique nas estruturas de montante para jusante (clique em uma existente para se unir a ela), {{key:Enter}} para finalizar. |
| {{ui:Perfil}} | {{key:R}} | Mostra ou oculta a vista de perfil sob a planta. |

## Editar

| Botão | Tecla | O que faz |
|---|---|---|
| {{ui:Desfazer}} | {{key:Mod+Z}} | Desfaz a última alteração (até 200). Cinza quando não há nada para desfazer. |
| {{ui:Refazer}} | {{key:Mod+Y}} | Refaz o que foi desfeito. Cinza quando não há nada para refazer. |
| {{ui:Copiar}} | {{key:Mod+C}} | Copia os pontos de levantamento selecionados, e os coloca na área de transferência como linhas de pontos que uma planilha aceita. Cinza até que pontos sejam selecionados. |
| {{ui:Colar}} | {{key:Mod+V}} | Cola pontos: eles seguem o ponteiro, e um clique os coloca com números que nenhum outro ponto tem. Linhas de pontos copiadas em uma planilha também são coladas. |
| {{ui:Mais}} | nenhuma | Abre o menu abaixo. |

O menu {{ui:Mais}}:

| Item | Tecla | O que faz |
|---|---|---|
| {{ui:Recortar}} | {{key:Mod+X}} | Copia os pontos selecionados e os exclui (uma etapa de desfazer). |
| {{ui:Copiar}} | {{key:Mod+C}} | Como o botão {{ui:Copiar}}. |
| {{ui:Colar}} | {{key:Mod+V}} | Como o botão {{ui:Colar}}. |
| {{ui:Colar no mesmo local}} | {{key:Mod+Shift+V}} | Cola os pontos nas próprias coordenadas, com números que nenhum outro ponto tem. |
| {{ui:Duplicar}} | {{key:Mod+D}} | Uma cópia dos pontos selecionados segue o ponteiro; clique onde ela deve ir. A área de transferência não é alterada. |
| {{ui:Excluir}} | {{key:Delete}} | Exclui os pontos de levantamento selecionados, ou o alinhamento, a plataforma, a estrutura (com seus tubos), o tubo ou o PIV selecionados. |
| {{ui:Selecionar todos os pontos}} | {{key:Mod+A}} | Seleciona todos os pontos de levantamento. |
| {{ui:Limpar seleção}} | {{key:Esc}} | Limpa a seleção. |

Um item que não pode agir agora fica cinza, e a dica dele diz o motivo. Detalhes: [Selecionar, copiar e colar pontos de levantamento](topic:copy-paste-points).

Desfazer cobre alterações no projeto, nas configurações da superfície e nos pontos de levantamento (colar, recortar, duplicar, excluir). Ele não cobre configurações de exibição, e abrir ou importar qualquer arquivo o limpa.

## GIS

| Botão | Tecla | O que faz |
|---|---|---|
| {{ui:Coordenadas}} | nenhuma | Abre a caixa de diálogo **Sistema de coordenadas**: diga em que sistema o projeto está, ou use coordenadas de terreno ou locais. Veja [Definir o sistema de coordenadas do projeto](topic:coordinate-systems) e [Coordenadas de terreno e locais](topic:ground-and-local-coordinates). |
| {{ui:Importar}} | nenhuma | Importa dados de GIS: shapefiles, GeoJSON, GeoPackage, grades de elevação e LiDAR. Veja [Importar dados de GIS](topic:gis-import). |
| {{ui:Exportar}} | nenhuma | Exporta os dados como construídos para o departamento de GIS. Veja [Exportar dados como construídos para GIS](topic:gis-export). |
| {{ui:Analisar}} | nenhuma | Abre o painel de análise de GIS: zona de influência, sobreposição, junção espacial, seleção por atributo, medição. Veja [Analisar camadas de GIS](topic:gis-analysis). |
| {{ui:Tabela de atributos}} | nenhuma | Em Superfície › Mais. Abre a tabela de atributos de uma camada de GIS: ordenar, filtrar, selecionar, editar, adicionar campos, calcular, salvar como CSV. Veja [Trabalhar com a tabela de atributos de uma camada](topic:gis-table). |
| {{ui:Mapa}} | nenhuma | Abre a caixa de diálogo **Camadas de mapa**: uma imagem georreferenciada, ou servidores de mapas que você adiciona, desenhados sob a planta. Veja [Mostrar camadas de mapa sob a planta](topic:map-layers). |

As ferramentas de GIS carregam na primeira vez que você usa um desses botões, quando abre um arquivo de GIS, ou quando abre um projeto que tem um sistema de coordenadas ou camadas de GIS.

## Exibir

| Botão | Tecla | O que faz |
|---|---|---|
| {{ui:Selecionar}} | {{key:V}} ou {{key:Esc}} | Clique para selecionar alinhamentos, plataformas, estruturas, tubos e pontos ({{key:Shift}} e um clique ou um arrasto acrescentam pontos); arraste alças para mover PIs, cantos de plataforma e estruturas. |
| {{ui:Ajustar}} | {{key:F}} | Aproxima a planta para mostrar a superfície, os pontos, os alinhamentos e as plataformas (na visualização 3D: mostra tudo). |
| {{ui:3D}} | {{key:D}} | Mostra o site em 3D sobre a planta, ou volta para a planta. A barra sobre a visualização 3D define a vista, o exagero, as cores e o que aparece, e exporta GLB ou OBJ. Veja [Ver o site em 3D](topic:site-3d). |

## Botões nos painéis

| Botão | Onde | O que faz |
|---|---|---|
| {{ui:Abrir o site de exemplo}} | A caixa sobre uma planta vazia | Carrega o levantamento de exemplo (precisa de conexão, a menos que o CivilCraft esteja salvo para uso offline) |
| {{ui:Remover o limite}} | Painel esquerdo, Superfície | Retira o limite externo |
| {{ui:Remover linhas de quebra desenhadas}} | Painel esquerdo, Superfície | Remove todas as linhas de quebra desenhadas com a ferramenta (não os grupos de linhas de quebra) |
| {{ui:Reconstruir a superfície a partir dos pontos}} | Painel esquerdo, Superfície (somente superfície de LandXML) | Descarta a TIN do LandXML e constrói a partir dos pontos; não pode ser desfeito |
| {{ui:Começar do terreno}} | Painel direito, Alinhamento | Começa um perfil de projeto com um PIV no terreno em cada extremidade |
| {{ui:Vista do perfil}} | Painel direito, Alinhamento | Abre a vista de perfil deste alinhamento |
| {{ui:Adicionar PIVs}} | Barra do perfil | Enquanto pressionado, um clique no perfil adiciona um PIV |
| {{ui:Definir todas as cotas de fundo pelas regras}} | Painel direito, Rede de tubos | Define as cotas de fundo de todos os tubos pelas regras |
| {{ui:Definir suas cotas de fundo pelas regras}} | Painel direito, Tubo | Define as cotas de fundo deste tubo pelas regras |
