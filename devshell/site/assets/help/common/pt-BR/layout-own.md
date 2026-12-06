---
title: Organize seu próprio layout e salve suas configurações
summary: Escolha qual painel mostra o navegador do projeto, as Propriedades ou o conteúdo próprio do painel, onde fica a caixa de ferramentas e o que as barras contêm, salve tudo como seu próprio layout e guarde configurações completas com um nome para alternar entre elas.
keywords: layout, área de trabalho, organizar, personalizar, meu layout, layout próprio, painéis, editores, navegador do projeto, propriedades, caixa de ferramentas, barra de acesso rápido, caixa de informações, ambiente de trabalho, configuração, perfil, salvar configuração, trocar configuração, exportar configuração, importar configuração, ccenv
from: 53e820be
---

Além dos três layouts embutidos, você pode organizar um layout próprio e salvar toda a sua configuração com um nome, para voltar a ela com um único passo.

## Organize seu próprio layout

1. Abra {{ui:Configurações}} (a engrenagem, ou {{key:Mod+,}}), escolha {{ui:Global}} e depois {{ui:Layout}}.
2. Escolha {{ui:Organizar seu próprio layout…}}. A caixa começa a partir do layout que você usa agora.
3. Dê um nome e depois escolha:
   - **Sobre o desenho:** a barra de ferramentas do aplicativo, uma faixa de opções ou nenhuma; uma barra de título; uma caixa de informações e quais controles ela contém.
   - **Ao lado do desenho:** a caixa de ferramentas à esquerda, à direita ou em nenhum lado, com ou sem {{ui:Minhas ferramentas}}; qual painel contém as paletas, qual fica por cima (o navegador do projeto ou as Propriedades, por exemplo) e quais ficam como guias abaixo dele.
   - **A área de desenho:** guias de vista, uma barra de acesso rápido e uma barra de vista com os controles que você marcar, a paleta de edição, uma barra de status.
   - **Aparência:** tamanho, contornos dos botões e estilo das guias.
4. Escolha {{ui:Usar este layout}}. O aplicativo troca para ele imediatamente, e todos os aplicativos que têm layouts também o usam.

Só é oferecido o que este aplicativo tem. Seu layout aparece em {{ui:De complementos e arquivos}}; {{ui:Exportar este layout}} salva o layout como um arquivo que você pode enviar a um colega, e o botão remover o exclui. Os painéis que ele preenche continuam podendo ser acoplados, flutuantes e movidos para as próprias janelas, como em [Organize os painéis](common:arrange-panels).

## A linha de comando somente sob o desenho

Uma linha de comando acoplada normalmente ocupa toda a largura da janela. Um arquivo de layout (`.ccworkspace.json`) pode definir até onde ela chega com `span` no bloco da linha de comando:

```json
{ "block": "commandline", "place": "bottom", "span": "drawing" }
```

- `"drawing"` coloca a linha acoplada (entrada e histórico) em uma faixa somente sob o desenho. Os painéis laterais, como Camadas e Propriedades, descem ao lado dela até a barra de status.
- `"window"` é o padrão: a linha ocupa toda a largura da janela.

O valor pertence ao layout, então permanece ao reiniciar o aplicativo, abrir outro arquivo ou atualizar, e acompanha os painéis que você redimensiona, oculta ou agrupa. Uma linha de comando flutuante ou oculta não é afetada. No CadCraft, a largura da linha de comando que você escolhe em Configurações prevalece sobre a largura dada pelo layout. Os demais valores da linha de comando no arquivo de layout (`history`, `log`, `width`, `mode`) estão no guia do arquivo de layout.

## Salve sua configuração como ambiente de trabalho

Um ambiente de trabalho é toda a sua configuração para todos os aplicativos deste navegador: o layout, o estilo de menu e suas teclas, o estilo da barra de ferramentas, os painéis e seus tamanhos, e {{ui:Minhas ferramentas}}. O tema e o idioma não fazem parte dele.

- **Salvar:** digite um nome em {{ui:Ambientes de trabalho}} e escolha {{ui:Salvar minha configuração}}. Salvar com um nome que já existe substitui essa configuração.
- **Trocar:** escolha uma configuração na lista e escolha {{ui:Usar esta configuração}}. O aplicativo recarrega com essa configuração; se houver trabalho não salvo, o aplicativo pergunta antes, como faz em qualquer recarga. No laboratório, uma configuração que difere da sua apenas nos layouts troca imediatamente, sem recarregar, e a configuração também mantém o estilo que cada aplicativo tem próprio.
- **Compartilhar:** {{ui:Exportar}} salva a configuração escolhida como um arquivo `.ccenv.json`; {{ui:Importar uma configuração…}} adiciona uma a partir de um arquivo. Um arquivo só define essas escolhas, nada além disso.
- **Remover:** escolha uma configuração e depois {{ui:Remover}}.

Você pode manter até doze configurações.

Para alterar um layout sem abrir a caixa (arrastar um bloco, clicar com o botão direito em uma ferramenta), veja [Altere um layout na tela](common:layout-edit). Para experimentar antes os arranjos embutidos, veja [o layout da caixa de ferramentas e da caixa de informações](common:layout-toolbox), [o layout da faixa de opções e do navegador do projeto](common:layout-ribbon) e [o layout de Desenho](common:layout-drafting).
