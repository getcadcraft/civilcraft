---
title: Organizar seu próprio layout e salvar suas configurações
summary: Escolha qual painel mostra o navegador do projeto, as Propriedades ou o próprio conteúdo do painel, onde fica a caixa de ferramentas e o que as barras contêm, salve tudo como seu próprio layout e guarde configurações completas com um nome para alternar entre elas.
keywords: layout, área de trabalho, organizar, personalizar, meu layout, layout próprio, painéis, editores, navegador do projeto, propriedades, caixa de ferramentas, barra rápida, caixa de informações, ambiente de trabalho, configuração, perfil, salvar configuração, alternar configuração, exportar configuração, importar configuração, ccenv
from: 76eea8b2
---

Além dos três layouts prontos, você pode organizar um layout próprio e salvar toda a sua configuração com um nome, para voltar a ela em um passo.

## Organizar seu próprio layout

1. Abra {{ui:Configurações}} (a engrenagem, ou {{key:Mod+,}}), escolha {{ui:Global}} e depois {{ui:Layout}}.
2. Escolha {{ui:Organizar um layout próprio…}}. A caixa parte do layout que você usa agora.
3. Dê um nome a ele e escolha:
   - **Sobre o desenho:** a barra de ferramentas do aplicativo, uma faixa de opções ou nenhuma; uma barra de título; uma caixa de informações e quais controles ela contém.
   - **Ao lado do desenho:** a caixa de ferramentas à esquerda, à direita ou sem ela, com ou sem {{ui:Minhas ferramentas}}; qual painel contém as paletas, qual fica no topo (o navegador do projeto ou Propriedades, por exemplo) e quais são guias abaixo dele.
   - **A área do desenho:** guias de vista, uma barra rápida e uma barra de vista com os controles que você marcar, a paleta de edição e uma barra de status.
   - **Aparência:** tamanho, contornos dos botões e estilo das guias.
4. Escolha {{ui:Usar este layout}}. O aplicativo muda para ele na hora, e todos os aplicativos que têm layouts também o usam.

Só o que este aplicativo tem é oferecido. Seu layout aparece em {{ui:De complementos e arquivos}}; {{ui:Exportar este layout}} o salva como um arquivo que você pode enviar a um colega, e o botão de remover o tira da lista. Os painéis que ele preenche continuam acoplando, flutuando e indo para as próprias janelas, como em [Organizar os painéis](common:arrange-panels).

## Salvar sua configuração como ambiente de trabalho

Um ambiente de trabalho é toda a sua configuração para cada aplicativo neste navegador: o layout, o estilo de menu e suas teclas, o estilo da barra de ferramentas, os painéis e seus tamanhos, e {{ui:Minhas ferramentas}}. O tema e o idioma não fazem parte dele.

- **Salvar:** digite um nome em {{ui:Ambientes de trabalho}} e escolha {{ui:Salvar minha configuração}}. Salvar com um nome que já existe substitui aquela configuração.
- **Alternar:** escolha uma configuração na lista e clique em {{ui:Usar esta configuração}}. O aplicativo recarrega nessa configuração; se você tiver alterações não salvas, o aplicativo pergunta antes, como faz em qualquer recarregamento. Em teste, uma configuração que difere da sua apenas nos layouts muda na hora, sem recarregar, e uma configuração também mantém o estilo que cada aplicativo tem próprio.
- **Compartilhar:** {{ui:Exportar}} salva a configuração escolhida como um arquivo `.ccenv.json`; {{ui:Importar uma configuração…}} adiciona uma a partir de um arquivo. Um arquivo só define essas escolhas, nada mais.
- **Remover:** escolha uma configuração e clique em {{ui:Remover}}.

Você pode manter até doze configurações.

Para mudar um layout sem abrir a caixa (arrastar um bloco, clicar com o botão direito em uma ferramenta), veja [Alterar um layout na tela](common:layout-edit). Para experimentar antes os arranjos prontos, veja [o layout de caixa de ferramentas e caixa de informações](common:layout-toolbox), [o layout de faixa de opções e navegador do projeto](common:layout-ribbon) e [o layout Drafting](common:layout-drafting).
