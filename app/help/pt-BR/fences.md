---
title: "Cercas"
summary: "Uma cerca ao longo de uma linha, lote ou plataforma: postes, travessas, painéis ou grades, portões, inclinados ou escalonados no terreno, uma tabela de quantitativos, símbolos de planta e elementos IFC. Também disponível para um assistente."
keywords: "tipo de cerca, biblioteca, cerca, postes, travessas, painéis, grades, portão, inclinada, escalonada, terreno, tabela, ifc, guarda-corpo, divisa"
from: bdfeb7a9
---

Faça uma cerca ao longo de uma linha de feição, de um alinhamento, de um lote ou de uma plataforma, com os seus postes e portões posicionados para você.

## Fazer uma cerca

1. Selecione uma linha, um lote ou uma plataforma.
2. Abra **Superfície, Mais, Cercas...** (na faixa de opções: a guia {{ui:Implantação}}, grupo {{ui:Projeto do terreno}}).
3. Escolha o estilo (painéis, travessas ou grades), inclinada ou escalonada, a altura, o espaçamento entre postes e a largura do portão, depois **Cerca ao longo da seleção**, ou **Com um portão** para pôr um portão no meio do trecho reto mais longo.

**Tipo de cerca** puxa um tipo de cerca da Biblioteca (Tipos, Barreiras, com o subtipo cerca): o seu estilo, altura, espaçamento entre postes, travessas e tamanhos de grade viram os da nova cerca, e a cerca mantém o nome do tipo para a tabela e para o IFC. Escolha um tipo que a Biblioteca lista, ou **De um arquivo de item da Biblioteca...** para ler um que você salvou. Uma altura ou um espaçamento entre postes que você digitar na janela prevalece sobre o do tipo. **Sem tipo da Biblioteca** volta às escolhas da própria janela.

Os postes ficam nas extremidades, em cada canto (um vértice que vira 20 graus ou mais), nos dois lados de cada portão e em vãos iguais entre eles, nenhum mais longo que o espaçamento. Os painéis **inclinados** acompanham o terreno entre os seus postes. Os painéis **escalonados** ficam nivelados e dão degrau nos postes; a folga sob um painel é mais larga no seu poste mais baixo, e a janela avisa quando essa folga passa do limite, ou quando o terreno sobe através de um painel. Portões de 6 pés (1.8 m) ou mais largos têm duas folhas; a planta mostra as folhas abertas com o seu giro.

## Tabela e saídas

Cada cerca mostra o seu comprimento, os postes por tipo, os painéis, os portões e os degraus, com uma tabela de quantitativos em **CSV** dos postes, painéis, travessas, grades e portões. A planta tem as camadas de cerca (C-FENC, C-FENC-POST, C-FENC-GATE) para PDF, DXF e DWG. A exportação IFC leva os postes (IfcMember, poste), os painéis (IfcRailing, painel de cerca definido pelo usuário), as travessas (IfcMember) e os portões (IfcDoor, portão), um sistema por cerca.

## De um assistente

`fence_build` faz uma cerca (pontos ou uma linha, lote ou plataforma com nome, portões por estaca) e `fence_list` lista as cercas com a sua tabela.

## O que não está feito

Os tamanhos iniciais são escolhas usuais, não uma norma. Os tipos da Biblioteca são levados apenas como nome. Os portões devem estar em um só trecho reto. O BimCraft ainda não tem esta ferramenta.
