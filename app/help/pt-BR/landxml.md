---
title: Trocar LandXML
summary: Abra LandXML de outros softwares civis como um novo projeto, exporte pontos, superfícies, alinhamentos, perfis e a rede de tubos como LandXML 1.2, e saiba o que não faz a viagem.
keywords: landxml, xml, importar, exportar, troca, tin, superfície, alinhamento, perfil, rede de tubos, interoperabilidade, troca de dados
from: 234ae59b
---

LandXML é o formato aberto de troca que a maioria dos programas civis lê e grava. O CivilCraft lê e grava LandXML 1.2. Se você já usou o Civil 3D, as caixas de importação e exportação LandXML dele são a correspondência mais próxima; aqui não há escolhas a fazer, e as notas dizem o que ficou de fora.

## Abrir um arquivo LandXML

1. Clique em {{ui:Abrir}} (ou pressione {{key:Mod+O}}) e escolha o arquivo `.xml` ou `.landxml`, ou solte-o na planta.
2. Se o projeto atual tem alterações não salvas, o CivilCraft pergunta antes. Escolha {{ui:Salvar uma cópia}}, {{ui:Não salvar}} ou {{ui:Cancelar}}.
3. Um **novo projeto** é criado. A barra de status diz o que foi lido, por exemplo "Aberto site.xml: 412 pontos, 2 superfícies, 3 alinhamentos."
4. Olhe a caixa sob os fatos da **Superfície**. Ela lista tudo o que foi ignorado ou alterado, por exemplo:
   - "Somente a primeira superfície ("EG") foi aberta; o arquivo tem mais 1."
   - "O alinhamento "Rampa A" tem elementos que o CivilCraft ainda não consegue desenhar (não são linhas, arcos nem espirais clotoide); ele foi ignorado."
   - "As regras da rede de tubos não estavam no arquivo; os valores provisórios estão em uso — defina os seus em Projeto."

O que vira o quê:

| No arquivo | No CivilCraft |
|---|---|
| Unidades (imperiais ou métricas) | As **Unidades** do projeto (pés ou metros) |
| Nome do projeto | O **Nome** do projeto |
| CgPoints | Os pontos do projeto; a descrição (ou o código) dá o grupo |
| A primeira superfície TIN | O terreno natural, usado como está ("Superfície (de LandXML)") |
| Cada alinhamento de linhas, arcos e espirais clotoide | Um alinhamento com seus PIs, raios e comprimentos de espiral reconstruídos a partir das curvas |
| O primeiro perfil de projeto de cada alinhamento | Seu perfil de projeto, com curvas verticais parabólicas |
| A primeira rede de tubos | A rede de tubos, com suas cotas de tampa, poços e cotas de fundo |
| Feições de planta de linhas e arcos | Linhas de feição, com os arcos mantidos; de outro programa entram como **Somente desenhada** |

A lista completa de elementos e atributos está em [LandXML: o que é lido e gravado](topic:landxml-reference).

:::note
Uma superfície lida de LandXML não é reconstruída quando você altera grupos de pontos ou desenha linhas de quebra. Clique em {{ui:Reconstruir a superfície a partir dos pontos}} na seção **Superfície** para construí-la a partir dos pontos (com {{key:Mod+Z}} a superfície LandXML volta).
:::

## Exportar LandXML

1. Clique em {{ui:LandXML}} no grupo **Exportar**.
2. O navegador baixa `<nome>.xml`. A barra de status diz o que entrou, por exemplo "LandXML 1.2 exportado: 276 pontos, 2 superfícies, 1 alinhamento, a rede de tubos. Plataformas não fazem parte do LandXML aqui; a superfície terraplenada faz."

O arquivo contém:

- **Unidades**: pés de levantamento dos EUA ou metros.
- **CgPoints**: cada ponto com seu número como nome, sua descrição e seu grupo como código.
- **Superfícies**: o terreno natural como TIN, com suas linhas de quebra e seu limite externo como dados de origem; e, quando plataformas ou corredores terraplenam, uma segunda superfície TIN chamada "Projetada".
- **Alinhamentos**: linhas, arcos e espirais clotoide com suas estacas, cada um com um perfil que contém o terreno natural amostrado ao longo dele e o perfil de projeto (PIVs e curvas parabólicas) quando tem pelo menos dois PIVs.
- **PipeNetworks**: estruturas com suas cotas de tampa, poços e cota de fundo por tubo, e os tubos com diâmetro, comprimento e declividade.
- **PlanFeatures**: cada linha de feição como linhas e arcos, com a cota em cada extremidade e para que serve.

## O que não faz a viagem

- Plataformas e corredores como objetos. O resultado deles está na superfície "Projetada".
- Alinhamentos com erros (por exemplo curvas sobrepostas): ficam de fora e são contados na mensagem de status.
- Tubos sem as duas cotas de fundo, e redes com menos de duas estruturas.
- Uma cota de tampa tirada da superfície é gravada como cota fixa. Ao reabrir, a estrutura mantém esse número mesmo se a superfície mudar.
- Regras da rede (declividade mínima, cobertura, queda): o LandXML não tem lugar para elas.
- Configurações de exibição e escolhas de superfície dos grupos de pontos: salve um projeto do CivilCraft para isso.

Ao abrir, o CivilCraft não lê espirais que não sejam clotoide, superfícies em grade, pontos que apenas se referem a outros pontos, parcelas, espirais em feições de planta, vias ou dados de levantamento. Cada um é nomeado nas notas, nunca adivinhado.

## Viagens de ida e volta

Para entregar um trabalho a alguém que usa outro software civil e recebê-lo de volta, exporte o LandXML, deixe a pessoa editar e abra o LandXML dela como um novo projeto. Guarde também o seu arquivo `.civilcraft`: ele é o único que guarda tudo o que o CivilCraft sabe.
