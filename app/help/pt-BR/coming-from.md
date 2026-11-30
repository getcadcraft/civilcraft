---
title: Vindo de outros softwares civis
summary: Como fluxos de trabalho de projeto civil conhecidos se correspondem ao CivilCraft, e as diferenças que pegam usuários experientes na primeira hora.
keywords: migração, migrar, familiar, diferenças, fluxo de trabalho, comandos, mapeamento, cogo, corredor, terraplenagem, rede de tubos, estilos, linha de comando
from: 2e548fd7
---

Se você já usou o Civil 3D, já conhece as ideias do CivilCraft: pontos e grupos de pontos, superfícies TIN com linhas de quebra e limites, alinhamentos por PI, perfis por PIV, montagens varridas em corredores, terraplenagem até o pé de talude, redes de tubos por gravidade, LandXML. O que é diferente é quase tudo ao redor delas: não há arquivo de desenho, nem linha de comando (a menos que você escolha o estilo de menu {{ui:Desenho clássico}}), nem estilos, nem Prospector e nem caixas de configuração. O CivilCraft é uma ferramenta pequena e focada, em um navegador, e nesta versão faz uma fração do que um pacote civil completo faz. Esta página relaciona o que você já sabe ao que existe aqui.

:::tip
Se você gosta da faixa de opções do Civil 3D, escolha o estilo de menu {{ui:Ribbon civil}} em {{ui:Configurações}} › {{ui:CivilCraft}} › {{ui:Menus, teclas e mouse}}: as guias Início, Superfícies, Modificar, Geolocalização, Exibir e Saída, o botão do meio desloca a planta, e {{key:Shift}} com o botão do meio orbita a visualização 3D. Se você digita comandos, {{ui:Desenho clássico}} adiciona uma linha de comando (ALIGNMENT, PAD, PROFILE, ZOOM …). Veja [Menus, teclas e mouse](topic:menus-keys-and-mouse).
:::

## Mapa de fluxo de trabalho

| O que você quer fazer | Caminho familiar | No CivilCraft |
|---|---|---|
| Trazer pontos de levantamento | Importar pontos com um formato de arquivo de pontos | {{ui:Abrir}}, depois confira a ordem das colunas em **Importar pontos** ([Importar pontos de levantamento](topic:import-points)) |
| Ordenar pontos | Grupos de pontos, chaves de descrição | Grupos automáticos pela primeira palavra da descrição; sem chaves de descrição |
| Editar um ponto | Editor de pontos, alças | Clique nele e digite em Propriedades, ou arraste ([Editar um ponto de levantamento](topic:edit-points)) |
| Construir o terreno natural | Criar uma superfície, adicionar grupos de pontos como dados | Automático: a superfície é reconstruída sempre que suas entradas mudam |
| Adicionar linhas de quebra | Adicionar linhas de quebra a partir de polilinhas ou linhas de feição | Defina um grupo de pontos como {{ui:Linha de quebra}}, ou clique em pontos com a ferramenta {{ui:Linha de quebra}} ({{key:B}}) |
| Recortar a superfície | Limite externo, limite oculto, comprimento máximo de triângulo | {{ui:Limite}} ({{key:O}}, somente externo) e **Aresta externa mais longa** |
| Mostrar curvas de nível | Estilo de superfície | **Exibição** no painel esquerdo: intervalo, principal a cada, rótulos, faixas, setas de talude |
| Locar um eixo | Ferramentas de criação de alinhamento, configurações de curva e espiral | {{ui:Alinhamento}} ({{key:A}}): clique nos PIs, {{key:Enter}}; raios e comprimentos de espiral na tabela de PIs |
| Criar uma vista de perfil | Assistente de vista de perfil, faixas | {{ui:Perfil}} ({{key:R}}): uma vista de perfil sob a planta, sempre ajustada |
| Projetar o greide | Ferramentas de layout de perfil | {{ui:Começar do terreno}}, {{ui:Adicionar PIVs}} ({{key:I}}), arraste PIVs, digite **Curva L** |
| Construir uma estrada | Montagem, subconjuntos, corredor, alvos, regiões | Marque **Varrer uma montagem ao longo do perfil de projeto** sob o alinhamento; uma faixa, um acostamento e um talude de cada lado, ou cada lado montado com partes (sarjeta, meio-fio, calçada …) |
| Terraplenar uma plataforma | Linhas de feição, grupos de terraplenagem, critérios de terraplenagem | {{ui:Plataforma}} ({{key:G}}): uma plataforma plana com taludes de corte e aterro até o pé de talude |
| Calcular a terraplenagem | Superfícies de volume, painel de volumes | **Terraplenagem** no painel direito, método de grade, atualizado em tempo real |
| Locar drenagem pluvial ou esgoto | Rede de tubos com lista de peças, regras | {{ui:Tubos}} ({{key:P}}): clique nas estruturas a jusante; três regras que você define; cotas de fundo automáticas |
| Trocar com outros | Importação e exportação LandXML | {{ui:Abrir}} um arquivo LandXML; {{ui:LandXML}} para exportar ([Trocar LandXML](topic:landxml)) |
| Enviar linhas ao CAD | Exportar para DWG | {{ui:DWG}} (formato 2000 a 2018) ou {{ui:DXF}} (R12) |
| Plotar | Layouts, viewports, conjuntos de folhas | {{ui:PDF}}: uma folha paisagem da planta em escala escolhida; folhas de planta e perfil e folhas de seções em PDF |
| Compartilhar trabalho entre arquivos | Atalhos de dados, referências | Não disponível: um projeto por arquivo |
| Desfazer | Desfazer | {{key:Mod+Z}} e {{key:Mod+Y}}, 200 passos; configurações de exibição não são etapas de desfazer |

