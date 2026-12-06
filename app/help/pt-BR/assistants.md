---
title: "Deixe um assistente de IA trabalhar com o seu terreno"
summary: "Ative os assistentes em Configurações para que um assistente no seu computador leia o terreno aberto (pontos, superfícies, volumes, perfis, lotes), adicione pontos de levantamento e salve ou exporte LandXML ou DWG, por meio do CadCraft Studio. Desligado até você ativá-lo."
keywords: "ia, assistente, mcp, script, automação, studio, pontos, elevação, estaca, deslocamento, alinhamento, volume, corte, aterro, perfil, lote, landxml, dwg, usd, pastas, permissões, desconectar, atividade"
from: 264da0b8
---

## O que você vai aprender

Como deixar um assistente de IA (qualquer assistente que fale MCP) trabalhar com o terreno que você tem aberto, o que ele pode e o que não pode fazer, e como pará-lo.

## O que um assistente pode fazer no CivilCraft

| Ele pede | O que recebe | Precisa de |
|---|---|---|
| O terreno | Nome, unidades, sistema de coordenadas, grupos de pontos, alinhamentos, superfícies, plataformas, lotes e tubos | Leitura |
| Pontos de levantamento | Número, leste, norte, elevação e descrição, por grupo, por descrição ou dentro de uma caixa | Leitura |
| Elevações da superfície | O terreno natural (ou a superfície terraplenada) em quaisquer pontos que ele indicar | Leitura |
| Estacas e deslocamentos | A estaca e o deslocamento dos pontos ao longo de um alinhamento, ou as coordenadas e a elevação do terreno nas estacas | Leitura |
| Um perfil | Elevações do terreno, do perfil de projeto e da superfície terraplenada ao longo de um alinhamento, a cada tantos pés ou metros | Leitura |
| Corte e aterro | Volumes entre o terreno natural e a superfície terraplenada (cada plataforma e corredor também), ou entre o terreno e um nível | Leitura |
| Lotes | Vértices, área (em acres ou hectares), perímetro e a descrição legal | Leitura |
| Uma seleção | Os pontos que ele indicar são selecionados na planta, como se você os tivesse escolhido | Editar |
| Novos pontos de levantamento | Pontos adicionados com os números que ele indicar, ou os próximos livres. Cada chamada é um passo que você pode desfazer | Editar |
| Salvar | O {{ui:Salvar}} próprio do CivilCraft | Salvar |
| LandXML ou DWG | Os mesmos arquivos dos botões {{ui:LandXML}} e {{ui:DWG}} | Exportar |
| O terreno em 3D | OpenUSD (.usdz, .usda ou .usdc) do terreno natural, da superfície terraplenada, das plataformas e dos tubos, como a vista 3D exporta | Exportar |
| Plantas e a tabela de plantio | Plantas encontradas na lista de plantas por qualquer nome, e as contagens da tabela de plantio | Leitura |
| Plantio e terraplenagem | Plantas, um canteiro ou uma cerca viva colocados, ou uma plataforma, berma, valeta ou área de terraplenagem adicionados, cada um um passo que você pode desfazer, com o seu corte e aterro | Editar |
| Verificação de irrigação | A vazão de cada zona, a pressão necessária na sua válvula e na alimentação, a altura manométrica do pior caso, os tempos de funcionamento, os problemas e a lista de materiais, como auxílio de cálculo que um projetista de irrigação confere | Leitura |

Ele trabalha com o terreno que estiver aberto. No Studio ele também pode salvar e exportar em pastas que você escolher (abaixo); sem uma pasta, os arquivos dele são baixados como os dos botões.

## Ligar

Os assistentes alcançam o CivilCraft pelo CadCraft Studio no seu computador; o navegador comum não tem como entrar.

