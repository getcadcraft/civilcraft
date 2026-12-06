---
title: "Vindo de outro software de projeto civil"
summary: "Como os fluxos de trabalho de projeto civil conhecidos correspondem ao CivilCraft, e as diferenças que pegam os usuários experientes na primeira hora."
keywords: "troca, migração, familiar, diferenças, fluxo de trabalho, comandos, mapeamento, cogo, corredor, terraplenagem, rede de tubulação, estilos, linha de comando"
from: 90bbcab0
---

Se você já usou o Civil 3D, já conhece as ideias do CivilCraft: pontos e grupos de pontos, superfícies TIN com linhas de quebra e limites, alinhamentos por PI, perfis por PIV, montagens varridas em corredores, terraplenagem até o pé de talude, redes de tubulação por gravidade, LandXML. O que é diferente é quase tudo ao redor delas: não há arquivo de desenho, não há linha de comando (a menos que você escolha o estilo de menu {{ui:Desenho clássico}}), não há estilos, nem Prospector, nem caixas de diálogo de configurações. O CivilCraft é uma ferramenta pequena e focada, em um navegador, e nesta versão faz uma fração do que um pacote civil completo faz. Esta página relaciona o que você já sabe ao que existe aqui.

:::tip
Se você gosta da faixa de opções do Civil 3D, escolha o estilo de menu {{ui:Ribbon civil}} em {{ui:Configurações}} › {{ui:CivilCraft}} › {{ui:Menus, teclas e mouse}}: as guias Início, Geometria, Superfícies, Implantação, Corredores, Drenagem e utilidades, Modificar, Geolocalização, Exibir e Saída (ferramentas de terreno em Superfícies, plataformas e linhas de feição em Implantação, corredores e ferramentas de estrada e ferrovia em Corredores, tubos, lagoas e trechos de utilidades em Drenagem e utilidades), o botão do meio faz pan, e {{key:Shift}} com o botão do meio orbita a vista 3D. Se você digita comandos, {{ui:Desenho clássico}} acrescenta uma linha de comando (ALIGNMENT, PAD, PROFILE, ZOOM …). Veja [Menus, teclas e mouse](topic:menus-keys-and-mouse).
:::

## Mapa de fluxo de trabalho

| O que você quer fazer | Jeito conhecido | No CivilCraft |
|---|---|---|
| Trazer pontos de levantamento | Importar pontos com um formato de arquivo de pontos | {{ui:Abrir}}, depois confira a ordem das colunas em **Importar pontos** ([Importar pontos de levantamento](topic:import-points)) |
| Ordenar pontos | Grupos de pontos, chaves de descrição | Grupos automáticos pela primeira palavra da descrição; sem chaves de descrição |
| Editar um ponto | Editor de pontos, grips | Clique nele e digite em Propriedades, ou arraste-o ([Editar um ponto de levantamento](topic:edit-points)) |
| Construir o terreno natural | Criar uma superfície, adicionar grupos de pontos como dados | Automático: a superfície é reconstruída sempre que as suas entradas mudam |
| Adicionar linhas de quebra | Adicionar linhas de quebra a partir de polilinhas ou linhas de feição | Defina um grupo de pontos como {{ui:Linha de quebra}}, ou clique em pontos com a ferramenta {{ui:Linha de quebra}} ({{key:B}}) |
| Aparar a superfície | Limite externo, limite oculto, comprimento máximo do triângulo | {{ui:Limite}} ({{key:O}}, somente externo) e **Maior aresta externa** |
| Mostrar curvas de nível | Estilo de superfície | **Exibição** no painel à esquerda: intervalo, curva mestra a cada, rótulos, faixas, setas de declividade |
| Traçar um eixo | Ferramentas de criação de alinhamento, configurações de curva e espiral | {{ui:Alinhamento}} ({{key:A}}): clique nos PIs, {{key:Enter}}; raios e comprimentos de espiral na tabela de PIs |
| Criar uma vista de perfil | Assistente de vista de perfil, faixas | {{ui:Perfil}} ({{key:R}}): uma vista de perfil sob a planta, sempre ajustada |
| Projetar o greide | Ferramentas de layout de perfil | {{ui:Começar do terreno}}, {{ui:Adicionar PIVs}} ({{key:I}}), arraste os PIVs, digite **Curva L** |
| Construir uma estrada | Montagem, subconjuntos, corredor, alvos, regiões | Marque **Varrer uma montagem ao longo do perfil de projeto** sob o alinhamento; uma faixa, um acostamento e um talude lateral de cada lado, ou cada lado construído com partes (sarjeta, meio-fio, calçada …) |
| Terraplenar uma plataforma | Linhas de feição, grupos de terraplenagem, critérios de terraplenagem | {{ui:Plataforma}} ({{key:G}}): uma plataforma plana com taludes de corte e aterro até o pé de talude |
| Calcular o movimento de terra | Superfícies de volume, painel de volumes | **Movimento de terra** no painel da direita, método de grade, atualiza ao vivo |
| Traçar drenagem pluvial ou esgoto | Rede de tubulação com lista de peças, regras | {{ui:Tubos}} ({{key:P}}): clique nas estruturas a jusante; três regras que você define; cotas de fundo automáticas |
| Trocar com outros | Importação e exportação de LandXML | {{ui:Abrir}} um arquivo LandXML; {{ui:LandXML}} para exportar ([Trocar LandXML](topic:landxml)) |
| Enviar linhas para o CAD | Exportar para DWG | {{ui:DWG}} (formato 2000 a 2018) ou {{ui:DXF}} (R12) |
| Plotar | Layouts, viewports, conjuntos de folhas | {{ui:PDF}}: uma folha paisagem da planta em uma escala escolhida; folhas de planta e perfil e folhas de seções em PDF |
| Compartilhar trabalho entre arquivos | Atalhos de dados, referências | Não disponível: um projeto por arquivo |
| Desfazer | Desfazer | {{key:Mod+Z}} e {{key:Mod+Y}}, 200 passos; configurações de exibição não são passos de desfazer |

