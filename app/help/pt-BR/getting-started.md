---
title: Primeiros passos com o CivilCraft
summary: O que o CivilCraft faz, como abri-lo, e os primeiros dez minutos com o site de exemplo, dos pontos às curvas de nível, uma estrada e um projeto salvo.
keywords: começar, primeira execução, site de exemplo, introdução, início rápido, tutorial, começar, novo projeto
from: 644186c2
---

O CivilCraft é o aplicativo de projeto civil e de terreno da família CadCraft. Ele pega pontos de levantamento e os transforma em uma superfície (um TIN) com curvas de nível; depois permite locar alinhamentos com perfis de projeto, varrer um corredor simples de estrada, terraplenar plataformas de edificação até o pé de talude, verificar uma rede de tubos por gravidade contra suas regras e ver volumes de corte e aterro. Ele lê e grava LandXML, exporta a planta em DXF e a plota em PDF.

Se você já usou o Civil 3D, as ideias serão familiares: pontos, grupos de pontos, linhas de quebra, alinhamentos por PI, perfis por PIV, corredores, terraplenagem, redes de tubos. A forma de trabalhar é diferente, e bem menor: não há linha de comando, nem estilos e nem arquivo de desenho. Leia [Vindo de outros softwares civis](topic:coming-from) uma vez antes do seu primeiro trabalho real.

## O que você precisa

