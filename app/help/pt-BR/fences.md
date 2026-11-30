---
title: Cercas
summary: Uma cerca ao longo de uma linha, parcela ou plataforma: mourões, travessas, painéis ou ripas, portões, inclinados ou escalonados no terreno, um quantitativo, símbolos de planta e elementos IFC. Também disponível para um assistente.
keywords: tipo de cerca, biblioteca, cerca, mourões, travessas, painéis, ripas, portão, inclinada, escalonada, terreno, quantitativo, ifc, guarda-corpo, limite
from: 74cd5324
---

Faça uma cerca ao longo de uma linha de feição, de um alinhamento, de uma parcela ou de uma plataforma, com seus mourões e portões posicionados para você.

## Fazer uma cerca

1. Selecione uma linha, uma parcela ou uma plataforma.
2. Abra **Superfície, Mais, Cercas...**
3. Escolha o estilo (painéis, travessas ou ripas), inclinada ou escalonada, a altura, o espaçamento dos mourões e a largura do portão, depois **Cerca ao longo da seleção**, ou **Com portão** para colocar um portão no meio do trecho reto mais longo.

**Tipo de cerca** pega um tipo de cerca da Biblioteca (Tipos, Barreiras, com o subtipo cerca): seu estilo, sua altura, seu espaçamento dos mourões, suas travessas e os tamanhos de ripas tornam-se os da nova cerca, e a cerca mantém o nome do tipo para o quantitativo e para o IFC. Escolha um tipo que a Biblioteca lista, ou **De um arquivo de item da Biblioteca...** para ler um que você salvou. Uma altura ou um espaçamento de mourões que você digitar na janela prevalece sobre o do tipo. **Nenhum tipo da Biblioteca** volta às escolhas da própria janela.

Os mourões vão nas extremidades, em cada canto (um vértice que gira 20 graus ou mais), em ambas as bordas de cada portão e em vãos iguais entre eles, nenhum mais longo que o espaçamento. Os painéis **inclinados** seguem o terreno entre seus mourões. Os painéis **escalonados** ficam nivelados e dão degrau nos mourões; a folga sob um painel é mais larga no seu mourão mais baixo, e a janela avisa quando essa folga passa do limite, ou quando o terreno sobe através de um painel. Portões de 6 ft (1,8 m) e mais largos recebem duas folhas; a planta mostra as folhas abertas com seu giro.

## Quantitativo e saídas

Cada cerca mostra seu comprimento, mourões por tipo, painéis, portões e degraus, com um quantitativo em **CSV** de mourões, painéis, travessas, ripas e portões. A planta tem camadas de cerca (C-FENC, C-FENC-POST, C-FENC-GATE) para PDF, DXF e DWG. A exportação IFC contém os mourões (IfcMember, post), os painéis (IfcRailing, user defined fence panel), as travessas (IfcMember) e os portões (IfcDoor, gate), um sistema por cerca.

## Por um assistente

`fence_build` faz uma cerca (pontos ou uma linha, parcela ou plataforma nomeada, portões por estaca) e `fence_list` lista as cercas com seu quantitativo.

## O que não foi feito

Os tamanhos iniciais são escolhas comuns, não um código. Tipos da Biblioteca são carregados somente como um nome. Os portões devem estar em um único trecho reto. O BimCraft ainda não tem esta ferramenta.
