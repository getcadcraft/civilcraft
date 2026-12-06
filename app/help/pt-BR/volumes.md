---
title: Volumes de terraplenagem
summary: Leia os volumes de corte, aterro e líquido entre o terreno natural e a superfície projetada, por plataforma e corredor e no total, e entenda o método da grade por trás deles.
keywords: volumes, terraplenagem, corte, aterro, líquido, corte e aterro, quantitativos, método da grade, comparação de superfícies, superfície de volume, jardas cúbicas, metros cúbicos
from: 7f075ec6
---

Assim que uma plataforma ou um corredor é terraplenado sem problemas, o CivilCraft compara a superfície projetada com o terreno natural e informa corte e aterro. Os números são atualizados a cada alteração.

## Onde lê-los

- **Terraplenagem** no painel direito, com nada selecionado (a vista **Projeto**), quando há pelo menos uma plataforma ou um corredor.
- **Terraplenagem** no painel direito, quando uma plataforma está selecionada (os mesmos totais para o projeto inteiro).
- A linha sob as configurações de um corredor, com o corte e o aterro próprios desse corredor.

O bloco **Terraplenagem** mostra:

- **Corte**, **Aterro** e **Líquido** (com "aterro" ou "corte" depois, o que for maior)
- uma linha por item quando há mais de um, por exemplo "Plataforma 1: corte 120.4 jd³, aterro 310.2 jd³"
- a linha do método: "Método da grade: terreno natural e superfície terraplenada amostrados a cada 0.5 ft dentro das linhas de pé de talude (92.891 células). Nenhum empolamento ou contração aplicado."

Os volumes ficam em jardas cúbicas em projetos em pés e em metros cúbicos em projetos métricos.

## Enviar para o TakeoffCraft

Para orçar a terraplenagem, escolha {{ui:Enviar para o TakeoffCraft}} na base do bloco **Terraplenagem**. O CivilCraft salva um arquivo de quantitativos (`<site>.quantities.json`) com duas quantidades: corte e aterro, em jardas cúbicas (projeto em pés) ou metros cúbicos (projeto métrico), os mesmos números do bloco, até a centésima. Abra-o no TakeoffCraft com **Abrir orçamento**, ou solte-o ali: eles se tornam dois itens que você pode precificar ([Corte e aterro do CivilCraft](app:takeoffcraft/earthwork#cut-and-fill-from-civilcraft)). Envie de novo depois de uma alteração e abra o novo arquivo: os mesmos itens recebem os novos números.

Somente os totais são enviados, então nada é contado duas vezes; a nota do arquivo lista o corte e o aterro próprios de cada plataforma e corredor.

## Como são calculados

O CivilCraft usa o **método da grade**:

1. Uma grade de células quadradas é sobreposta à área dentro de cada linha de pé de talude.
2. No centro de cada célula, as duas superfícies são amostradas.
3. Cada célula conta como um prisma: a diferença de cota vezes a área da célula. Onde a superfície projetada está mais baixa, há corte; mais alta, aterro.
4. As células são somadas.

O tamanho da célula é escolhido para você de modo que o retângulo em volta das áreas terraplenadas tenha cerca de 250.000 células, arredondado para um valor cômodo (1, 2 ou 5 vezes uma potência de dez). Você não pode defini-lo ainda. A linha do método informa o tamanho e o número de células. Células menores são mais precisas ao longo das bordas; em células inteiras entre planos retos, o resultado é exato.

## Coisas a saber

- Somente a área dentro das linhas de pé de talude é contada. O terreno fora delas não muda.
- Uma plataforma ou um corredor com problema não é terraplenado e não acrescenta nada. Se o bloco disser "Ainda não há volumes: uma plataforma precisa terraplenar sem problemas.", procure uma caixa vermelha acima dele.
- Onde os itens se sobrepõem, o de cima substituiu o outro dentro da sua linha de pé de talude, e a sobreposição é contada uma vez: no total e na linha do item de cima. Qual é o de cima, e recortar uma área de um objeto, está em [Mesclar e recortar](topic:merge-and-clip).
- Nenhum fator de empolamento ou de contração é aplicado. Multiplique os resultados você mesmo se precisar de volumes no banco, soltos ou compactados.
- Remoção de capa vegetal, profundidades de pavimento e de sub-leito, e volumes de prisma TIN a TIN ainda não estão disponíveis.

## Conferir um resultado

- Ligue {{ui:Projetado (terraplenado)}} em **Exibição** e observe as curvas de nível dentro das linhas de pé de talude.
- Mova o ponteiro sobre a área terraplenada: a barra de status mostra **Terreno** e **Terraplenado**. A diferença é a profundidade de corte ou de aterro naquele ponto.
- Para um corredor, a leitura da vista de perfil mostra corte ou aterro no eixo em cada estaca.
