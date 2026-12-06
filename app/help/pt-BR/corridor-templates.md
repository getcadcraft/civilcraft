---
title: "Modelos de corredor e modelos de terreno"
summary: "Crie pequenos modelos reutilizáveis (meio-fio e sarjeta, calçada, muro, valeta), monte um corredor a partir deles por estaca com esquerda e direita separadas, divida um alinhamento em vários corredores e sobreponha camadas de materiais em um terreno."
keywords: "modelo, modelos, biblioteca de modelos, criação de modelo, seção-tipo, montagem, subconjunto, componentes, códigos de ponto, condição final, pé de talude, valeta, muro de arrimo, meio-fio, sarjeta, calçada, regiões, intervalo de estacas, vários corredores, esquerda e direita, modelo de terreno, solo vegetal, pavimento, base, sobrepor, materiais, quantitativos"
from: be942855
---

Um **modelo** é uma pequena seção transversal que você desenha uma vez e reutiliza: pontos com deslocamentos, declividades e códigos de ponto, e componentes com materiais. Um corredor pode ser construído a partir de modelos por estaca, com cada lado tendo os seus próprios modelos de pavimento e a sua própria condição final, e os mesmos modelos podem ser sobrepostos a um terreno.

:::warning
Os modelos de exemplo são provisórios para começar. Os números deles não vêm de nenhuma norma ou órgão. Um engenheiro deve conferir cada modelo, e cada valor que você informar, antes de usá-lo em um projeto.
:::

## Abrir os modelos

Abra {{ui:Superfície}} › {{ui:Mais}} › {{ui:Modelos de corredor…}} (na faixa de opções: a guia {{ui:Corredores}}; ou digite {{cmd:TEMPLATES}}). A janela tem três listas:

- **Neste projeto**: os modelos que os corredores e os modelos de terreno deste projeto usam. Eles são salvos no arquivo do projeto.
- **Minha biblioteca**: modelos guardados neste navegador e oferecidos em todos os projetos. Use {{ui:Salvar na Minha biblioteca}} em um modelo do projeto para guardá-lo.
- **Exemplos**: duas faixas com camadas, meio-fio e sarjeta, calçada, pé de talude, valeta, muro de arrimo, solo vegetal abaixo do terreno e pavimento sobre o terreno. Cada um é marcado como "Para conferência por um engenheiro".

{{ui:Usar neste projeto}} copia um modelo da biblioteca ou de exemplo para o projeto. {{ui:Exportar os modelos deste projeto}} os salva como um arquivo `.cctemplates.json`, e {{ui:Importar um arquivo}} lê um deles para o projeto e para Minha biblioteca. Use o arquivo para compartilhar modelos ou levá-los a outro computador.

## Fazer um modelo

{{ui:Novo modelo}} (ou {{ui:Editar}} em um modelo do projeto) abre o editor de modelos. Desenhe o lado direito, para fora a partir do ponto 0,0 do modelo; o lado esquerdo usa o mesmo modelo para fora, para a esquerda.

1. Dê um nome e um tipo: **Pavimento** (o próximo modelo se prende no seu fim), **Condição final** (encontra o terreno) ou **Modelo de terreno**.
2. Adicione **valores**: números com nome, como uma largura `w` ou uma declividade `s`. Uma caixa de número em qualquer parte do modelo aceita um número ou o nome de um valor; `-t` é o valor `t` com sinal negativo. Um corredor pode dar a cada uso do modelo os seus próprios valores, para que um único modelo de meio-fio atenda a qualquer altura de meio-fio.
3. Adicione **pontos** em ordem. Cada um é posicionado a partir de um ponto anterior (ou do ponto 0,0) pela sua restrição:

| Restrição | Posiciona o ponto |
|---|---|
| Deslocamento com declividade | Um deslocamento para fora e uma declividade (desnível por distância horizontal; −0.02 desce 2%) |
| Deslocamento e desnível | Um deslocamento e um desnível |
| Desnível apenas, para cima ou para baixo | Apenas um desnível |
| Talude lateral até o terreno | Para fora a partir do seu ponto até o terreno, na razão de corte onde o terreno está acima e na razão de aterro onde está abaixo |
| Até o terreno | Um deslocamento, depois reto para cima ou para baixo até o terreno |
| Muro de arrimo | Um muro com a espessura que você informar: em corte, o seu topo encontra o terreno na face da estrada; em aterro, a estrada passa por cima dele e a sua face externa desce até o terreno |

   Marque **Topo** para os pontos pelos quais a superfície acabada passa. O último ponto de topo é onde o próximo modelo daquele lado começa. Um **Alvo** permite que um corredor mova o ponto: o seu deslocamento ou a sua elevação vem de uma linha.
4. Adicione **componentes**: formas fechadas por códigos de ponto (`0` é o ponto 0,0), cada uma com nome, material e tipo. As suas áreas dão os volumes.

