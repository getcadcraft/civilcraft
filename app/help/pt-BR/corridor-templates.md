---
title: Modelos de corredor e modelos de terreno
summary: Crie pequenos modelos reutilizáveis (meio-fio e sarjeta, calçada, muro, valeta), construa um corredor a partir deles por estaca com esquerda e direita separadas, divida um alinhamento em vários corredores e distribua materiais em camadas sobre um terreno.
keywords: modelo, modelos, biblioteca de modelos, criação de modelo, seção típica, montagem, subconjunto, componentes, códigos de ponto, condição final, pé de talude, valeta, muro de arrimo, meio-fio, sarjeta, calçada, regiões, intervalo de estacas, vários corredores, esquerda e direita, modelo de terreno, capa vegetal, pavimento, base, distribuir, materiais, quantidades
from: 9c35dc49
---

Um **modelo** é uma pequena seção transversal que você desenha uma vez e reutiliza: pontos com afastamentos, inclinações e códigos de ponto, e componentes com materiais. Um corredor pode ser construído a partir de modelos por estaca, cada lado com seus próprios modelos de pavimento e sua própria condição final, e os mesmos modelos podem ser distribuídos sobre um terreno.

:::warning
Os modelos de exemplo são provisórios para começar. Seus números não vêm de nenhuma norma ou órgão. Um engenheiro deve verificar cada modelo, e cada valor que você informar, antes de usá-lo em um projeto.
:::

## Abrir os modelos

Abra {{ui:Superfície}} › {{ui:Mais}} › {{ui:Modelos de corredor…}} (ou digite {{cmd:TEMPLATES}}). A janela tem três listas:

- **Neste projeto**: os modelos que os corredores e os modelos de terreno deste projeto usam. Eles são salvos no arquivo do projeto.
- **Minha biblioteca**: modelos mantidos neste navegador e oferecidos em todos os projetos. Use {{ui:Salvar na Minha biblioteca}} em um modelo do projeto para mantê-lo.
- **Exemplos**: duas faixas com camadas, meio-fio e sarjeta, calçada, pé de talude, valeta, muro de arrimo, capa vegetal abaixo do terreno e pavimento sobre o terreno. Cada um está marcado como "Para verificação por um engenheiro".

{{ui:Usar neste projeto}} copia um modelo da biblioteca ou dos exemplos para o projeto. {{ui:Exportar os modelos deste projeto}} os salva como um arquivo `.cctemplates.json`, e {{ui:Importar um arquivo}} lê um deles para o projeto e para a Minha biblioteca. Use o arquivo para compartilhar modelos ou levá-los para outro computador.

## Fazer um modelo

{{ui:Novo modelo}} (ou {{ui:Editar}} em um modelo do projeto) abre o editor de modelos. Desenhe o lado direito, para fora a partir do ponto 0,0 do modelo; o lado esquerdo usa o mesmo modelo para fora, para a esquerda.

1. Dê um nome e um tipo: **Pavimento** (o próximo modelo se prende na sua extremidade), **Condição final** (ele encontra o terreno) ou **Modelo de terreno**.
2. Adicione **valores**: números nomeados, como uma largura `w` ou uma inclinação `s`. Uma caixa de número em qualquer lugar do modelo aceita um número ou o nome de um valor; `-t` é o valor `t` com sinal negativo. Um corredor pode dar a cada uso do modelo seus próprios valores, de modo que um mesmo modelo de meio-fio atenda a qualquer altura de meio-fio.
3. Adicione **pontos** em ordem. Cada um é posicionado a partir de um ponto anterior (ou do ponto 0,0) pela sua restrição:

| Restrição | Posiciona o ponto |
|---|---|
| Afastamento com inclinação | Um afastamento para fora e uma inclinação (subida por percurso; −0.02 desce 2%) |
| Afastamento e subida | Um afastamento e uma subida |
| Reto para cima ou para baixo | Somente uma subida |
| Talude lateral até o terreno | Para fora a partir do seu ponto, até o terreno, na razão de corte onde o terreno está acima e na razão de aterro onde está abaixo |
| Até o terreno | Um afastamento, depois reto para cima ou para baixo até o terreno |
| Muro de arrimo | Um muro da espessura que você informar: em corte, seu topo encontra o terreno na face da estrada; em aterro, a estrada passa por cima dele e sua face externa desce até o terreno |

Marque **Topo** para os pontos por onde passa a superfície acabada. O último ponto de topo é onde começa o próximo modelo daquele lado. Um **Alvo** permite que um corredor mova o ponto: seu afastamento ou sua cota vem de uma linha.

4. Adicione **componentes**: formas fechadas por códigos de ponto (`0` é o ponto 0,0), cada uma com nome, material e tipo. Suas áreas dão os volumes.

