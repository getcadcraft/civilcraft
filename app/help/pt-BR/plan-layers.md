---
title: "Camadas da planta"
summary: "Os nomes de camada, as cores e as espessuras de linha fixos que o CivilCraft usa na tela, no DXF e no PDF, e qual configuração de exibição controla cada um."
keywords: "camadas, nomes de camada, ncs, cores, aci, espessuras de linha, camadas dxf, pdf, configurações de exibição, desenho linear"
from: fb131a75
---

Tudo na planta pertence a uma camada. Os nomes seguem o padrão comum de camadas civis (disciplina, grupo principal, grupo secundário). As camadas são fixas nesta versão: você não pode renomeá-las, alterar as suas cores nem acrescentar as suas próprias. No DXF, cada camada tem o número de cor mostrado; no PDF, com {{ui:Cores das camadas}}, as mesmas cores são usadas, e com {{ui:Preto}} tudo sai impresso em preto.

| Camada | Contém | Cor (número DXF) | Visível quando |
|---|---|---|---|
| C-TOPO-MINR | Curvas de nível intermediárias | Cinza (8) | {{ui:Curvas de nível}} |
| C-TOPO-MAJR | Curvas mestras | Branco ou preto (7) | {{ui:Curvas de nível}} |
| C-TOPO-TEXT | Rótulos das curvas de nível | Branco ou preto (7) | {{ui:Curvas de nível}} e {{ui:Rótulos das curvas de nível}} |
| C-TOPO-TINN | Arestas de triângulos | Cinza (8) | {{ui:Triângulos}} |
| C-TOPO-BRKL | Linhas de quebra e o limite | Laranja (30) | {{ui:Linhas de quebra}} |
| C-TOPO-BNDY | Borda da superfície | Branco ou preto (7) | {{ui:Borda da superfície}} |
| C-TOPO-SLOP | Setas de declividade | Ciano (4) | {{ui:Setas de declividade}} |
| V-NODE | Pontos de levantamento | Verde (3) | {{ui:Pontos}} |
| V-NODE-TEXT | Rótulos dos pontos: número, elevação, descrição | Verde (3) | {{ui:Pontos}} e {{ui:Rótulos dos pontos}} |
| V-NODE-LINE | Linhas a partir de códigos de linha (grupos que não são linhas de quebra) | Verde (3) | {{ui:Pontos}} |
| C-ROAD-CNTR | Eixos de alinhamento | Vermelho (1) | Sempre |
| C-ROAD-STAN | Marcas e rótulos de estacas, PC e PT | Vermelho (1) | Sempre |
| C-ROAD-CORR | Bordas de corredor | Amarelo (2) | Sempre |
| C-ROAD-SCTN | Linhas de amostragem (onde as seções são cortadas) | Cinza (8) | Quando o alinhamento tem linhas de amostragem |
| C-GRAD-PADS | Contornos de plataformas | Azul (5) | Sempre |
| C-GRAD-DAYL | Linhas de pé de talude | Magenta (6) | Sempre |
| C-GRAD-SLOP | Linhas de talude de terraplenagem | Magenta (6) | Sempre |
| C-GRAD-FEAT | Linhas de feição (3D) | Verde (3) | Sempre |
| C-GRAD-CONS | Elementos de construção (tracejados, violeta); deixados de fora das folhas e exportações, a menos que sejam pedidos | Violeta (200) | {{ui:Elementos de construção}} |
| C-ROAD-SWPT | Trajetórias de varredura: contorno, trilhas das rodas mais externas, nome | Laranja (30) | Sempre |
| C-STRM-PIPE | Tubos | Azul (5) | {{ui:Tubos}} |
| C-STRM-STRC | Estruturas | Azul (5) | {{ui:Tubos}} |
| C-STRM-TEXT | Rótulos de tubos e estruturas | Azul (5) | {{ui:Tubos}} |
| C-STRM-PROB | Tubos e estruturas com problemas | Vermelho (1) | {{ui:Tubos}} |

Três outras chaves em **Mostrar** ocultam o que a planta desenha, e são salvas com o projeto: {{ui:Elementos de construção}}, {{ui:Texto e rótulos}} (todo nome e rótulo exceto os medidos) e {{ui:Cotas}} (os rótulos medidos: cotas pontuais, estacas, declividades, camada C-ANNO-LABL). Elas alteram a tela e as folhas e exportações feitas a partir dela. Elementos de construção ocultos continuam controlando modelos, alvos e recortes.

As linhas de quebra só são desenhadas enquanto **Superfície** em **Exibição** estiver em {{ui:Terreno natural}}; o limite é desenhado com qualquer uma das superfícies.

## Espessuras de linha no PDF

| Espessura | Camadas |
|---|---|
| 0.50 mm | Eixos de alinhamento, plataformas, tubos, tubos com problemas |
| 0.35 mm | Curvas mestras, linhas de pé de talude, estruturas |
| 0.25 mm | Linhas de quebra |
| 0.13 mm | Curvas intermediárias |
| 0.09 mm | Arestas de triângulos, linhas de talude de terraplenagem |
| 0.18 mm | Todo o resto |

Os arquivos DXF não levam espessuras de linha; defina-as por camada no seu programa de CAD.

## Tamanhos de rótulo

Os rótulos são dimensionados no papel: rótulos de curvas de nível 2.0 mm, rótulos de estacas 1.8 mm, rótulos de PC e PT e de tubos e estruturas 1.6 mm, rótulos de pontos 1.5 mm. Os rótulos de tubos dão o nome, o diâmetro e a declividade; os de estruturas dão o nome e a tampa. Na tela, eles mantêm o mesmo tamanho ao dar zoom. No DXF, são escalados para a escala indicada na mensagem de exportação; veja [Exportar a planta para DXF](topic:dxf-export).

## Não mostrado em nenhuma camada

As faixas de elevação são desenhadas sob o desenho linear, apenas na tela. A vista de perfil não faz parte da planta.