O desenho acompanha cada mudança em escala real, e a lista abaixo dele diz o que está errado (um ponto que encontra o terreno antes do fim, um valor que o modelo não tem, um componente sem área). {{ui:Adicionar a este projeto}} ou {{ui:Salvar}} o mantém, como um único passo de desfazer.

## Montar um corredor a partir de modelos

Selecione um alinhamento com um corredor e, nas suas Propriedades, encontre o bloco **Corredor - por modelos** e ligue {{ui:Construir a partir de modelos por estaca}}. O corredor começa com os exemplos de duas faixas e de pé de talude nos dois lados.

- **Regiões.** Cada região começa em uma estaca e vai até a da próxima região. {{ui:Adicionar uma região}} acrescenta uma; altere a sua estaca inicial na caixa dela.
- **Esquerda e direita separadas.** Cada lado de cada região tem a sua própria lista de **Pavimento**, do eixo para fora, e a sua própria **Condição final**: pé de talude, uma valeta, um muro, ou qualquer modelo que encontre o terreno. Sem condição final, o lado encontra o pé de talude nos taludes de corte e aterro do corredor. {{ui:Copiar da esquerda para a direita}} copia um lado.
- **Valores e alvos.** Sob cada modelo de um lado, uma caixa por valor (vazio = o valor do próprio modelo) e, para um ponto que recebe um alvo, a linha de feição ou a linha de outro corredor que o move.
- **De** e **Até** limitam o corredor a uma parte do alinhamento.

As seções, as linhas em planta para cada código de ponto, a superfície proposta, a locação e o movimento de terra seguem tudo isso. As Propriedades listam o volume de cada componente por lado e por região (áreas médias das extremidades ao longo do eixo). A superelevação e os alvos de borda do corredor não são usados enquanto ele é construído a partir de modelos.

## Vários corredores em um alinhamento

Em **Corredores neste alinhamento**, {{ui:Adicionar um corredor}} acrescenta um corredor ao restante do alinhamento: o primeiro corredor recebe uma estaca final no meio (ou mantém a sua), e o novo começa ali com a última região de modelos do primeiro. Cada corredor tem o seu próprio nome, intervalo de estacas, modelos e movimento de terra. Desligue um deles com a sua caixa {{ui:Ligado}}. Onde dois intervalos se sobrepõem, o corredor posterior terraplena por cima do anterior.

## Modelos de terreno

Um modelo de terreno sobrepõe as camadas de um modelo sobre um terreno a partir do seu ponto 0,0: uma camada abaixo do ponto 0,0 entra no terreno (solo vegetal a remover), uma camada acima dele fica sobre o terreno (base e pavimento de um estacionamento). Larguras e declividades não importam, apenas a profundidade de cada componente acima ou abaixo do ponto 0,0.

Abra {{ui:Superfície}} › {{ui:Mais}} › {{ui:Modelos de terreno…}} (na faixa de opções: a guia {{ui:Superfícies}}, grupo {{ui:Terrenos}}; ou digite {{cmd:TERRAINTEMPLATES}}); o bloco também está nas Propriedades do projeto. {{ui:Adicionar um modelo de terreno}} acrescenta um com o exemplo de solo vegetal. Para cada um, escolha:

- o **modelo** (os seus valores podem ser alterados só para este),
- o **terreno**: o terreno natural ou a superfície proposta,
- a **forma** que o recorta: o terreno inteiro, um lote, uma plataforma ou uma linha de feição fechada. Vários modelos de terreno podem usar formas diferentes sobre o mesmo terreno.

Cada camada lista a sua espessura, a sua área em planta e o seu volume. O volume é a área em planta vezes a espessura, medida reta para baixo; a área é medida em grade, e a área sobreposta (inclinada) também é informada. As formas são desenhadas na planta na camada C-TOPO-TMPL. As camadas são desenhadas nas seções transversais, em uma seção livre e na vista 3D ([Cortar uma seção pelo modelo](topic:model-cut)). Os modelos de terreno não alteram a superfície proposta, mas a parte inferior das suas camadas faz parte da superfície inferior até a qual o corte e o aterro são medidos (veja [Linhas de amostragem e seções transversais](topic:sections)): uma camada de solo vegetal de 0.5 ft sobre uma plataforma tira 0.5 ft da profundidade do aterro do volume da plataforma, tanto na tabela de seções quanto nos totais de movimento de terra. Escolha ali a superfície de topo para medir apenas até o topo do projeto.

## Materiais e quantitativos

O bloco de Movimento de terra do projeto lista **Materiais dos modelos**: cada componente de corredor e cada camada de modelo de terreno com o seu volume. {{ui:Enviar para o TakeoffCraft}} grava-os no arquivo de quantitativos depois do corte e aterro, um item cada, em jardas cúbicas (projetos em pés) ou metros cúbicos.

## Arquivos

Modelos, regiões, corredores extras e modelos de terreno são salvos no arquivo do projeto. Um projeto que não usa nenhum deles é salvo exatamente como antes, e versões mais antigas do CivilCraft abrem um projeto que os usa (elas ignoram os modelos e constroem a montagem própria do corredor).
