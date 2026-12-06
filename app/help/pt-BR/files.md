---
title: "Arquivos que você pode abrir, salvar e exportar"
summary: "Arquivos de pontos, LandXML e projetos do CivilCraft na entrada; projetos, LandXML, DXF e PDF na saída; o que cada um guarda, para onde vão os arquivos e o que muda offline."
keywords: "abrir, salvar, exportar, importar, formatos de arquivo, csv, txt, landxml, xml, dxf, pdf, json, download, arquivo de projeto"
from: 47e5e581
---

O CivilCraft abre arquivos do seu computador e salva baixando arquivos de volta para ele. Nada é enviado e nada é guardado em um servidor. Veja também [Os seus arquivos](common:your-files).

## O que ele abre

Clique em {{ui:Abrir}} (ou pressione {{key:Mod+O}}) e escolha um arquivo, ou arraste o arquivo de {{pick:mac=Finder|windows=Explorador de Arquivos|linux=seu gerenciador de arquivos}} para a planta. Um arquivo de cada vez; arquivos maiores que 200 MB são recusados. Um arquivo LandXML ou de projeto maior que 32 MB é lido em partes de cerca de 4 MB, nunca como um bloco de texto; enquanto um LandXML é aberto, espere que ele use cerca de 13 vezes o tamanho do arquivo em memória (um arquivo de 69 MB usou cerca de 0.9 GB no nosso teste).

| Tipo | Nomes de arquivo | O que acontece |
|---|---|---|
| Arquivo de pontos | `.csv`, `.txt`, `.pnt`, `.xyz` (qualquer arquivo de texto) | A caixa **Importar pontos** é aberta. Os pontos substituem os pontos do projeto; alinhamentos, plataformas e tubos permanecem. |
| LandXML | `.xml`, `.landxml` | Um **novo projeto** é criado a partir do arquivo (você é perguntado antes se o atual tem alterações não salvas). |
| Projeto do CivilCraft | `.civilcraft` (um `.civilcraft.json` mais antigo, ou qualquer projeto `.json`, também abre) | O projeto abre como foi salvo (você é perguntado antes se o atual tem alterações não salvas). |

O CivilCraft decide pela terminação do arquivo, depois pelos seus primeiros caracteres: texto que começa com `{` é lido como projeto, texto que começa com `<` como LandXML, qualquer outra coisa como arquivo de pontos. Um arquivo que a caixa de abrir deixa acinzentado ainda pode ser solto na planta.

:::note
Importar um arquivo de pontos para um projeto que já tem pontos os substitui sem perguntar, e limpa o histórico de desfazer (abrir qualquer arquivo é um começo novo para o desfazer). Se a superfície veio de LandXML, importar pontos a troca de volta para uma superfície construída a partir dos pontos. Salve antes se você pode querer os pontos antigos de volta.
:::

Detalhes: [Formatos de arquivo de pontos](topic:point-file-formats), [LandXML: o que é lido e gravado](topic:landxml-reference).

## O que ele salva

{{ui:Fechar}} no grupo {{ui:Arquivo}} fecha o projeto aberto e deixa um projeto vazio, perguntando antes quando há alterações não salvas.

{{ui:Salvar}} ({{key:Mod+S}}) grava dois arquivos lado a lado, nomeados pelo **Nome** no painel à esquerda: `<name>.civilcraft`, o projeto que você continua editando, e `<name>.ifc`, o mesmo projeto como IFC 4.3 para todos os outros (veja [Importação e exportação IFC](topic:ifc)). Cada arquivo registra o outro, e o IFC também leva uma cópia compactada do projeto, para que um IFC enviado sozinho ainda reabra totalmente editável.

- **No Studio**, os dois arquivos são gravados um ao lado do outro, no lugar.
- **No Chrome e no Edge**, o primeiro Salvar pede uma pasta e grava os dois nela; os salvamentos seguintes vão para a mesma pasta. Cancele a pergunta da pasta para baixar os dois.
- **Em outros navegadores**, os dois arquivos são baixados, primeiro o de projeto.

Abrir qualquer um dos dois arquivos procura o outro. Abra os dois juntos (ou solte os dois), ou abra um só: no Studio, o outro é encontrado na mesma pasta; em um navegador, o CivilCraft pede para você acrescentá-lo, ou para continuar com o que tem. Se o IFC foi alterado por outro programa depois que o CivilCraft o salvou, ou se um dos arquivos é mais antigo que o outro, o projeto abre a partir do projeto mais novo, e o painel de Problemas diz o que aconteceu, com **Salvar agora** (grava os dois arquivos de novo) e **Mostrar a geometria do IFC como referência**. Um IFC sozinho que outro programa alterou abre a partir da sua cópia do projeto com o que ainda confere: os alinhamentos que ele alterou pegam a sua geometria, os objetos que ele removeu são deixados de fora, e o restante das suas mudanças é listado, não aceito. Um arquivo de projeto anterior à 0.7.1 abre como antes.

O arquivo de projeto guarda:

- cada ponto (número, coordenadas, elevação, descrição) e o nome do arquivo de pontos de onde eles vieram
- as configurações da superfície: escolhas de grupos, linhas de quebra desenhadas, o limite, a maior aresta externa e um TIN lido de LandXML
- as configurações de exibição
- alinhamentos com os seus PIs, raios e estaca inicial, os seus perfis de projeto (PIVs e comprimentos de curva) e as configurações de corredor
- plataformas e a rede de tubulação com as suas regras

Ele não guarda o histórico de desfazer. Superfícies, curvas de nível, linhas de pé de talude e volumes não são armazenados; são reconstruídos a partir das entradas salvas quando o projeto abre. Um arquivo de projeto de um CivilCraft mais novo é recusado, com uma mensagem que nomeia a sua versão.