- Um navegador de desktop recente: Chrome, Edge, Firefox ou Safari. Veja [Navegadores](common:browsers).
- Um mouse ou trackpad e um teclado, ou uma tela de toque: o desenho tem os botões na tela {{ui:Concluir}}, {{ui:Desfazer ponto}} e {{ui:Cancelar}} (veja [Mouse, trackpad e toque](topic:keyboard#mouse-trackpad-and-touch)).
- A planta é desenhada em 2D com a tela (canvas) do navegador. A [visualização 3D](topic:site-3d) usa os gráficos WebGL do navegador; se ela não puder iniciar, a barra de status diz o motivo e a planta continua funcionando.
- Sem conta e sem envio. Os arquivos abrem no seu computador e são salvos como downloads. Veja [Seus arquivos](common:your-files).

:::note
O CivilCraft roda hoje como uma versão inicial para navegador, ainda em construção. Versões para desktop não estão disponíveis ainda, e o salvamento na nuvem também não. Tudo o que você fizer fica no seu computador até salvar ou exportar.
:::

## Abrir o CivilCraft

1. Abra o CivilCraft no seu navegador.
2. Espere a tela preencher: uma barra de ferramentas no topo, um painel à esquerda, a planta no meio e um painel de **Propriedades** à direita.
3. Em uma planta vazia você vê uma caixa intitulada **Comece com pontos de levantamento**. Ela lista os primeiros passos e tem um link, {{ui:Abrir o site de exemplo}}.

Para usar o CivilCraft sem conexão depois, clique em {{ui:Salvar para uso off-line}} na barra do aplicativo e aguarde {{ui:Pronto para uso off-line}}. Isso inclui esta ajuda, o site de exemplo e as bibliotecas 3D e GIS. Veja [Offline](common:offline). Pressione {{key:F1}} ou clique em {{ui:Ajuda}} a qualquer momento para abrir esta ajuda ao lado do aplicativo.

## Seus primeiros dez minutos: o site de exemplo

O site de exemplo é um pequeno levantamento em pés dos EUA: 276 pontos em coordenadas de plano estadual, uma crista, um talvegue com uma linha de fluxo e duas cristas de margem. Ele vem com o aplicativo, então você pode acompanhar sem um arquivo próprio.

1. Clique em {{ui:Abrir o site de exemplo}} na caixa da planta.
   A caixa de diálogo **Importar pontos** abre. Ela diz "276 pontos lidos como PNEZD (a partir da linha de cabeçalho), separados por vírgulas." e mostra as primeiras linhas.
2. Clique em {{ui:Importar}}.
   A planta se enche de pontos, curvas de nível e da borda da superfície. A barra de status na parte inferior diz que os pontos foram importados e quantos triângulos a superfície tem (546).
3. Olhe o painel esquerdo sob **Pontos**. Os pontos são agrupados pela primeira palavra da descrição: CP, FL, GRD, RIDGE, TBN, TBS e TREE.
4. Na coluna **Superfície** dessa tabela, defina **FL**, **RIDGE**, **TBN** e **TBS** como {{ui:Linha de quebra}}.
   A superfície é reconstruída de imediato. Os fatos da **Superfície** agora dizem "Linhas de quebra: 4", e as curvas de nível se dobram bruscamente ao longo da linha de fluxo e da crista, em vez de cruzá-las.
5. Mova o ponteiro sobre a planta. A barra de status mostra a leste e a norte sob o ponteiro e a cota do terreno ali.
6. Em **Exibição**, defina {{ui:Curvas de nível a cada}} como 0.5 ft e ative {{ui:Faixas de elevação}}. Uma faixa de cores aparece com uma legenda sob as caixas de seleção. Desative as faixas de novo quando terminar.

Agora você tem uma superfície de terreno natural. Em seguida, uma estrada.

## Locar uma estrada curta

1. Pressione {{key:A}} (ou clique em {{ui:Alinhamento}} no grupo **Projeto**).
2. Clique em três pontos pelo site, um após o outro. Uma linha vermelha acompanha o ponteiro e mostra o comprimento e o rumo da próxima tangente.
3. Pressione {{key:Enter}} para finalizar.
   O alinhamento aparece com estaqueamento. O painel direito mostra **Alinhamento**: seu comprimento, a tabela de PIs e a curva no PI do meio (raio de 100 ft, ou menor se 100 ft não couber).
4. No painel direito, em **Perfil de projeto**, clique em {{ui:Começar do terreno}}.
   A vista de perfil abre sob a planta com o terreno natural e um greide de projeto reto de ponta a ponta.
5. Pressione {{key:I}} para ligar {{ui:Adicionar PIVs}}, depois clique uma vez na vista de perfil perto do meio. Um PIV aparece.
6. Na tabela de PIVs à direita, digite um comprimento de curva (por exemplo 100) na caixa **Curva L** do PIV do meio e pressione {{key:Enter}}. O perfil agora tem uma curva vertical, com seu valor K rotulado.
7. Em **Corredor**, marque **Varrer uma montagem ao longo do perfil de projeto**.
   A estrada é terraplenada no terreno: faixas, acostamentos e taludes até o pé de talude. O bloco **Terraplenagem** mostra corte e aterro.

Não se preocupe com valores exatos. Todo número pode ser alterado no painel direito, e {{key:Mod+Z}} desfaz a última alteração.

## Salvar seu trabalho

1. Digite um nome em **Nome**, no topo do painel esquerdo.
2. Pressione {{key:Mod+S}} (ou clique em {{ui:Salvar}}).
   O navegador baixa um arquivo com o nome do site, terminando em `.civilcraft`. Ele guarda os pontos, as configurações da superfície, alinhamentos, perfis, corredores, plataformas e tubos.
3. Para continuar depois, clique em {{ui:Abrir}} (ou pressione {{key:Mod+O}}) e escolha esse arquivo, ou solte-o na planta.

:::warning
Não há salvamento automático. Se você fechar a aba com alterações não salvas, o navegador pergunta se você quer sair; se sair, as alterações são perdidas. Salve com frequência.
:::

## Para onde ir em seguida

- [Importe pontos de levantamento](topic:import-points) com seus próprios arquivos.
- [Construa e refine a superfície](topic:build-surface) com linhas de quebra e um limite.
- [A tela, parte por parte](topic:workspace).
- [Teclas e mouse](topic:keyboard).