1. Abra {{ui:Configurações}} e escolha a guia **CivilCraft**.
2. Em **Assistentes**, marque **Permitir que assistentes de IA e scripts usem o CivilCraft**.
3. **Leitura** já vem marcada para você. Marque **Editar**, **Salvar** ou **Exportar** apenas quando o assistente precisar deles.
4. Para deixá-lo salvar e exportar em uma pasta, escolha {{ui:Adicionar uma pasta…}} em **Pastas que ele pode usar** e escolha a pasta na caixa de diálogo do Studio. {{ui:Remover}} a tira de volta na hora; qualquer outro caminho é recusado.
5. Conecte o assistente no Studio (o Studio mostra o endereço e as configurações para colar nele).

## Enquanto um assistente está conectado

Uma nota no topo do painel da direita diz qual assistente está conectado e o que ele pode fazer. Clique em {{ui:Desconectar}} para encerrar a sessão dele na hora; ele precisa se conectar de novo para continuar.

**Atividade**, em **Assistentes** nas Configurações, lista cada chamada que o assistente fez, da mais recente para a mais antiga, com a indicação de se deu certo.

:::tip
Peça com palavras simples, por exemplo: "qual é a elevação do terreno a cada 50 pés ao longo da Main Street?", "quanto de corte e aterro as plataformas precisam?" ou "adicione um ponto de controle nestas coordenadas". O assistente lê o terreno e responde, ou faz a mudança como um passo que você pode desfazer.
:::

## Sem abrir o CivilCraft

O servidor de arquivos do CadCraft para assistentes (`npx @getcadcraft/mcp`) e a linha de comando `cadcraft` abrem projetos salvos do CivilCraft (`.civilcraft`, ou um `.civilcraft.json` mais antigo) e arquivos de pontos com o próprio código do CivilCraft, sem janela: as mesmas ferramentas de leitura, a adição de pontos, o salvamento do projeto, LandXML e o terreno em 3D como OpenUSD. `cadcraft convert site.civilcraft.json site.xml` grava LandXML pela linha de comando. Abrir LandXML, a exportação DWG e as ferramentas da área de trabalho de paisagismo ainda precisam da janela do CivilCraft.

## Desligar

Desmarque **Permitir que assistentes de IA e scripts usem o CivilCraft**. Todos os assistentes são desconectados imediatamente, e a configuração é mantida para a próxima vez.

## Começar pelo que ele pode fazer, e tarefas longas

Antes de começar, um assistente conectado pelo Studio pode pedir uma visão geral: quais aplicativos estão abertos e aceitam assistentes, o que você permitiu em cada um, o que as ferramentas de cada aplicativo podem ler, alterar, salvar ou exportar (uma linha para cada), quais delas apenas verificam, as unidades com que o aplicativo trabalha, os fluxos de trabalho prontos que acompanham e quais ferramentas funcionam juntas (por exemplo: experimente uma mudança com uma prévia primeiro, depois execute uma verificação). A lista é feita a partir do que os aplicativos e os seus complementos permitidos oferecem no momento, então nunca fica desatualizada.

O assistente também fica sabendo quando essa lista muda. Quando você abre um aplicativo, liga ou desliga assistentes, altera o que é permitido, ou permite ou retira as ferramentas de um complemento, um assistente conectado com o comando de conexão do Studio é avisado em poucos segundos e pede a nova lista por conta própria. Um que se conecta por endereço e token vê a mudança na próxima vez que a pedir.

Tarefas longas informam o quanto já avançaram e podem ser interrompidas. Quando um assistente desiste de esperar uma chamada longa, o Studio também para de esperar e manda o aplicativo parar. Uma mudança que já está sendo feita é concluída, nunca deixada pela metade, e continua sendo um único passo que você pode desfazer. As notas de progresso chegam aos assistentes que usam o servidor de linha de comando; pelo Studio, ainda não.

## Veja também

- [Receitas para assistentes de IA](common:assistants-recipes): exemplos práticos, cada um com as ferramentas que chama.
- [Projetar um alinhamento horizontal](topic:alignment)
- [Construir e refinar a superfície](topic:build-surface)
- [Selecionar, copiar e colar pontos de levantamento](topic:copy-paste-points)
- [Configurações do CivilCraft](topic:settings)
