---
title: Linhas de amostragem e seções transversais
summary: Corte seções perpendicularmente a um alinhamento, veja o terreno, o projeto e o corte e aterro em cada estaca, e obtenha volumes pelo método da média das áreas extremas.
keywords: diagrama de massas, diagrama de massas, ponto de compensação, contração, expansão, distância de transporte, empréstimo, bota-fora, folhas de seções, folhas de seções transversais, seções pdf, seções, seções transversais, linhas de amostragem, vista de seção, corte, aterro, áreas, média das áreas extremas, volumes por áreas extremas, terraplenagem, estaca, deslocamento, csv
from: 3596db96
---

Uma seção transversal mostra a estrada como ela será construída: perpendicular ao alinhamento, em uma estaca, o terreno natural, o projeto (o corredor ou a plataforma já terraplenada) e o corte e o aterro entre eles.

## Adicionar linhas de amostragem

1. Escolha **Geometria > Seções > Linhas de amostragem...** (ou digite SAMPLELINES). Com um alinhamento selecionado, o painel abre nele; caso contrário, clique em um alinhamento na planta (Esc cancela). No painel, clique em {{ui:Add sample lines}}. As Propriedades do alinhamento mostram o espaçamento em uma linha, com um botão **Abrir linhas de amostragem**.
2. Defina **Cada** (o espaçamento: 50 ft ou 20 m para começar), **Largura esquerda** e **Largura direita** (até onde cada seção se estende a partir do eixo).
3. Para cortar uma seção em uma estaca específica, digite-a em **Adicionar uma estação** (por exemplo `2+35`) e pressione {{key:Enter}}.

As seções são cortadas em todo múltiplo inteiro do espaçamento, nas duas extremidades do alinhamento, no início e no fim de cada curva (PC e PT) e nas estacas que você adicionar. As linhas de amostragem aparecem na planta como linhas cinza atravessando o alinhamento; elas também são exportadas em DXF, DWG e PDF na camada C-ROAD-SCTN. Cada alteração é uma única etapa: {{key:Mod+Z}} a desfaz.

## A vista de seção

Abra-a com {{ui:Section view}} nas **Propriedades** do alinhamento, com {{ui:Sections}} em **Superfície** › {{ui:More}}, ou com {{key:X}}. Ela ocupa o lugar da vista de perfil sob a planta.

- Percorra as seções com as setas da barra, pela lista de estacas, ou com {{key:Left}} e {{key:Right}} quando a vista de seção estiver em foco ({{key:Home}} e {{key:End}} para a primeira e a última).
- A linha cinza é o terreno natural, a linha vermelha é o projeto. O corte é sombreado em laranja, o aterro em verde. Os pontos do corredor são marcados: CL (eixo), EOP (bordo da pista), SH (acostamento) e DL (pé de talude).
- O cabeçalho mostra a estaca, as áreas de corte e aterro desta seção e o exagero vertical. **Ajustar** preenche o painel; escolha 1× para ver a seção em escala real.
- A linha grossa na planta mostra qual seção está na tela.
- **Zoom e pan:** a roda do mouse faz zoom em torno do ponteiro, e arrastar move a vista. {{ui:Fit}} (ou {{key:F}}, ou um duplo clique) ajusta novamente a seção inteira.

## Medir em uma seção

1. Clique em {{ui:Measure}} na barra da seção, ou pressione {{key:M}}. A dica diz "Clique no primeiro ponto e depois no segundo."
2. Clique em dois pontos. Cada um se encaixa no fim de uma linha ou em um ponto do corredor (CL, EOP, SH, DL); mantenha {{key:Alt}} pressionado para um ponto livre.
3. O painel mostra a distância horizontal (ΔH), a distância vertical (ΔV), a inclinação em porcentagem com a sua razão e o comprimento reto, nas unidades do projeto.

Clique novamente para iniciar uma nova medição. {{key:Esc}} a limpa, e {{key:M}} desliga Medir.

## Folhas de seções

{{ui:Section sheets (PDF)}} em **Linhas de amostragem** coloca cada seção em páginas PDF, em linhas da esquerda para a direita e de cima para baixo, na ordem das estacas. Escolha o **Papel**, a **Escala da planta** (a escala horizontal das seções) e o **Exagero do perfil** (1×, 2×, 5× ou 10×); a caixa de diálogo informa quantas seções cabem em uma página e quantas páginas isso resulta.

