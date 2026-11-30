---
title: Trabalhar no layout de faixa de opções e navegador do projeto
summary: Mude o aplicativo para uma faixa de opções em guias sobre o desenho, com Propriedades e um navegador do projeto à esquerda e uma guia para cada vista aberta, e volte ao layout clássico quando quiser.
keywords: estilo de interface, layout, área de trabalho, faixa de opções, guias da faixa, navegador do projeto, navegador, paletas, paleta de propriedades, guias de vista, barra de status, acesso rápido, recolher faixa de opções, minimizar faixa de opções, janela da faixa de opções, layout clássico, mudar layout, trocar layout, acoplado
from: e3aa2963
---

**Faixa de opções e navegador do projeto** é um dos estilos de interface do aplicativo. Uma faixa de opções em guias percorre o topo, Propriedades e um navegador do projeto dividem o painel da esquerda, cada vista aberta ganha uma guia sobre o desenho, e uma barra de status fica embaixo. As ferramentas são as do próprio aplicativo: tudo o que você faz no layout clássico funciona aqui também, e seu desenho, seu estilo de menu e suas teclas continuam os mesmos.

## Escolher

1. Abra {{ui:Configurações}} (a engrenagem, ou {{key:Mod+,}}).
2. Escolha a guia {{ui:Global}} e vá para {{ui:Estilo de interface}} › {{ui:Escolher um estilo}}.
3. Escolha {{ui:Faixa de opções e navegador do projeto}}.

O layout muda na hora. A escolha vale para todos os aplicativos neste navegador: cada um abre nesse layout a partir de então, e ele já está pronto antes de a página ser desenhada, então você nunca vê o layout clássico antes.

## O que fica onde

- **Barra de título:** o nome do aplicativo, botões de acesso rápido (abrir, salvar, desfazer, refazer), o nome do arquivo aberto, {{ui:O que cada ferramenta faz aqui}} (uma lista de todas as ferramentas com uma caixa de busca, indicando quais estão prontas agora e por que as outras não estão), tela cheia, {{ui:Ajuda}} e {{ui:Configurações}}. Neste layout, a barra de título ocupa o lugar da barra do aplicativo.
- **Faixa de opções:** as ferramentas do aplicativo em guias, cada guia em grupos. {{ui:Arquivo}} à esquerda abre, salva e o resto. Alguns aplicativos acrescentam uma guia própria enquanto você trabalha em determinado modo ou área de trabalho; ela fica acesa enquanto se aplica e some depois.
- **Barra de opções:** sob a faixa, o que a ferramenta em uso precisa de você, ou o que está selecionado.
- **Painel da esquerda:** {{ui:Propriedades}} em cima e, embaixo, as paletas (o navegador do projeto e o conteúdo próprio do painel) como guias. Arraste a linha entre elas para dividir o espaço.
- **Guias de vista:** uma guia por vista que você abriu (uma folha, uma planta, uma cena…). Feche uma com o botão de fechar; o arquivo continua aberto.
- **Barra de vista e barra de status:** sob o desenho, os controles da própria vista (escala, zoom); embaixo, as mensagens do aplicativo.

Uma ferramenta que não pode rodar agora fica acinzentada, e a dica dela diz o motivo (por exemplo "Abra um arquivo primeiro", ou que o aplicativo ainda não tem essa ferramenta). Clique nela, ou pressione {{key:Enter}} sobre ela, para ler o motivo em uma caixa.

## Usar a faixa de opções pelo teclado

Com uma guia da faixa em foco, {{key:Left}} e {{key:Right}} movem entre as guias, e {{key:Home}} e {{key:End}} vão para a primeira e a última. {{key:Esc}} encerra antes a ferramenta em uso, como no layout clássico, e todos os atalhos e {{key:Ctrl+Shift+F}} (modos de tela) funcionam como antes.

## Recolher a faixa de opções ou dar a ela uma janela própria

- Clique duas vezes em uma guia da faixa para recolhê-la às suas guias; um clique em uma guia então mostra as ferramentas dela até você passar para outra. Clique duas vezes de novo para mantê-la aberta. O botão {{ui:Mover a faixa de opções}}, na extremidade direita da faixa, também tem {{ui:Recolher a faixa de opções}} e {{ui:Manter a faixa de opções aberta}}. Cada aplicativo lembra essa escolha.
- {{ui:Mover a faixa de opções}} › {{ui:Mover para uma nova janela}} coloca a faixa em uma janela própria, por exemplo em um segundo monitor. As teclas pressionadas ali chegam ao aplicativo. {{ui:Trazer de volta a faixa de opções}}, ou fechar essa janela, a traz para casa.

As configurações da barra de ferramentas valem para a faixa: {{ui:Configurações}} › {{ui:Global}} › {{ui:Barra de ferramentas}} › {{ui:Ícones e rótulos}}, {{ui:Só ícones}} (a faixa então mostra duas linhas de ícones pequenos por grupo) ou {{ui:Só rótulos}}, e {{ui:Mostrar os nomes dos grupos (Arquivo, Desenhar, …)}}.

## Seus painéis continuam seus

Os painéis da esquerda e da direita mantêm tudo o que está descrito em [Organizar os painéis](common:arrange-panels): acoplar, flutuar, fixar, ocultar, guias, {{ui:Mover para uma nova janela}} e {{ui:Redefinir o layout}}.

## Voltar ao layout clássico

Abra {{ui:Configurações}} › {{ui:Global}} › {{ui:Estilo de interface}} › {{ui:Escolher um estilo}} e escolha {{ui:CadCraft clássico}}. Cada barra de ferramentas, guia e painel volta ao lugar onde estava.

:::note
Em um celular, ou em uma janela com 760 pixels de largura ou menos, o aplicativo usa seu layout de celular, qualquer que seja a escolha. Uma janela mais larga traz o seu layout de volta.
:::

Para experimentar outro arranjo, veja [o layout de caixa de ferramentas e caixa de informações](common:layout-toolbox).

Para mudar o que este layout mostra, veja [Alterar um layout na tela](common:layout-edit); para um arranjo escuro, com barra de menus e faixa de opções, veja [o layout Drafting](common:layout-drafting).