## Diferenças que pegam as pessoas

**Não há linha de comando**, a menos que você escolha o estilo de menu {{ui:Desenho clássico}}. As ferramentas são botões da barra e letras isoladas: {{key:A}} alinhamento, {{key:G}} plataforma, {{key:P}} tubos, {{key:B}} linha de quebra, {{key:O}} limite, {{key:R}} perfil, {{key:I}} adicionar PIVs, {{key:V}} selecionar, {{key:F}} ajustar. Nos outros estilos de menu, digitar um nome de comando não faz nada. Veja [Teclas e mouse](topic:keyboard).

**Enter finaliza; clique duplo é arriscado.** Clique uma vez no último ponto e depois pressione {{key:Enter}}. Nesta versão, um clique duplo também finaliza, mas remove o ponto em que você clicou duas vezes. O clique com o botão direito não finaliza nem repete; ele só desloca a visualização quando você arrasta com ele.

**Tudo é dinâmico, o tempo todo.** Mude um grupo de pontos, um raio, um PIV ou a inclinação de uma plataforma, e a superfície, as curvas de nível, o corredor, as linhas de pé de talude e os volumes são atualizados de imediato. Não há nada a reconstruir e nada fica desatualizado.

**Nada é um objeto de desenho.** A planta é uma vista do projeto, não um desenho que você edita com comandos de CAD. Você não pode adicionar linhas ou textos próprios, alterar a cor de uma camada ou explodir qualquer coisa. Exporte para DXF e termine o desenho em um programa de CAD.

**Sem estilos.** Cores, espessuras de linha, tamanhos de rótulo e nomes de camadas são fixos (veja [Camadas da planta](topic:plan-layers)). {{ui:Papel}} e {{ui:Modelo}} na barra do aplicativo alternam entre uma tela clara e uma escura.

**Um de cada.** Uma superfície de terreno natural existente, um resultado terraplenado, uma rede de tubos por projeto. Vários alinhamentos e plataformas estão à vontade.

**Unidades são rótulos.** Escolher {{ui:Pés dos EUA}} ou {{ui:Metros}} não converte nada. Não há escala de desenho. Um sistema de coordenadas é opcional: defina um em {{ui:Coordenadas}} e nada se move; ele apenas diz o que os números significam (veja [Definir o sistema de coordenadas do projeto](topic:coordinate-systems)). Pés são tratados como pés de levantamento dos EUA ao gravar em LandXML.

**Grupos de linha de quebra são unidos na ordem dos números de ponto.** Um grupo definido como {{ui:Linha de quebra}} vira uma linha única passando por todos os seus pontos, na ordem dos números. Códigos compartilhados (duas linhas de fluxo com código "FL") formam uma linha em zigue-zague; desenhe essas à mão.

**Estacas parecem iguais, metros diferem.** Pés usam estacas de 100 ft (12+34.56); metros usam estacas de 1000 m (1+234.567).

**Excluir no Mac.** A tecla de Mac rotulada delete é Backspace para o navegador. Use Fn e delete, ou o botão {{ui:Excluir}}, para excluir uma seleção.

**Arquivos são downloads.** {{ui:Salvar}} baixa um arquivo `.civilcraft` a cada vez; não há "salvar por cima do arquivo aberto". Uma cópia de recuperação do trabalho não salvo é mantida neste navegador ([Recuperar trabalho não salvo](common:recover)). Abrir um arquivo de pontos substitui os pontos sem perguntar. Veja [Arquivos que você pode abrir, salvar e exportar](topic:files).

**Regras são suas.** As regras da rede de tubos e a montagem do corredor começam com valores provisórios que não são um padrão. Defina os seus antes de confiar em qualquer verificação.

**Volumes são baseados em grade.** Corte e aterro vêm de uma grade fina entre as duas superfícies, dentro das linhas de pé de talude, sem empolamento nem contração. São próximos de, mas não iguais a, um volume TIN a TIN.

## O que falta

Espirais diferentes de clotoide, montagens que mudam ao longo da estrada, plataformas inclinadas, capacidade de bocas de lobo e detenção, catálogos de peças, tubos no perfil, layouts de lotes e dimensionamento de lotes, ajuste por mínimos quadrados e bancos de dados de levantamento, abrir DWG, e mais. A lista completa, com o que fazer em vez disso hoje, está em [Ainda não implementado](topic:not-built-yet).
