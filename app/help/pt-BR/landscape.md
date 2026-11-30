---
title: O espaço de trabalho de Paisagismo
summary: Planos de plantio, terraplenagem, pavimentação, muros, degraus, irrigação e folhas de paisagismo sobre o mesmo site, as mesmas superfícies e o mesmo arquivo do trabalho civil.
keywords: paisagismo, arquitetura paisagística, jardim, plantio, plantas, árvores, terraplenagem, pavimentação dura, pavimentação, irrigação, aspersores, espaço de trabalho, projeto do site, plano de paisagismo
from: 0e6c88cb
---

O espaço de trabalho de Paisagismo coloca as ferramentas de projeto paisagístico sobre o site do CivilCraft que você já tem: os mesmos pontos de levantamento, o mesmo terreno natural, a mesma superfície projetada e o mesmo arquivo de projeto.

## Abrir

Escolha {{ui:Superfície}} › {{ui:Mais}} › {{ui:Área de trabalho de paisagismo}}. A barra de ferramentas então mostra uma escolha **Área de trabalho** e um grupo **Paisagismo**, e os grupos Superfície, Projeto e GIS saem de cena para abrir espaço. Escolha **Civil** em Área de trabalho para voltar. A escolha Área de trabalho fica depois de Arquivo, Editar e Exibir; em um layout com linhas de ferramentas, caixa de ferramentas ou conjuntos de ferramentas, ela é um grupo de botões sempre presente. O CivilCraft lembra a área de trabalho que você usou por último neste computador.

O painel esquerdo ganha três seções no topo:

- **Plantas**: a lista de plantas, para pesquisar e escolher o que colocar. Veja [A lista de plantas](topic:plant-list).
- **Verificações de terraplenagem**: análise de declividade, setas de fluxo e empoçamento. Veja [Terraplenagem para paisagismo](topic:landscape-grading).
- **Irrigação**: os aspersores e tubos que você coloca em seguida, e as configurações do suprimento de água. Veja [Irrigação](topic:irrigation).

## O que há no grupo Paisagismo

| Ferramenta | O que faz | Tópico |
|---|---|---|
| **Planta**, **Canteiro**, **Sebe** | Plantas isoladas, canteiros de plantio preenchidos no espaçamento das plantas, sebes ao longo de uma linha | [Plantio](topic:planting) |
| **Terraplenar** | Plataformas, bermas, valetas, áreas de terraplenagem com cotas pontuais e curvas de nível, verificações de talude e de fluxo | [Terraplenagem](topic:landscape-grading) |
| **Pavimentação dura** | Pavimento, caminhos, muros, meios-fios, rampas e degraus que seguem o terreno | [Pavimentação dura](topic:hardscape) |
| **Áreas** | Áreas plantadas: gramados, canteiros, campos e cobertura do solo com uma composição de camadas, recortadas em volta da pavimentação dura | [Áreas plantadas](topic:planted-areas) |
| **Níveis** | Modificadores do terreno em ordem, com corte e aterro, cotas pontuais, setas de gradiente e linhas de seção | [Modificadores do terreno](topic:ground-modifiers), [Seções](topic:landscape-sections) |
| **Irrigação** | Aspersores, tubos, válvulas, linhas de gotejamento, o suprimento, a cobertura e uma verificação hidráulica | [Irrigação](topic:irrigation) |
| **Mais** | A partir de uma linha (objetos mantidos ligados ao traçado), o quantitativo de plantas, a tabela de plantas, planilhas, representações gráficas das plantas, objetos de forma livre, folhas de paisagismo e o conjunto de publicação, exportação IFC, tamanho das plantas e rótulos | [Objetos a partir de linhas](topic:objects-from-lines), [Registros de plantas](topic:plant-records), [Planilhas](topic:worksheets), [Folhas de paisagismo](topic:landscape-sheets), [Objetos de forma livre](topic:freeform-objects) |

Tudo o que você adiciona é uma etapa de desfazer, é salvo no arquivo do projeto e desenha na planta em camadas chamadas `L-PLNT-…`, `L-GRAD-…`, `L-HARD-…` e `L-IRRG-…`, de modo que as exportações DXF, DWG e PDF também as levam.

## Uma superfície para tudo

Plataformas, bermas, valetas, áreas de terraplenagem, pavimentação e caminhos são terraplenados na **superfície projetada**, a mesma que corredores e plataformas usam. O **terreno natural** nunca muda. As plantas ficam sobre o terreno que está sob elas, então se movem quando a terraplenagem muda. A terraplenagem conta a terraplenagem paisagística junto com todo o resto.

:::tip
Não conhece ainda? [Projete um jardim, do começo ao fim](topic:landscape-walkthrough) percorre todo o espaço de trabalho no site de exemplo.
:::