Cada seção mostra uma grade com deslocamentos e cotas, o terreno natural (tracejado), o projeto, o corte e o aterro sombreados (laranja e verde), os pontos do corredor e, abaixo, a sua estaca e as suas áreas de corte e aterro. Todas as seções nas folhas são desenhadas com o mesmo tamanho, altas o suficiente para a maior delas; quando isso não cabe na página com o exagero escolhido, o CivilCraft usa a maior que cabe e informa isso. A faixa do título indica o alinhamento, as estacas da página, as escalas e "Folha 1 de 3".

## Até onde corte e aterro são medidos

Um corredor pode ter camadas sob o pavimento: camadas do pavimento, componentes do gabarito, trilho. Selecione **Volumes medidos até** na barra da seção para escolher até onde o corte e o aterro são medidos:

- **Superfície inferior** (o padrão): até a base desses componentes, de modo que o corte inclui a espessura do pavimento. A base das camadas de um gabarito de terreno conta da mesma forma (camada vegetal em uma plataforma, base sob um estacionamento), e os totais de terraplenagem seguem essa regra também.
- **Superfície superior**: apenas até o topo do projeto, como era antes de os componentes serem contados.

As áreas no cabeçalho, os volumes abaixo, o CSV e o diagrama de massas seguem essa escolha, e ela é salva com o projeto.

## Volumes por média das áreas extremas

Entre duas seções vizinhas, o volume é a média de suas duas áreas multiplicada pela distância entre as suas estacas. A barra mostra os totais do alinhamento, e {{ui:CSV}} baixa as áreas e os volumes de cada seção com os totais acumulados (jardas cúbicas para projetos em pés, metros cúbicos para os métricos).

**Propriedades** mostra os mesmos totais ao lado dos volumes pelo método da grade de [Volumes de terraplenagem](topic:volumes). Os dois são aproximações diferentes: seções mais próximas as aproximam, e em uma estrada reta em terreno plano eles são iguais.

:::note
Corte e aterro são contados somente dentro das áreas terraplenadas (as linhas de pé de talude de um corredor ou de uma plataforma), como no método da grade. Sem um corredor ou uma plataforma, o projeto é o próprio terreno, então uma seção não mostra corte nem aterro.
:::

## Diagrama de massas

**Diagrama de massas** em **Linhas de amostragem** desenha o diagrama de massas a partir dos mesmos volumes por média das áreas extremas: ao longo das estacas, o total acumulado de corte menos aterro.

- **Contração (−) ou expansão (+) do corte** indica o que uma jarda cúbica de corte produz depois de colocada como aterro: −10 % (o valor inicial, um marcador) significa que ela encolhe para 0.9; rocha que expande pode ser +5 %. Use o valor do seu relatório geotécnico.
- Onde a linha sobe, a estrada está em corte; onde desce, em aterro. Acima de zero (sombreado em laranja), a terra se move no sentido crescente da estaca; abaixo de zero (verde), no sentido decrescente.
- **Pontos de compensação** são onde a linha cruza zero: entre dois deles, corte e aterro se equilibram. A tabela lista cada trecho equilibrado, o volume movimentado (no seu ponto mais alto ou mais baixo) e a distância média de transporte (a área sombreada dividida por esse volume).
- Onde a linha termina fora de zero, o que sobra é **bota-fora** (acima) ou **empréstimo** (abaixo). Nesse último trecho, só a terra além do nível em que a linha termina conta como movimentada.

**CSV** salva a ordenada de massa em cada seção, os trechos e o fator.

## Seções transversais em um arquivo próprio

As linhas de amostragem pertencem ao arquivo em que você está, inclusive em um alinhamento referenciado de outro arquivo (veja Corredores). Um arquivo criado para seções transversais obtém o seu terreno e o seu corredor ao referenciar o alinhamento com **Também trazer o terreno do arquivo de origem** e **Também trazer os corredores desse alinhamento** marcados (veja Corredores): o painel então informa que as suas seções cortam o terreno e os corredores trazidos, e as áreas são iguais às do arquivo de origem. Sem eles, o arquivo precisa do próprio terreno (abrir ou importar os pontos do levantamento ou uma superfície) e de um corredor no alinhamento; o painel Linhas de amostragem informa quando o terreno está faltando.
