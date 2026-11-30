---
title: Deixe um assistente de IA trabalhar com o seu site
summary: Ative os assistentes em Configurações para que um assistente no seu computador leia o site aberto (pontos, superfícies, volumes, perfis, lotes), adicione pontos de levantamento, salve e exporte LandXML ou DWG, pelo CadCraft Studio. Desligado até você ativar.
keywords: ia, assistente, mcp, script, automação, studio, pontos, cota, estaca, afastamento, alinhamento, volume, corte, aterro, perfil, lote, landxml, dwg, usd, pastas, permissões, desconectar, atividade
from: 7611f438
---

## O que você vai aprender

Como deixar um assistente de IA (qualquer assistente que fale MCP) trabalhar com o site que você tem aberto, o que ele pode e não pode fazer, e como pará-lo.

## O que um assistente pode fazer no CivilCraft

| Ele pede | O que recebe | Precisa de |
|---|---|---|
| O site | Nome, unidades, sistema de coordenadas, grupos de pontos, alinhamentos, superfícies, plataformas, lotes e tubos | Leitura |
| Pontos de levantamento | Número, leste, norte, cota e descrição, por grupo, por descrição ou dentro de uma caixa | Leitura |
| Cotas da superfície | O terreno natural (ou a superfície terraplenada) nos pontos que ele indicar | Leitura |
| Estacas e afastamentos | A estaca e o afastamento de pontos ao longo de um alinhamento, ou as coordenadas e a cota do terreno das estacas | Leitura |
| Um perfil | Cotas do terreno, do perfil de projeto e da superfície terraplenada ao longo de um alinhamento, a cada tantos pés ou metros | Leitura |
| Corte e aterro | Volumes entre o terreno natural e a superfície terraplenada (cada plataforma e corredor também), ou entre o terreno e um nível | Leitura |
| Lotes | Vértices, área (em acres ou hectares), perímetro e a descrição legal | Leitura |
| Uma seleção | Os pontos indicados são selecionados na planta, como se você os tivesse escolhido | Editar |
| Novos pontos de levantamento | Pontos adicionados com os números que ele informar, ou os próximos livres. Cada chamada é uma etapa que você pode desfazer | Editar |
| Salvar | O {{ui:Salvar}} do próprio CivilCraft | Salvar |
| LandXML ou DWG | Os mesmos arquivos dos botões {{ui:LandXML}} e {{ui:DWG}} | Exportar |
| O site em 3D | OpenUSD (.usdz, .usda ou .usdc) do terreno, da superfície terraplenada, das plataformas e dos tubos, como a visualização 3D exporta | Exportar |
| Plantas e o quantitativo de plantas | Plantas encontradas na lista de plantas por qualquer nome, e as contagens do quantitativo | Leitura |
| Plantio e terraplenagem | Plantas, um canteiro ou uma sebe posicionados, ou uma plataforma, berma, valeta ou área de terraplenagem adicionada, cada um uma etapa que você pode desfazer, com seu corte e aterro | Editar |
| Uma verificação de irrigação | A vazão de cada zona, a pressão necessária na sua válvula e no suprimento, a altura de pior caso, os tempos de funcionamento, os problemas e a lista de materiais, como auxílio de cálculo que um projetista de irrigação verifica | Leitura |

Ele trabalha com o site que está aberto. No Studio, ele também pode salvar e exportar em pastas que você escolher (abaixo); sem uma pasta, seus arquivos são baixados como fazem os botões.

## Ativar

Os assistentes chegam ao CivilCraft pelo CadCraft Studio no seu computador; o navegador comum não tem como entrar.

1. Abra {{ui:Configurações}} e escolha a guia **CivilCraft**.
2. Em **Assistentes**, marque **Permitir que assistentes de IA e scripts usem o CivilCraft**.
3. **Leitura** já vem marcada. Marque **Editar**, **Salvar** ou **Exportar** somente quando o assistente precisar.
4. Para deixá-lo salvar e exportar em uma pasta, escolha {{ui:Adicionar uma pasta…}} em **Pastas que ele pode usar** e escolha a pasta na caixa de diálogo do Studio. {{ui:Remover}} a retira de imediato; qualquer outro caminho é recusado.
5. Conecte o assistente no Studio (o Studio mostra o endereço e as configurações para colar nele).

## Enquanto um assistente está conectado

Uma nota no topo do painel direito diz qual assistente está conectado e o que ele pode fazer. Clique em {{ui:Desconectar}} para encerrar a sessão dele imediatamente; ele precisa se conectar de novo para continuar.

**Atividade**, em **Assistentes** nas Configurações, lista cada chamada que o assistente fez, da mais nova para a mais antiga, com a indicação de se funcionou.

:::tip
Pergunte com palavras simples, por exemplo "qual é a cota do terreno a cada 50 pés ao longo da Rua Principal?", "quanto de corte e aterro as plataformas precisam?" ou "adicione um ponto de controle nestas coordenadas". O assistente lê o site e responde, ou faz a alteração como uma etapa que você pode desfazer.
:::

## Sem abrir o CivilCraft

O servidor de arquivos da CadCraft para assistentes (`npx @getcadcraft/mcp`) e a linha de comando `cadcraft` abrem projetos do CivilCraft salvos (`.civilcraft`, ou um `.civilcraft.json` mais antigo) e arquivos de pontos com o próprio código do CivilCraft, sem janela: as mesmas ferramentas de leitura, a adição de pontos, o salvamento do projeto, LandXML e o site em 3D em OpenUSD. `cadcraft convert site.civilcraft.json site.xml` grava LandXML pela linha de comando. Abrir LandXML, a exportação DWG e as ferramentas do espaço de trabalho de Paisagismo ainda precisam da janela do CivilCraft.

## Desligar

Desmarque **Permitir que assistentes de IA e scripts usem o CivilCraft**. Todo assistente é desconectado imediatamente, e a configuração fica salva para a próxima vez.

## Veja também

- [Receitas para assistentes de IA](common:assistants-recipes): exemplos práticos, cada um com as ferramentas que chama.
- [Traçar um alinhamento horizontal](topic:alignment)
- [Construir e refinar a superfície](topic:build-surface)
- [Selecionar, copiar e colar pontos de levantamento](topic:copy-paste-points)
- [Configurações do CivilCraft](topic:settings)