O desenho acompanha cada alteração em escala verdadeira, e a lista abaixo dele diz o que está errado (um ponto que encontra o terreno antes do fim, um valor que o modelo não tem, um componente sem área). {{ui:Adicionar a este projeto}} ou {{ui:Salvar}} o mantém, como uma etapa de desfazer.

## Construir um corredor a partir de modelos

Selecione um alinhamento com corredor e, nas suas Propriedades, ative {{ui:Construir a partir de modelos por estaca}}. O corredor começa com os exemplos de duas faixas e de pé de talude dos dois lados.

- **Regiões.** Cada região começa em uma estaca e vai até a da região seguinte. {{ui:Adicionar uma região}} adiciona uma; altere sua estaca inicial na sua caixa.
- **Esquerda e direita separadas.** Cada lado de cada região tem sua própria lista de **Pavimento**, do eixo para fora, e sua própria **Condição final**: pé de talude, uma valeta, um muro ou qualquer modelo que encontre o terreno. Sem condição final, o lado encontra o pé de talude nos taludes de corte e aterro do corredor. {{ui:Copiar da esquerda para a direita}} copia um lado.
- **Valores e alvos.** Sob cada modelo de um lado, uma caixa por valor (vazio = o valor do próprio modelo) e, para um ponto que recebe um alvo, a linha de feição ou a linha de outro corredor que o move.
- **De** e **Até** limitam o corredor a parte do alinhamento.

As seções, as linhas em planta de cada código de ponto, a superfície projetada, a locação e a terraplenagem seguem tudo isso. As Propriedades listam o volume de cada componente por lado e região (áreas de extremidade médias ao longo do eixo). A superelevação e os alvos de borda do corredor não são usados enquanto o corredor é construído a partir de modelos.

## Vários corredores em um alinhamento

Em **Corredores neste alinhamento**, {{ui:Adicionar um corredor}} adiciona um corredor sobre o restante do alinhamento: o primeiro corredor recebe uma estaca final no meio (ou mantém a sua), e o novo começa ali com a última região de modelos do primeiro. Cada corredor tem seu próprio nome, intervalo de estacas, modelos e terraplenagem. Desligue um com a sua caixa {{ui:Ligado}}. Onde dois intervalos se sobrepõem, o corredor posterior terraplena sobre o anterior.

## Modelos de terreno

Um modelo de terreno distribui as camadas de um modelo sobre um terreno a partir do seu ponto 0,0: uma camada abaixo do ponto 0,0 vai para dentro do terreno (capa vegetal a remover), uma camada acima dele fica sobre o terreno (base e pavimento em um estacionamento). As larguras e as inclinações não importam; só a profundidade de cada componente acima ou abaixo do ponto 0,0.

Abra {{ui:Superfície}} › {{ui:Mais}} › {{ui:Modelos de terreno…}} (ou digite {{cmd:TERRAINTEMPLATES}}); o bloco também está nas Propriedades do projeto. {{ui:Adicionar um modelo de terreno}} adiciona um com o exemplo de capa vegetal. Para cada um, escolha:

- o **modelo** (seus valores podem ser alterados só para este),
- o **terreno**: o terreno natural ou a superfície projetada,
- a **forma** que o recorta: o terreno inteiro, uma parcela, uma plataforma ou uma linha de feição fechada. Vários modelos de terreno podem usar formas diferentes sobre o mesmo terreno.

Cada camada lista sua espessura, área em planta e volume. O volume é a área em planta vezes a espessura, medida na vertical para baixo; a área é medida em uma grade, e a área distribuída (inclinada) também é dada. As formas são desenhadas na planta na camada C-TOPO-TMPL. As camadas são desenhadas nas seções transversais, em uma seção livre e na visualização 3D ([Cortar uma seção pelo modelo](topic:model-cut)). Os modelos de terreno não alteram a superfície projetada, mas a base de suas camadas faz parte da superfície inferior até a qual corte e aterro são medidos (veja [Amostras e seções transversais](topic:sections)): uma camada de capa vegetal de 0,5 ft sobre uma plataforma tira 0,5 ft da profundidade de aterro do volume da plataforma, tanto na tabela de seções quanto nos totais de terraplenagem. Escolha ali a superfície superior para medir somente até o topo do projeto.

## Materiais e quantidades

O bloco Terraplenagem do projeto lista **Materiais dos modelos**: cada componente de corredor e cada camada de modelo de terreno com seu volume. {{ui:Enviar para o TakeoffCraft}} os grava no arquivo de quantidades depois do corte e aterro, um item cada, em jardas cúbicas (projetos em pés) ou metros cúbicos.

## Arquivos

Modelos, regiões, os corredores extras e os modelos de terreno são salvos no arquivo do projeto. Um projeto que não usa nenhum deles é salvo exatamente como antes, e versões mais antigas do CivilCraft abrem um projeto que os usa (elas ignoram os modelos e constroem a própria montagem do corredor).