## O que ele exporta

| Botão | Arquivo | Conteúdo |
|---|---|---|
| {{ui:LandXML}} | `<name>.xml` | LandXML 1.2: pontos, o terreno natural (e a superfície terraplenada, quando houver) como superfícies TIN, alinhamentos, terrenos e perfis de projeto, a rede de tubulação |
| {{ui:DXF}} | `<name>.dxf` | DXF R12 do desenho linear da planta como está exibido, em camadas nomeadas |
| {{ui:DWG}} | `<name>.dwg` | O mesmo desenho linear como um desenho DWG, no formato que você escolher (2000 a 2018) |
| {{ui:PDF}} | `<name>.pdf` | Um plot vetorial da planta em uma folha, em uma escala que você escolher |
| {{ui:GLB}} ou {{ui:OBJ}} (na barra da vista 3D) | `<name>-3d.glb`, `<name>-3d.obj` | O que a vista 3D mostra como um modelo 3D: metros, Y para cima, escala real, em torno de uma origem local registrada |

O que cada um deixa de fora: [Trocar LandXML](topic:landxml), [Exportar a planta para DXF](topic:dxf-export) (DWG também), [Plotar a planta em PDF](topic:plot-pdf), [Exportar o terreno em 3D](topic:export-3d).

## Para onde vão os arquivos

Arquivos salvos e exportados vão para onde o seu navegador põe os downloads, geralmente a pasta Downloads. Para escolher uma pasta a cada vez:

:::chromium
Abra as **Configurações** do navegador, depois **Downloads**, e ligue **Perguntar onde salvar cada arquivo antes de baixar**.
:::

:::firefox
Abra **Configurações**, depois **Geral**, e em **Arquivos e aplicativos** escolha **Sempre perguntar onde salvar arquivos**.
:::

:::safari
Abra **Safari > Ajustes > Geral** e defina **Local de download de arquivos** como **Perguntar para cada download**.
:::

Se você salvar duas vezes com o mesmo nome, o navegador pode acrescentar um número ao segundo arquivo, por exemplo `Site (1).civilcraft`. Abra o mais novo da próxima vez.

## Online e offline

O CivilCraft funciona apenas no seu computador de qualquer jeito: abrir lê o arquivo no navegador, salvar o baixa. Para abrir o CivilCraft sem nenhuma conexão, salve-o para uso offline antes:

1. Com conexão, clique em {{ui:Salvar para uso off-line}} na barra do aplicativo, no topo.
2. O botão conta em ordem ("Salvando 12 de 30") e depois mostra {{ui:Pronto para uso off-line}}. O CivilCraft é pequeno (cerca de 0.6 MB), então isso leva um momento. A cópia salva inclui esta ajuda e o terreno de exemplo.
3. Sem conexão, abra o mesmo endereço (ou um favorito dele). Tudo funciona, inclusive {{ui:Abrir o site de exemplo}}.

Os outros estados do botão:

- {{ui:Não foi possível salvar}}: alguns arquivos não foram baixados. Verifique a conexão e clique nele para tentar de novo.
- {{ui:Uso off-line indisponível}}: esta janela do navegador não consegue manter uma cópia offline (janelas privadas e alguns computadores gerenciados bloqueiam isso). Use uma janela normal.

Clique em {{ui:Pronto para uso off-line}} para ver quando a cópia foi salva, com duas escolhas: {{ui:Salvar de novo (obter a versão mais nova)}} e {{ui:Remover a cópia off-line}}. Salve de novo antes de uma visita ao terreno para que a cópia corresponda à versão mais nova. Mais em [Offline](common:offline).

:::offline
Você está offline agora. Se o CivilCraft foi salvo para uso offline, tudo funciona, inclusive o terreno de exemplo. Se não foi, continue trabalhando nesta aba, mas não a recarregue até estar online de novo; sem uma cópia salva, {{ui:Abrir o site de exemplo}} falha com "Não foi possível carregar o exemplo".
:::

:::tip
Para uso em campo, salve o CivilCraft para uso offline e leve os seus arquivos de pontos no próprio notebook. Projetos e exportações são salvos como downloads sem conexão, então você pode importar as leituras do dia, verificar a superfície e salvar o projeto no local.
:::

A nuvem para salvar ainda não está disponível, e as versões para desktop ainda não saíram. Por enquanto, os arquivos que você salva são a única cópia: guarde-os em um lugar com backup.

## Complementos que um arquivo usa

Quando você salva um projeto que tem dados de um complemento (as marcações de Regulamentos de construção, ou uma fonte de Endereço para terreno), o arquivo registra quais complementos e quais versões. Abra-o em um computador que não tem um deles, e uma barra acima da planta diz isso e oferece adicioná-lo a partir da lista da sua conta. O registro é apenas uma nota: o arquivo abre de qualquer forma.

## Desfazer no Studio

Dentro do CadCraft Studio, cada passo que você termina no CivilCraft é informado ao Studio, então o desfazer do projeto no Studio pode desfazer o último passo entre aplicativos. O Studio só desfaz um passo quando a pilha de desfazer do próprio CivilCraft está exatamente como esse passo a deixou; depois que você abre outro arquivo, ele pula esta janela.

## Fechar com alterações não salvas

Quando o projeto tem alterações não salvas e você fecha a aba, recarrega a página ou sai dela, o navegador pergunta se você quer sair. O texto e a aparência dessa pergunta são do navegador e não podem ser alterados pelo CivilCraft. {{ui:Novo}}, e abrir um projeto ou um arquivo LandXML, perguntam na própria caixa **Alterações não salvas** do CivilCraft, com {{ui:Cancelar}}, {{ui:Não salvar}} e {{ui:Salvar uma cópia}}.
