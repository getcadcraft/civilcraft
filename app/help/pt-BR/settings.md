---
title: "Configurações do CivilCraft"
summary: "Escolha a ordem das colunas para as linhas de pontos copiadas e coladas e para adivinhar as colunas de um arquivo, como os pontos colados são numerados, o que os rótulos dos pontos mostram, o indicador de canto, o exagero vertical 3D, como a latitude e a longitude são exibidas e se as camadas de mapa vêm da internet."
keywords: "configurações, preferências, pnezd, penzd, ordem das colunas, linhas de pontos, renumerar, números de ponto, número inicial, rótulos dos pontos, rótulos, descrição, elevação, cubo de vista, ícone de eixo, indicador de canto, bússola, exagero vertical, 3d, latitude, longitude, gms, graus decimais, camadas de mapa, internet, privacidade, pesquisar configurações, encontrar uma configuração"
from: d8c6532a
---

Abra {{ui:Configurações}} pela engrenagem na barra do aplicativo ou por {{key:Mod+,}}. A primeira guia, {{ui:CivilCraft}}, contém as configurações que pertencem a este aplicativo; {{ui:Geral}} contém as que todos os aplicativos do CadCraft compartilham (tema, barra de ferramentas, painéis). As configurações do CivilCraft existem apenas no aplicativo: você as altera aqui, e este navegador as lembra. {{ui:Redefinir configurações do CivilCraft}} volta todas as configurações ao início.

## Linhas de pontos

**P, N, E, Z, D** (o início) ou **P, E, N, Z, D**: ponto, norte, leste, elevação, descrição, ou leste antes do norte. É usada em três lugares:

- **Copiar**: as linhas que o CivilCraft põe na área de transferência do sistema para uma planilha.
- **Colar**: linhas coladas de uma planilha ou de um arquivo de texto que não têm linha de cabeçalho.
- **Importar**: o palpite da caixa **Importar pontos** quando um arquivo não tem linha de cabeçalho (um arquivo de quatro colunas é lido como PENZ, o de três como ENZ). Veja [Formatos de arquivo de pontos](topic:point-file-formats).

Uma linha de cabeçalho que nomeia as suas colunas sempre prevalece, e também uma escolha na lista **Colunas** da caixa de importação.

## Números para pontos colados

- **Manter números livres** (o início): um ponto colado mantém o seu número quando nenhum ponto o tem; apenas os pontos em conflito recebem novos números.
- **Sempre números novos**: cada ponto colado recebe um número novo, mesmo que o seu próprio esteja livre.

**Novos números começam em**: deixe vazio para contar a partir de um a mais que o maior número em uso. Digite um número, por exemplo 5000, para dar aos novos pontos números a partir dele; números já em uso são pulados. Dois pontos nunca compartilham um número de qualquer forma. Veja [Selecionar, copiar e colar pontos de levantamento](topic:copy-paste-points#point-numbers-never-clash).

## Rótulos dos pontos

O que um rótulo de ponto mostra quando {{ui:Rótulos dos pontos}} está ligado em **Exibição**: **Número**, **Número e elevação**, ou **Número, elevação e descrição** (o início). As exportações DXF, DWG e PDF mostram os mesmos rótulos que a tela.

## Indicador de canto

O que fica no canto da planta e da vista 3D: **Cubo de vista** (o início), **Ícone de eixo** ou **Nenhum**.

- **Cubo de vista** (no canto superior direito). Na planta, mostra o topo, com o anel da bússola: N é o norte da grade (para cima na planta). Clique em qualquer outro lado, aresta ou canto do cubo, ou arraste-o, e a [vista 3D](topic:site-3d) abre olhando dali. {{ui:Início}} no cubo da planta ajusta a planta.
- Na vista 3D, o cubo gira com a vista: clique em um lado, aresta ou canto para olhar dali, arraste o cubo para orbitar, arraste o anel da bússola para girar em torno da vertical, clique em uma letra para olhar a partir daquele lado, e use {{ui:Início}} para a vista isométrica de todo o terreno. Quando você olha diretamente para um lado, pequenas setas avançam para o próximo lado, e setas curvas giram a vista um quarto de volta.
- **Ícone de eixo** (canto inferior esquerdo): um pequeno marcador X (leste) e Y (norte) na planta, X, Y e Z (para cima) no 3D.

## Exagero vertical 3D

Quanto a vista 3D estica as elevações: **1×**, **2×** (o início), **3×**, **5×** ou **10×**. A lista na barra da vista 3D é a mesma configuração, então alterar uma muda as duas. Volumes, perfis e exportações 3D permanecem em escala real.

## Latitude e longitude

Como a barra de status mostra a latitude e a longitude do ponteiro quando o projeto tem um sistema de coordenadas: **graus, minutos e segundos** (o início, por exemplo `30°18′00.00″ N`) ou **graus decimais** (`30.300000° N`). Veja [Definir o sistema de coordenadas do projeto](topic:coordinate-systems#latitude-and-longitude-in-the-status-bar).

## Camadas de mapa da internet

**Desligado** (o início) ou **Ligado**. Quando ligado, o CivilCraft pede aos servidores de mapa que você acrescentar imagens da área na tela. O seu desenho permanece neste computador; o servidor vê a área e o seu endereço de internet. Enquanto está desligado, nenhum servidor de mapa é consultado, mesmo quando um projeto que você abre o nomeia; uma imagem georreferenciada de um arquivo funciona de qualquer forma. Veja [Mostrar camadas de mapa sob a planta](topic:map-layers).

## Assistentes

**Permitir que assistentes de IA e scripts usem o CivilCraft** (desligado no início) permite que um assistente no seu computador alcance o terreno aberto por meio do CadCraft Studio: **Leitura** descreve o terreno e fornece pontos, elevações de superfície, estacas, perfis, volumes e lotes; **Editar** permite que ele selecione e acrescente pontos de levantamento; **Salvar** e **Exportar** permitem que ele salve o projeto e grave LandXML ou DWG. **Pastas que ele pode usar** (no Studio) são onde ele pode salvar e exportar. **Atividade** lista as suas chamadas. Veja [Deixe um assistente de IA trabalhar com o seu terreno](topic:assistants).

## Pesquisar as configurações

Digite na caixa **Pesquisar configurações** no topo de {{ui:Configurações}} (ou pressione {{key:Ctrl+F}} com Configurações aberto) para encontrar uma configuração sem saber em qual guia ou seção ela está. A busca olha o nome da configuração, o seu texto de ajuda e o nome da seção em que ela está, nas duas guias. Cada palavra que você digita restringe a lista; uma seção cujo próprio nome corresponde mostra tudo o que há nela. Enquanto você pesquisa, a lista de seções sai do caminho e cada correspondência é mostrada uma depois da outra, com as partes dobradas que contêm uma correspondência abertas. Se nada corresponder, Configurações diz "Nenhuma configuração corresponde". Pressione {{key:Esc}} para limpar a caixa (pressione de novo para fechar Configurações), ou escolha uma guia para voltar à visão normal.