## Diferenças que pegam as pessoas

**Não há linha de comando**, a menos que você escolha o estilo de menu {{ui:Desenho clássico}}. As ferramentas são botões da barra e letras únicas: {{key:A}} alinhamento, {{key:G}} plataforma, {{key:P}} tubos, {{key:B}} linha de quebra, {{key:O}} limite, {{key:R}} perfil, {{key:I}} adicionar PIVs, {{key:V}} selecionar, {{key:F}} ajustar. Nos outros estilos de menu, digitar o nome de um comando não faz nada. Veja [Teclas e mouse](topic:keyboard).

**Enter finaliza; duplo clique é arriscado.** Clique uma vez no último ponto e pressione {{key:Enter}}. Nesta versão, um duplo clique também finaliza, mas descarta o ponto em que você deu o duplo clique. O botão direito não finaliza nem repete; ele só faz pan quando você arrasta com ele.

**Tudo é dinâmico, o tempo todo.** Mude um grupo de pontos, um raio, um PIV ou a declividade de uma plataforma, e a superfície, as curvas de nível, o corredor, as linhas de pé de talude e os volumes são atualizados na hora. Não há nada para reconstruir e nada fica desatualizado.

**Nada é um objeto de desenho.** A planta é uma vista do projeto, não um desenho que você edita com comandos de CAD. Você não pode adicionar as suas próprias linhas ou textos, mudar a cor de uma camada nem explodir nada. Exporte para DXF e termine o desenho em um programa de CAD.

**Sem estilos.** Cores, espessuras de linha, tamanhos de rótulo e nomes de camada são fixos (veja [Camadas da planta](topic:plan-layers)). {{ui:Papel}} e {{ui:Modelo}} na barra do aplicativo alternam entre uma tela clara e uma escura.

**Um de cada.** Uma superfície de terreno natural, um resultado terraplenado e uma rede de tubulação por projeto. Muitos alinhamentos e plataformas são permitidos.

**Unidades são rótulos.** Escolher {{ui:Pés dos EUA}} ou {{ui:Metros}} não converte nada. Não há escala de desenho. Um sistema de coordenadas é opcional: defina um em {{ui:Coordenadas}} e nada se move; ele apenas diz o que os números significam (veja [Definir o sistema de coordenadas do projeto](topic:coordinate-systems)). Pés são tratados como pés de levantamento dos EUA ao serem gravados em LandXML.

**Grupos de linhas de quebra se unem na ordem dos números dos pontos.** Um grupo definido como {{ui:Linha de quebra}} vira uma única linha que passa por todos os seus pontos, na ordem dos números. Códigos compartilhados (duas linhas de fluxo com código "FL") formam uma linha em zigue-zague; desenhe essas à mão.

**As estacas parecem iguais, mas os metros são diferentes.** Pés usam estacas de 100 ft (12+34.56); metros usam estacas de 1000 m (1+234.567).

**Excluir em um Mac.** A tecla rotulada delete no Mac é o Backspace para o navegador. Use Fn e delete, ou o botão {{ui:Excluir}}, para excluir uma seleção.

**Arquivos são downloads.** {{ui:Salvar}} baixa um arquivo `.civilcraft` a cada vez; não há "salvar por cima do arquivo aberto". Uma cópia de recuperação do trabalho não salvo é mantida neste navegador ([Recuperar trabalho não salvo](common:recover)). Abrir um arquivo de pontos substitui os pontos sem perguntar. Veja [Arquivos que você pode abrir, salvar e exportar](topic:files).

**Regras são suas.** As regras da rede de tubulação e a montagem do corredor começam com valores provisórios, que não são uma norma. Defina os seus antes de confiar em qualquer verificação.

**Volumes são baseados em grade.** Corte e aterro vêm de uma grade fina entre as duas superfícies, dentro das linhas de pé de talude, sem empolamento nem contração. Estão próximos, mas não são iguais, a um volume TIN para TIN.

## O que falta

Espirais que não sejam clotoide, montagens que mudam ao longo da estrada, plataformas inclinadas, capacidade de boca de lobo e detenção, catálogos de peças, tubos em perfil, layouts de lotes e dimensionamento de lotes, ajuste pelos mínimos quadrados e bancos de dados de levantamento, abrir DWG, e mais. A lista completa, com o que fazer em vez disso hoje, está em [Ainda não implementado](topic:not-built-yet).
