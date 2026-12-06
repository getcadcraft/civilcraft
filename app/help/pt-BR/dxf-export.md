---
title: "Exportar a planta para DXF"
summary: "Grave o desenho linear da planta como DXF R12, em camadas nomeadas, com as curvas de nível nas suas elevações e as linhas de quebra em 3D, para qualquer programa de CAD."
keywords: "dxf, dwg, cad, exportação, desenho linear, r12, 2000, 2004, 2007, 2010, 2013, 2018, camadas, curvas de nível, troca de desenhos, mapa base, fundo"
from: 34849cc2
---

{{ui:DXF}} grava o que a planta mostra como um arquivo DXF no formato R12, a versão que todo programa de CAD abre. Se você já usou o AutoCAD ou o Civil 3D, abra-o ou insira-o como faria com qualquer DXF.

## Exportar

1. Monte a planta do jeito que quiser o desenho: em **Exibição**, escolha a superfície (existente ou proposta), o intervalo das curvas e quais itens estão ligados (curvas, rótulos, pontos, rótulos dos pontos, triângulos, linhas de quebra, borda da superfície, tubos, setas de declividade).
2. Clique em {{ui:DWG/DXF}} no grupo **Exportar** e escolha {{ui:DXF (R12, texto): o arquivo de troca simples}}, depois {{ui:Baixar}}.
3. O navegador baixa `<name>.dxf`. A barra de status diz, por exemplo, "Exportado DXF R12: 2,140 objetos; rótulos dimensionados para 1" = 40'. As faixas não são exportadas."

As coordenadas são gravadas nas unidades do projeto, com os seus valores reais (coordenadas de plano estadual permanecem como estão). Nada é escalado nem movido.

## O que há no arquivo

| Item | Entidade DXF | Camada |
|---|---|---|
| Curvas de nível menores e maiores | Polilinhas 2D na sua elevação | C-TOPO-MINR, C-TOPO-MAJR |
| Rótulos das curvas de nível | Texto | C-TOPO-TEXT |
| Triângulos | Polilinhas | C-TOPO-TINN |
| Linhas de quebra e limite | Polilinhas 3D | C-TOPO-BRKL |
| Borda da superfície | Polilinhas | C-TOPO-BNDY |
| Setas de declividade | Polilinhas | C-TOPO-SLOP |
| Pontos de levantamento e os seus rótulos | Pontos (com elevação), texto | V-NODE, V-NODE-TEXT |
| Linhas a partir de códigos de linha | Polilinhas 3D | V-NODE-LINE |
| Eixos de alinhamento | Linhas e arcos | C-ROAD-CNTR |
| Marcas e rótulos de estacas | Polilinhas, texto | C-ROAD-STAN |
| Bordas de corredor | Polilinhas | C-ROAD-CORR |
| Linhas de amostragem | Polilinhas | C-ROAD-SCTN |
| Plataformas, linhas de pé de talude, linhas de talude | Polilinhas | C-GRAD-PADS, C-GRAD-DAYL, C-GRAD-SLOP |
| Linhas de feição | Polilinhas 3D (arcos em trechos dentro de 0.01; veja [Linhas de feição](topic:feature-lines)) | C-GRAD-FEAT |
| Trajetórias de varredura | Polilinhas, texto | C-ROAD-SWPT |
| Tubos, estruturas e rótulos | Polilinhas, texto | C-STRM-PIPE, C-STRM-STRC, C-STRM-TEXT |
| Tubos e estruturas com problemas | Polilinhas | C-STRM-PROB |

Cada camada tem uma cor. A lista completa está em [Camadas da planta](topic:plan-layers).

## Tamanho do rótulo

O texto precisa ter um tamanho em unidades de desenho. O CivilCraft dimensiona os rótulos para a escala em que a planta inteira cabe em uma folha Tabloid (pés) ou em uma folha A3 (metros), e informa a escala na mensagem de status. Se você plotar em outra escala no seu programa de CAD, escale o texto ali.

## O que não é exportado

- Faixas de elevação (somente na tela).
- A vista de perfil. Os perfis saem como LandXML, não como desenho.
- A própria superfície como objeto 3D. Use LandXML para o TIN, ou ligue {{ui:Triângulos}} para obter as suas arestas como desenho linear.
- Tudo o que você desligou em **Exibição**.
- Elementos de construção (linhas de projeto tracejadas), a menos que você marque {{ui:Incluir elementos de construção}} na caixa de exportação.

## DWG

{{ui:DWG/DXF}} grava o mesmo desenho linear também como um desenho DWG. A caixa dele pede o formato: DXF, ou um DWG de 2000, 2004, 2007, 2010, 2013 ou 2018. O 2000 abre em quase todo programa de CAD, antigo e novo; escolha um mais novo quando quem receber o desenho pedir. A sua escolha fica lembrada neste navegador.

1. Clique em {{ui:DWG}} no grupo **Exportar**.
2. Escolha o **Formato** e clique em **Baixar DWG**.
3. O navegador baixa `<name>.dwg`. A barra de status diz o que foi gravado, por exemplo "DWG exportado (formato 2018): 12 polilinhas, 40 rótulos em 9 camadas".

O DWG tem as mesmas camadas, cores, curvas (como polilinhas na sua elevação), linhas de quebra 3D, rótulos e pontos do DXF, nas mesmas coordenadas. Nomes de camada que um DWG não comporta são alterados, e a mensagem de status diz isso. O CivilCraft grava o DWG com o seu próprio código, então nada sai do seu computador.

### Camadas de mapa no DWG

Um desenho DWG não pode conter uma imagem dentro de si: os programas de CAD mostram uma imagem ao lado do desenho. Quando as camadas de mapa estão sendo exibidas, a caixa oferece **Camadas de mapa como uma imagem ao lado do desenho**. Com ela marcada, o download é um `.zip` contendo `<name>.dwg`, `<name>-map.png` (as camadas de mapa sobre o desenho inteiro, até 4,096 pixels de largura) e `<name>-map.pgw` (o seu arquivo de mundo, para programas de GIS). O desenho mostra a imagem como uma figura na camada G-MAP-IMAG, no lugar. Descompacte os arquivos em uma pasta e mantenha-os juntos.
