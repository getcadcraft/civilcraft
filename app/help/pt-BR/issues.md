---
title: "Pendências e BCF"
summary: "Fixe um problema na planta, em uma estaca de alinhamento, em um ponto da superfície ou em um tubo, dê a ele um status e comentários, e troque as pendências como arquivos BCF 2.1 ao lado do arquivo LandXML."
keywords: "pendência, pendências, bcf, comentário, marcação, defeito, falha, terreno, fixar, status, aberta, resolvida, fechada, formato de colaboração BIM, landxml, problemas"
from: b6e3a71f
---

Uma pendência é uma nota fixada em um lugar do seu desenho do CivilCraft, com um título, um status e comentários. Use-a para dizer à equipe do local ou a outro programa o que olhar, e para ler de volta o que eles respondem.

## Adicionar uma pendência

1. Abra **Superfície, Mais, Pendências (BCF)...** (na faixa de opções: a guia {{ui:Exibir}}, grupo {{ui:Revisão}}; Desenho clássico: {{ui:Início}}, grupo {{ui:Exibir}}).
2. Digite um título e o que está errado.
3. Escolha onde fixá-la: o centro da vista da planta, o ponto da superfície no centro, uma estaca do alinhamento selecionado (digite a estaca e um deslocamento, à direita positivo), ou o tubo, a estrutura ou a linha de feição selecionados.
4. Pressione **Adicionar pendência**. O marcador aparece na planta como um pequeno losango com o seu número.

Clique no título de uma pendência para dar zoom até ela, mude o status dela na lista (Aberta, Ativa, Resolvida, Fechada) e adicione comentários. Cada mudança é um passo de desfazer, e as pendências são salvas no arquivo do projeto.

## Trocá-las como BCF

- **Exportar BCF** grava um arquivo BCF 2.1 com um tópico por pendência: título, status, comentários e uma vista com uma câmera ortogonal de planta e o marcador.
- **Importar BCF** lê um arquivo BCF (arquivos 2.0 e 3.0 são lidos na medida em que coincidem com a 2.1). Um tópico com um guid que você já tem atualiza essa pendência (status, novos comentários) em vez de acrescentar uma segunda.
- **A partir de Problemas** cria uma pendência para cada entrada aberta do painel de Problemas que informa onde está.

O BCF leva metros nas coordenadas próprias deste projeto, sem deslocamento. O outro programa precisa estar no mesmo sistema de coordenadas do seu arquivo LandXML para que os marcadores caiam no lugar certo. O elemento para o qual o marcador aponta (alinhamento, estaca, deslocamento, tubo) viaja como etiquetas que começam com "cc:", que o CivilCraft lê de volta.

## O que não é verificado

Os marcadores e as vistas foram testados apenas gravando um arquivo e lendo-o de volta no CivilCraft. Nenhum outro programa BIM os abriu ainda, e se uma escala de vista "para escala mundial" significa a altura inteira ou a metade da altura da vista varia entre programas: o CivilCraft grava a altura inteira.
