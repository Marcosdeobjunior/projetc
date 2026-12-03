# Guia do usuário da Tália

Este guia mostra tudo o que a Tália faz, na ordem em que você vai encontrar cada coisa: da
instalação até gerar o PDF para a gráfica. Não é preciso saber programar.

> No Mac, onde o guia diz **Ctrl**, use **⌘ (Command)**.

## Sumário

1. [Instalar e abrir o app](#1-instalar-e-abrir-o-app)
2. [Projetos](#2-projetos)
3. [A barra lateral](#3-a-barra-lateral)
4. [O editor](#4-o-editor)
5. [Anexos (imagens, vídeos, áudios e arquivos)](#5-anexos-imagens-vídeos-áudios-e-arquivos)
6. [Busca no projeto](#6-busca-no-projeto)
7. [Grafo e minimapa](#7-grafo-e-minimapa)
8. [Histórico de versões](#8-histórico-de-versões)
9. [Lixeira](#9-lixeira)
10. [Configurações](#10-configurações)
11. [Atalhos de teclado](#11-atalhos-de-teclado)
12. [Perguntas frequentes e solução de problemas](#12-perguntas-frequentes-e-solução-de-problemas)

---

## 1. Instalar e abrir o app

### 1.1 Com o instalador

Se você recebeu um instalador da Tália (no Windows, um arquivo `.exe` ou `.msi`), basta abrir
e seguir as telas. A Tália aparece no menu Iniciar.

> Por enquanto o app ainda não está nas lojas (Microsoft Store / Mac App Store). O instalador do
> Windows é gerado automaticamente a cada mudança no código (veja
> [Arquitetura → Gerar o instalador](arquitetura.md#15-gerar-o-instalador-e-publicar)).

### 1.2 Rodando a partir do código (Windows)

Quem vai testar o app a partir do código precisa instalar algumas ferramentas uma vez só. No
Windows existe um script que verifica e instala o que falta (Git, Node.js, Rust, as "Build Tools"
de C++ do Visual Studio, o WebView2 e o pnpm):

1. Abra o **PowerShell** (menu Iniciar → digite "PowerShell").
2. Vá até a pasta `app\scripts` do projeto e rode:

   ```powershell
   powershell -ExecutionPolicy Bypass -File .\setup-windows.ps1
   ```

   Algumas instalações pedem permissão de administrador. Ao terminar, **feche e abra o
   PowerShell de novo** (os programas recém-instalados só aparecem em terminais novos).

3. Se o script avisar que o PowerShell está bloqueando scripts, rode uma vez:

   ```powershell
   Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
   ```

   (ou use `pnpm.cmd` no lugar de `pnpm` nos comandos abaixo). Veja também a
   [pergunta sobre o PowerShell](#o-powershell-diz-que-a-execução-de-scripts-foi-desabilitada).

4. Dentro da pasta `app`:

   ```powershell
   pnpm install
   pnpm tauri dev
   ```

   A primeira vez demora alguns minutos (o Rust compila a parte nativa do app). Nas próximas é
   rápido.

### 1.3 Rodando a partir do código (Mac e Linux)

Instale o **Node.js LTS**, o **pnpm** (`npm install -g pnpm`) e o **Rust**
(<https://rustup.rs>). No Mac, rode também `xcode-select --install`. No Linux, o Tauri precisa
das bibliotecas do WebKitGTK (no Ubuntu: `libwebkit2gtk-4.1-dev libgtk-3-dev librsvg2-dev
libayatana-appindicator3-dev`). Depois, dentro de `app/`: `pnpm install` e `pnpm tauri dev`.

### 1.4 Prévia no navegador

`pnpm dev` abre só a interface no navegador, em <http://localhost:1420>. É útil para
experimentar, mas tem diferenças importantes:

- os projetos ficam guardados **só naquele navegador** (no armazenamento interno dele, não numa
  pasta do computador). Numa janela anônima eles somem ao fechar a página;
- na primeira visita o app cria sozinho um projeto de exemplo, **"Meu Romance (exemplo)"**;
- não há sincronização com o Google Drive;
- exportar e "abrir" um anexo **baixam** o arquivo, em vez de perguntar onde salvar ou abrir no
  programa padrão.

`pnpm build:preview` gera um único arquivo `dist-preview/index.html` que roda essa prévia sem
servidor.

---

## 2. Projetos

Cada livro é um **projeto**, e cada projeto é uma **pasta** no seu computador. Dentro dela ficam
os capítulos e cenas (arquivos `.md` que qualquer editor de texto abre), as notas, os anexos e
uma pasta escondida `.talia` com os dados do app (ordem dos capítulos, histórico, lixeira). O
formato exato está em [Formato do projeto](formato-do-projeto.md).

### 2.1 A tela inicial (Início)

A Tália **sempre abre no Início**. A pasta (projeto) que estava ativa da última vez continua
selecionada: clique em **Continuar** para voltar a escrever nela. Nada precisa ser escolhido de novo.

O topo e a barra lateral formam uma moldura só. No topo ficam o seu nome (vem das Configurações),
o ponto de sincronização (verde: sincronizando com o Drive; vermelho: desligada, sem internet ou
com erro; passe o mouse para ver o motivo) e o nome da pasta ativa. A barra lateral tem:

- **Início**, **Novo projeto** (abre a janela de criação) e, no app desktop, **Abrir projeto**;
- **Pastas** — os projetos conhecidos. Um clique seleciona; dois cliques abrem;
- no pé da barra, separados por um traço: **Música** (o player compacto, com o que está tocando e
  os controles; abre para cima) e **Configurações**.

Recolha a barra com o botão no topo dela ou com **Ctrl+\\**; recolhida, ela vira um trilho de ícones.

No centro ficam o livro em 3D do projeto ativo (arraste para girar; clique para abrir a capa e
folhear o miolo diagramado), os números do projeto, o progresso, a atividade recente e, com uma
conta Google conectada, os projetos que estão no Drive. Os outros projetos ficam em **Pastas**, na
barra lateral.

A capa e a quarta capa do livro 3D vêm do projeto gráfico de cada livro: se você enviou a **capa
pronta** (**Diagramação**, na barra lateral → Capa → _Já tenho a capa pronta_), aparece a arte enviada;
senão, o desenho padrão da Tália. O planeta no alto, à direita, abre o **Elo** do projeto ativo.

A tela de projetos usa um **fundo liso**, na cor da paleta. Em **Configurações → Geral → Tela de
projetos** dá para colocar uma imagem sua; ela vale em qualquer paleta até você voltar para o fundo
liso ou remover a imagem.

### 2.2 Criar um projeto

1. Digite o nome do livro (por exemplo, "A Casa das Marés") e clique em **Criar projeto**.
2. Escolha **onde** a pasta do projeto vai ser criada (por exemplo, "Documentos").
3. A Tália cria uma pasta com o nome do livro (mantendo acentos e espaços) e abre o projeto
   com um "Capítulo 1" e uma "Cena 1".

Se já existir uma pasta com esse nome no local escolhido, o app avisa e não cria nada.

### 2.3 Abrir um projeto existente

**Abrir projeto existente** pede uma pasta:

- se ela já é um projeto da Tália (tem `.talia/project.json`), ele abre;
- se é uma pasta comum, o app pergunta se você quer **Criar projeto nesta pasta**. Ele cria
  `manuscrito/`, `.talia/` e um arquivo `LEIA-ME.md` (se ainda não existir), com o nome da
  pasta como título. **Os arquivos que já estavam lá não são alterados.**

Use isso também quando você mover a pasta de um projeto de lugar: a lista de recentes guarda o
caminho antigo.

### 2.4 Trocar de projeto, renomear e voltar à lista

Clique no **nome do projeto**, no alto da barra lateral. O menu tem:

- **Trocar para** — os outros projetos recentes;
- **Renomear este projeto** — muda o título. No app desktop, se a pasta no computador tinha o
  nome do projeto, ela é renomeada junto (uma pasta com outro nome fica como está). Se não der
  para renomear a pasta (por exemplo, porque ela está aberta no Explorador de Arquivos ou já
  existe outra pasta com o nome novo), o título muda mesmo assim e o app avisa;
- **Abrir projeto existente…** (só no app desktop);
- **Novo projeto…** e **Ver todos os projetos** — os dois fecham o projeto atual e voltam para a
  tela inicial.

Antes de trocar ou fechar, a Tália grava o que estiver pendente, guarda uma versão automática
no histórico (se algo mudou) e, se a sincronização estiver ligada, sincroniza com o Drive.

---

## 3. A barra lateral

A barra é um **trilho estreito** com as seções do projeto. Do alto para baixo:

1. **Nome do projeto** (o menu de projetos, acima).
2. **Total de palavras** do livro (só as cenas do manuscrito; notas não contam), o botão de
   **busca** (lupa) e, ao lado dela, o ícone do **Elo** (planeta), que abre o
   [grafo](#7-grafo-e-minimapa) de conexões.
3. **Manuscrito** — abre (ou fecha) um **painel ao lado** do trilho com os capítulos e as cenas.
   Se você estiver em outra tela (Anexos, Mundo, Elo…), volta para o texto que estava aberto (ou
   abre a primeira cena) e mostra o painel. O app lembra se ele ficou aberto.
4. **Anexos** — abre a [galeria](#33-anexos) com os arquivos do projeto.
5. **Mundo** — personagens, lugares, ideias, calendários, idiomas e organizações (as notas) em cartões.
6. **Enredo** — um [mapa mental](#35-enredo-mapa-mental) da história, com cartões e ligações.
7. **Mapa** e **Diagramação** — o mapa-múndi e o projeto gráfico do livro.
8. No rodapé, **Música** (o player), **Configurações** e **Lixeira**.

No celular, com o painel do Manuscrito aberto, o trilho mostra só os ícones.

### 3.1 Manuscrito: capítulos e cenas

- **Novo capítulo:** o **+** ao lado de "Manuscrito". O capítulo nasce como "Capítulo N" e já
  fica pronto para você digitar o nome.
- **Nova cena:** passe o mouse sobre o capítulo e clique no **+** dele (ou em "+ Adicionar a
  primeira cena", num capítulo vazio).
- **Abrir uma cena:** clique nela.
- **Renomear:** clique duas vezes no nome, ou use o lápis. **Enter** confirma, **Esc** cancela.
  Renomear muda também o nome do arquivo no computador e atualiza os `[[links]]` que apontam
  para a cena (veja [Links](#43-links-e-menções)).
- **Reordenar:** arraste capítulos e cenas, ou use as setas **↑ ↓**. Uma cena arrastada para cima
  de um capítulo entra no fim dele. As setas de uma cena passam para o capítulo vizinho quando
  ela chega no começo ou no fim do seu.
- **Excluir:** a lixeirinha. O app pede confirmação; o texto vai para a
  [Lixeira](#9-lixeira) e pode voltar.
- **Partes do livro (opcional):** livros longos podem ser divididos em partes ("Parte I – A
  partida", "Parte II – O retorno"). Passe o mouse sobre o capítulo que abre a parte e clique no
  **livrinho**: aparece uma linha "PARTE I" acima dele, pronta para o título (pode ficar sem
  título). Os capítulos seguintes ficam nessa parte até a próxima. O lápis renomeia e o **×** tira a
  divisão (os capítulos continuam). Na diagramação e na exportação (PDF e EPUB), cada parte ganha
  uma página de abertura (na página da direita, sem cabeço nem número) e aparece no sumário; a
  numeração dos capítulos segue contínua. Sem partes, nada muda.
- O número à direita de cada capítulo e cena é a contagem de palavras.
- A setinha ao lado do capítulo recolhe ou mostra as cenas dele. O app lembra, em cada projeto,
  quais capítulos ficaram recolhidos.

### 3.2 Mundo: personagens, lugares, ideias, calendários, idiomas e organizações

As notas guardam o que não é o livro em si: fichas de personagens, lugares, ideias de enredo,
calendários do mundo (meses, festas, eras), idiomas inventados e organizações (reinos, guildas,
famílias, ordens).
Elas ficam no **Mundo** (no trilho, abaixo de Anexos), organizadas em **abas** no alto da tela
(**Personagens**, **Lugares**, **Ideias**, **Calendários**, **Idiomas** e **Organizações**, cada
uma com a quantidade; as setas ← → do teclado
também trocam de aba, e o app lembra a última). Cada aba mostra cartões em ordem alfabética,
com a imagem da ficha (ou o ícone do tipo, sem imagem) e o nome.

- **Nova nota:** o botão de cada aba (**Novo personagem**, **Novo lugar**, **Nova ideia**, **Novo
  calendário**, **Novo idioma**, **Nova organização**) cria a nota e abre a ficha. Cada tipo fica
  numa subpasta de `notas/` (`calendarios/`, `idiomas/`, `organizacoes/`…).
- **Ficha:** clique no cartão para abrir a página própria da nota, com:
  - as **imagens** (retratos do personagem, fotos do lugar): clique no quadro para escolher (pode
    marcar várias de uma vez; com imagens já na ficha, o clique adiciona mais), ou arraste uma ou
    mais para ele. Elas são copiadas para `anexos/`.
    Com mais de uma, aparecem miniaturas embaixo: clique para ver a imagem em tamanho grande. A
    **principal** (marcada assim) é a que aparece no cartão; **Tornar principal** troca. **Tirar**
    remove a imagem da ficha (o arquivo continua em Anexos);
  - o nome, o tipo e os **campos da ficha**, que mudam conforme o tipo:
    - **personagem:** uma ficha em 12 seções, para construir o personagem por dentro: **1. Base**
      (papel na história — protagonista, antagonista ou coadjuvante —, nome completo, apelidos,
      idade, gênero, ocupação, onde vive, organização, aparência); **2. Desejo** (o que quer, e o
      que faz numa cena comum para conseguir); **3. Mentira** (no que acredita de errado, e se o
      desejo nasce dela); **4. Fantasma** (o evento do passado que fez a mentira parecer verdade);
      **5. Necessidade** (a verdade que precisa aceitar); **6. Fraqueza** (psicológica e moral);
      **7. Oponente** (quem ataca essa fraqueza); **8. Torcida** (por que o leitor torce por ele);
      **9. Contradição**; **10. Voz** (como fala); **11. Arco** (positivo, negativo ou plano, com
      início, ponto de virada e fim); **12. Função** (para coadjuvantes: o que quer e para que serve
      à história). Cada seção traz a referência (Vonnegut, Truby, Weiland, Forster) e, onde cabe,
      um teste embaixo do campo. Fichas antigas com personalidade, medos e conflitos ou background
      preenchidos mostram esses campos no fim, em **Outros**;
    - **lugar:** tipo, onde fica, quem governa, população, clima, descrição, história;
    - **organização:** tipo, líder, sede, objetivo, membros, história. **Membros** é uma lista de
      personagens: passe o mouse sobre um nome para ver um cartão com imagem, papel, idade, onde vive
      e ocupação; clique no nome para abrir a ficha e no × para tirar. **Adicionar** abre um
      carrossel com todos os personagens: clique para marcar ou desmarcar. (Se você já tinha escrito
      membros como texto, ele continua à vista como "Membros (anotação antiga)".)
    - **idioma:** falado por, onde se fala, escrita, palavras e frases, regras;
    - **ideia:** tipo e situação.

    Cada campo grava ao sair dele. Campos como **Onde vive**, **Organização**, **Líder** e **Sede**
    escolhem outra nota (com **abrir** ao lado) e passam a ligar as duas no Elo. Se o personagem
    tem nascimento na linha do tempo, a idade calculada aparece embaixo do campo Idade.

  - na ficha de personagem, o índice **Seções** embaixo da imagem (leva até cada seção e marca
    as que já têm conteúdo) e, ao lado, o painel **Construção do personagem**: quantas seções
    têm conteúdo e as próximas perguntas a responder (desejo → mentira → fantasma → necessidade,
    fraqueza → oponente, arco, voz…), tiradas da própria ficha. Clique numa pergunta para ir ao
    campo;
  - na ficha de **lugar** e de **organização**, o **brasão** (ou **bandeira**, escolha no alto
    do quadro), embaixo da imagem: um brasão é gerado a partir do nome, com campo, divisão e
    figura seguindo as cores da heráldica; **Gerar outro** sorteia outro, e **Usar imagem** põe
    um desenho seu no lugar (**Voltar ao gerado** desfaz). Brasão e bandeira são independentes: cada
    um tem o seu desenho gerado e a sua imagem, e a imagem enviada numa aba não muda a outra.
    Nos cartões de Lugares e Organizações aparece a bandeira: a imagem que você enviou ou, sem
    ela, a bandeira padrão gerada (a mesma do mapa); se o lugar tem foto, a bandeira fica no canto;
  - na ficha de **lugar**, o **Mapa da região**: **Gerar mapa** cria um mapa ilustrado com
    estrada, rio, casas ao longo das ruas, campos cultivados e árvores. Escolha **Aldeia**, **Vila**
    ou **Cidade**, ligue ou desligue **Estrada**, **Rio** e **Campos**, e use **Gerar outro** para
    sortear outro desenho; o mapa fica guardado e é sempre o mesmo para aquele lugar. A roda do
    mouse aproxima e arrastar move. **Vista de rua** mostra o lugar em 3D, do chão: clique na
    imagem e ande com as setas (ou W A S D), **Shift** corre, arrastar olha em volta; um
    minimapa no canto mostra onde você está e para onde olha. Clicar numa rua do mapa abre a
    vista de rua ali. As casas seguem o estilo do lugar (telhados de duas ou quatro águas com
    chaminé, adobe com terraço, cabanas de palha, tendas, prédios de vidro no mundo real), com
    janelas por andar e porta virada para a rua. Não dá para entrar nas casas nem atravessar o
    rio fora da ponte;
    , para o que não cabe nos campos; **Editar anotações** abre
    no editor (renomeie pelo nome no alto do texto);
  - **Aparece em**: as cenas que citam a nota (clique para abrir a cena);
  - **Ligado a**: as outras notas ligadas a ela (clique para abrir a ficha delas).
- **Voltar** pela seta no alto da ficha ou por qualquer aba.
- O nome de uma nota é especial: quando ele aparece no texto das cenas, conta como **menção** e
  liga a nota àquela cena no [grafo](#7-grafo-e-minimapa).
- A [busca](#6-busca-no-projeto) também encontra as notas.

#### Idiomas: criador de idiomas

A página de um idioma é o **Criador de idioma**: no topo, o nome (o lápis ao lado renomeia o idioma, inclusive o arquivo e os links), uma amostra na escrita do idioma e os números; à esquerda, os passos. O primeiro, **Visão geral**, é a ficha (Falado por, Onde se fala, Escrita, anotações, imagens, Aparece em e Ligado a); ela aparece depois de escolher um modelo. Comece **Em branco** (sem sons,
palavras nem gramática, para montar tudo do zero) ou por um **modelo**: **Com letras (abc)**
(sons próximos aos do português, escrito com o nosso alfabeto), Suave e fluido, Duro como pedra,
Do norte gelado, Das areias, Melodia das ilhas, Império antigo, Sibilante e Tábuas de barro. Os
modelos já trazem sons, gramática, uma escrita, quatro afixos e um vocabulário básico. Tudo muda
depois, em cinco passos (a lista à esquerda mostra o resumo e marca os prontos; **Próximo** avança):

1. **Sons:** ligue ou desligue consoantes e vogais (passe o mouse para ver como soam), crie
   outras, escolha as formas de sílaba (CV, CVC…) e quantas sílabas cada palavra tem. Os sons que
   vêm primeiro aparecem mais; clique num deles em “Mais comuns primeiro” para trazê-lo para a
   frente. **Como soa** mostra palavras de amostra.
2. **Dicionário:** escreva o significado e deixe a palavra em branco para o app criar uma com os
   sons do idioma (ou escreva a sua). **Vocabulário básico** acrescenta pronomes, números,
   natureza, família e verbos comuns. Em cada palavra, ↻ cria outra; a lixeira tira. Embaixo,
   **Nomes para personagens e lugares** (clique para copiar).
3. **Gramática:** a ordem da frase (SVO como o português, SOV, VSO…), o adjetivo antes ou depois
   e os **afixos** (prefixos e sufixos). Os de plural, passado, futuro e negação são usados pelo
   tradutor; crie outros à vontade.
4. **Escritas:** um idioma pode ter várias. Escolha o **tipo** (alfabeto, abjad só com
   consoantes, abugida com marquinhas de vogal, silabário, logográfico com um símbolo por
   palavra), o **estilo** do traço (rúnico, cursivo, geométrico, cuneiforme, pictográfico, ou **Letras
   (abc)**, que escreve com o nosso alfabeto, sem símbolos inventados) e a
   **direção** (esquerda→direita, direita→esquerda, colunas ou bustrofédon). O app desenha os
   símbolos; clique num símbolo da tabela para sortear outro, ou **Sortear todos os símbolos**.
   **Teste** mostra qualquer texto na escrita.
5. **Tradutor:** escreva em português e veja a frase no idioma, palavra por palavra e na escrita.
   As palavras que faltam aparecem listadas; **Criar essas palavras** acrescenta todas ao
   dicionário. É um rascunho para ajustar, não um tradutor perfeito.

**Outro modelo** recomeça o idioma do zero. **Excluir idioma** (no topo da página, ou a lixeira que aparece no cartão ao passar o mouse na aba Idiomas) manda o idioma para a Lixeira, de onde dá para restaurá-lo com tudo. O idioma fica em `.talia/idiomas/` e vai junto na
sincronização.

#### Calendários: linha do tempo e calendários do mundo

A aba **Calendários** do Mundo tem duas partes, nas abas do alto: **Linha do tempo** (quando cada
cena acontece, com o calendário do mundo ao lado) e **Metas de escrita** (palavras por dia). O app
lembra qual ficou aberta.

Na Linha do tempo, uma barra só reúne tudo: à esquerda, a forma de mostrar (**Lista**,
**Calendário**, **Cascata**, **Faixas por personagem**); à direita, **Mostrar** (tudo ou só o que
está ligado a um personagem, lugar…), **Datas** (Dia 1, Dia 2… ou um calendário do mundo; a última
opção leva a criar ou editar um) e **+ Acontecimento**. Com a linha vazia, **Preencher com datas
de teste** mostra como tudo funciona.

**Linha do tempo** mostra as cenas na ordem em que **acontecem na história**, que pode ser
diferente da ordem do livro.

- **As datas são suas.** Cada cena começa em **Sem data**, embaixo. Digite o **dia da história**
  (1, 2, 3…; pode ser negativo, para o passado antes do livro) e ela entra na linha. **Dura** diz
  quantos dias a cena (ou a viagem) leva.
- Entre um dia e outro aparece quanto tempo passou (**no dia seguinte**, **4 dias depois**…). É só
  uma conta a partir das datas que você deu: se a viagem demorou mais por causa dos acontecimentos,
  basta pôr o dia certo na chegada.
- **fora de ordem** marca uma cena que o livro conta depois de outra que acontece mais tarde
  (flashback). É só um aviso.
- **Acontecimento** cria um evento que não é cena (uma guerra, um nascimento, a fuga do pai), com
  nome, dia e duração editáveis. **+ ligar nota** liga personagens, lugares etc. ao acontecimento
  (o × do nome desliga).
- **Datas:** escolha um calendário do mundo para ver as datas nele ("Terça, 3 de Brumal de 412 da
  Segunda Era", com a estação e os feriados do dia) em vez de "Dia 3". O número do dia continua
  ao lado.
- **Mostrar tudo / uma nota:** filtra a linha pelo que está ligado a um personagem, lugar etc.
  (cenas que citam a nota e acontecimentos criados com o filtro ativo).
- O **×** tira a data de uma cena (ela volta para Sem data); a lixeirinha exclui um acontecimento.

**Calendário:** mostra um mês por vez, em grade (com os nomes de meses e dias da semana do
calendário do mundo escolhido em **Datas**; sem ele, "Mês 1, 2…" de 30 dias). Use ‹ › ou a
lista de meses e o ano para navegar, e **Início da história** para voltar ao começo. Clique no
número de um dia para criar um acontecimento ali (o nome já vem selecionado para digitar);
clique num item para ver os detalhes (nome, duração com − e +, um dia antes ou depois, excluir ou
abrir a cena); arraste um item para outro dia para mudar a data. Feriados aparecem no dia.

**Cascata:** cada cena (azul) e acontecimento (dourado) vira uma barra numa régua de tempo, em
degraus na ordem da história. Arraste a barra para mudar o dia, puxe a ponta direita para mudar
quanto dura, e clique para ver os detalhes; com uma barra escolhida, as setas ← → também a
movem. A escala vai de **Dias** a **Anos**, e os períodos longos sem nada (por exemplo, o
nascimento de alguém anos antes) viram um corte listrado com o tempo pulado ("… 7 anos").

**Faixas por personagem:** na Linha do tempo, troque **Lista** por **Faixas por personagem** para
ver uma linha para cada personagem (ou lugar, organização — escolha nos botões acima da tabela) e
uma coluna para cada dia com alguma coisa: quem está em qual cena ao mesmo tempo. Uma cena que
dura vários dias aparece em todos eles; a linha mais grossa marca dias pulados; clique numa cena
para abri-la.

**Escrita:** conta quantas palavras você escreve por dia nas cenas do manuscrito (apagar não
desconta o que já foi escrito). Mostra as palavras de hoje, a **meta diária** (opcional, com
barra de progresso), os **dias seguidos** escrevendo, os totais dos últimos 7 e 30 dias e um
**mapa** dos últimos seis meses (passe o mouse num dia para ver as palavras). Fica em
`.talia/escrita.json` e vai junto no sync.

**Datas de teste:** numa linha do tempo vazia, **Preencher com datas de teste** dá datas
fictícias às cenas (com um flashback), locais, idades aos personagens, tempos de viagem e dois
acontecimentos; na Escrita sem registros, **Preencher com dias de teste** cria seis semanas de
escrita fictícia. O projeto de exemplo da prévia já vem com essas datas.

**Continuidade (idades e viagens):**

- Na ficha de um **personagem**, em **Nascimento**, informe o dia da história em que ele nasceu ou
  simplesmente **quantos anos tem no dia 1**. A linha do tempo passa a mostrar a idade dele em
  cada cena em que aparece ("Lucas, 17 anos"), e a ficha mostra "Dia 12 · 17 anos" ao lado de
  cada cena. O ano tem 365 dias, ou o tamanho do ano do calendário do mundo escolhido.
- Na ficha de um **lugar**, em **Tempo de viagem**, cadastre quanto leva para ir dali a outros
  lugares (vale nos dois sentidos). É só uma referência.
- Cada cena com data tem um **local** (o alfinete): escolha um lugar, ou deixe em branco e o app
  usa o único lugar citado no texto, marcado como "(pelo texto)".
- Se um personagem vai de um lugar a outro **mais rápido** do que o tempo de viagem cadastrado, a
  cena de chegada mostra um aviso ("Lucas vai de Vila Serena à Capital, que leva 2 dias, mas só
  passou 1 dia"), e o topo da linha conta os avisos. **Demorar mais nunca gera aviso.** Sem tempo
  de viagem cadastrado, o app não adivinha distâncias.
- **Ignorar nesta cena** cala os avisos daquela cena (atalho, magia…); **avisos ignorados** volta a
  avisar.

**Calendário do mundo:** fica no painel à direita da vista **Calendário** da Linha do tempo, ao lado
da grade do mês (configurar e ver no mesmo lugar). Sem calendário, escolha um modelo (**Como o
nosso**, **Fantasia simples**, **Lunar** ou **Em branco**): ele já entra em uso e a grade passa a
mostrar os meses e a semana dele. No painel: **Datas da linha do tempo** escolhe o calendário em uso
(ou Dia 1, Dia 2…); o nome no alto do cartão se edita com um clique; **Meses, semana e feriados**
abre a edição completa (as mudanças aparecem na grade na hora); **Abrir ficha** leva às imagens e
anotações; **+ Novo** mostra os modelos de novo (também pela opção **+ Novo calendário…** em
**Datas**). Dá para:

- renomear, mudar a quantidade de dias, subir e tirar **meses** (+ mês acrescenta);
- definir os **dias da semana** (separados por vírgula; vazio = sem semana);
- pôr um texto depois do **ano** ("da Segunda Era", "d.C.");
- dizer **que data é o dia 1 da história** (dia, mês, ano e dia da semana);
- cadastrar **feriados e festas** (repetem todo ano) e **estações** (cada uma começa no primeiro dia
  de um mês);
- usar outro calendário na linha do tempo (**Usar na linha do tempo**).

**+ Novo calendário** mostra os modelos de novo. Uma ficha de calendário antiga, sem meses, também
oferece os modelos.

O ano não tem bissextos: tem a soma dos dias dos meses. **Apagar a definição** tira só o calendário;
a ficha e as datas das cenas continuam.

As datas e os calendários ficam em `.talia/linha-do-tempo.json` e vão junto na sincronização com o
Drive.

### 3.3 Anexos

O botão **Anexos** abre a **galeria** dos arquivos da pasta `anexos/`: imagens em miniatura,
vídeos, áudios e outros arquivos como cartões. Os filtros (**Todos**, **Imagens**, **Vídeos**,
**Áudios**, **Outros**) mostram só um tipo. **Adicionar arquivos** copia arquivos para o
projeto; clicar num item abre no programa padrão; a lixeirinha (ao passar o mouse) manda o
arquivo para a Lixeira. Veja também [Anexos](#5-anexos-imagens-vídeos-áudios-e-arquivos).

### 3.4 Painel do Manuscrito e a barra inteira

- **Manuscrito** no trilho abre ou fecha o painel de capítulos. Clicar em qualquer outro botão
  da barra (Anexos, Mundo, Elo, Configurações, Lixeira) recolhe o painel. O app lembra a escolha.
- O botão de **setas duplas** no painel recolhe todos os capítulos de uma vez (ou expande todos,
  se já estiverem recolhidos).
- **Ctrl + \\** esconde ou mostra a **barra lateral inteira**, para escrever com a tela livre.
  O mesmo vale para o botão de painel no alto da barra (e no alto do texto, quando ela está
  escondida). O app lembra a escolha.
- Com a barra escondida, **passe o mouse** sobre o botão de mostrar a barra (no alto do texto): ela
  abre por cima do texto só enquanto o mouse estiver nela e fecha quando ele sai da barra. Para
  deixá-la aberta, clique no botão de painel no alto dela (**Fixar a barra lateral**) ou no próprio
  botão de mostrar. Na tela de projetos, com o menu recolhido (só ícones), passar o mouse na seta do alto abre o
  menu como sempre (mesmo visual e animação), sem fixar: ele recolhe de novo quando o mouse sai.
- Em telas estreitas (celular, janela pequena), a barra vira uma gaveta que abre pelo botão de
  menu.

---

### 3.5 Enredo (mapa mental)

**Enredo** abre um quadro livre para pensar a história: cartões com ideias, cenas e personagens,
ligados por setas.

- **Criar cartões:** clique duas vezes no fundo, ou use **+ Cartão**. **Personagem, lugar,
  data…** abre uma lista com abas — Personagens, Lugares, Organizações, Cenas, **Datas**
  (acontecimentos da linha do tempo), Ideias, Calendários e Idiomas — com busca; um clique põe o
  item no quadro (✓ marca o que já está lá), e **Criar “…”** cria a ficha no Mundo (ou o
  acontecimento na linha do tempo) já com o cartão. O cartão de uma cena ou ficha mostra o tipo e o
  começo do texto, e o ícone de folha abre o texto. **Montar com as cenas** cria um cartão por
  cena, em colunas por capítulo, já ligados na ordem do livro.
- **Tipo:** ao criar um cartão, aparecem botões de tipo — Livre, Personagem, Lugar, Organização,
  Capítulo, Cena, Acontecimento, Ideia — enquanto você digita o título; o tipo aparece no alto do
  cartão e dá a cor. Dá para trocar depois no painel ou no botão direito. Num cartão de personagem,
  lugar, organização ou acontecimento que ainda não existe no projeto, **Criar … no Mundo** (ou
  **Criar na linha do tempo**) cria a ficha com o título do cartão e liga os dois.
- **Imagem:** o cartão de uma ficha com imagem mostra a imagem dela; qualquer cartão pode ter a
  sua (painel → **Imagem**, um anexo do projeto ou "Escolher arquivo…", que copia para `anexos/`).
- **Grupos:** um grupo é uma moldura com nome que guarda outros cartões. Para criar:
  - **Grupo** na barra.
  - **Novo grupo aqui** no círculo do botão direito.
  - Selecionar vários cartões e usar **Agrupar** (ou **Ctrl+G**).

  Como usar:
  - Arraste um cartão para dentro do grupo e ele entra; o grupo fica destacado enquanto o cartão
    está por cima e cresce para caber o que recebe. Arrastado para fora, o cartão sai.
  - Mover o grupo leva tudo o que está dentro.
  - Mude o tamanho pela alça do canto inferior direito.
  - Duplo clique no vazio do grupo cria um cartão dentro dele.
  - O grupo tem ligações próprias (bolinha e **+** da borda), e os cartões de dentro continuam
    com as suas.
  - No botão direito do grupo:
    - **Desfazer grupo** tira só a moldura.
    - **Excluir** apaga o grupo com o conteúdo (**Ctrl+Z** desfaz).
  - No botão direito de um cartão de dentro, **Tirar do grupo** o coloca do lado de fora.
- **Botão direito no fundo:** as ações rápidas aparecem num **círculo em volta do mouse**, com
  ícones (novo cartão, personagem/lugar/data, ordenar por data, ver tudo); passando o mouse num
  ícone, ele se abre com o nome. **Novo cartão aqui** troca o círculo pelos tipos de cartão, e um
  clique cria o cartão daquele tipo no ponto clicado. Esc ou um clique fora fecha.
- **Botão direito:** no cartão — renomear, novo cartão ligado, abrir texto, duplicar, imagem, tipo,
  cor e **excluir** (vale para todos os selecionados); na ligação — inverter, estilo e excluir. O
  menu rola com a roda do mouse quando não cabe na tela.
- **Datas:** no painel do cartão, **Data** escolhe o dia da história — com dia, mês e ano do
  calendário do mundo, se a linha do tempo usa um, ou "Dia N". Num cartão de cena, a data é a da
  cena na linha do tempo; num de acontecimento, a do acontecimento (mudar aqui muda lá). A data
  aparece no cartão, e **Ordenar por data** põe os cartões com data numa fila, do mais antigo ao
  mais recente (os selecionados, ou todos).
- **Ligar:** passe o mouse num cartão e puxe a **bolinha** da borda até outro cartão; o **+** ao
  lado dela cria um cartão novo já ligado. Soltando no
  vazio, nasce um cartão novo já ligado. Com um cartão selecionado, **Tab** cria o próximo, ligado
  a ele.
- **Editar:** clique duas vezes num cartão para mudar o título. Com um cartão selecionado, o painel
  da direita tem título, **anotações**, **cor**, a cena ou ficha ligada e a largura. Clicando numa
  ligação, dá para escrever um **rótulo** ("causa", "revela"…), trocar o estilo (seta, linha, seta
  dupla, tracejada) ou inverter o sentido.
- **Mover e organizar:** arraste os cartões; **Shift + arrastar** no fundo seleciona vários (ou
  Shift + clique); **Ctrl+D** duplica, **Delete** exclui, **Ctrl+Z** / **Ctrl+Shift+Z** (ou
  **Ctrl+Y**) desfazem e refazem.
- **Navegar:** arraste o fundo para mover; a **roda do mouse** (ou a pinça, na tela de toque)
  aproxima e afasta no ponto do mouse, e **Shift + roda** anda para os lados;
  **⤢** mostra o quadro inteiro. Ao voltar ao Enredo, o quadro abre onde você o deixou (posição e
  zoom, neste computador); na primeira vez, abre centralizado nos cartões.

O quadro fica em `.talia/enredo.json` e vai junto no sync; se ele mudar em dois computadores, os
cartões e ligações dos dois são juntados.

## 4. O editor

O texto aberto ocupa o centro da tela. No alto ficam o nome do capítulo e o nome do texto
(clique no nome para renomear), o indicador de sincronização (nuvem) e o de gravação
(**Salvando…** / **Salvo**). Embaixo, a contagem de palavras da **cena**, do **capítulo** e do
**livro**.

**Não existe botão de salvar:** a Tália grava sozinho menos de um segundo depois que você
para de digitar, e também ao trocar de texto, de janela ou fechar o app. Se a gravação falhar
(por exemplo, a pasta ficou inacessível), aparece **Não foi possível salvar** e o app não fecha
até conseguir gravar.

### 4.1 Barra de ferramentas

Da esquerda para a direita:

| Ferramenta                   | O que faz                                                                                                                                                                |
| ---------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Estilo do parágrafo          | **Texto** (parágrafo comum), **Título 1**, **Título 2**, **Título 3**                                                                                                    |
| **T** (Aparência do texto)   | Fonte, tamanho e espaçamento entre letras, palavras e linhas (veja abaixo)                                                                                               |
| Negrito, Itálico, Tachado    | Formatação do trecho selecionado (Ctrl+B, Ctrl+I, Ctrl+Shift+S)                                                                                                          |
| Marca-texto                  | Marca-texto amarelo (Ctrl+Shift+H). **Não sai no livro exportado**                                                                                                       |
| Lista, Lista numerada        | Lista com marcadores ou numerada                                                                                                                                         |
| Alinhamento                  | À esquerda, centralizado, justificado ou à direita, no parágrafo ou título (ou em todos os selecionados). Ctrl+Shift+L / E / J / R. Vale no arquivo e no livro exportado |
| Aumentar / diminuir recuo    | Recua um item da lista para dentro do anterior (sublista) ou volta. **Tab** e **Shift+Tab** fazem o mesmo                                                                |
| Citação                      | Parágrafo recuado, para epígrafes, cartas, citações                                                                                                                      |
| Separador de cena (\* \* \*) | Linha que separa duas partes da mesma cena                                                                                                                               |
| Limpar formatação            | Tira negrito, itálico etc. e volta o bloco a parágrafo comum                                                                                                             |
| Imagem                       | Inserir uma ou mais imagens no texto (copiadas para `anexos/`)                                                                                                           |
| Clipe                        | Anexar arquivo (veja [Anexos](#5-anexos-imagens-vídeos-áudios-e-arquivos))                                                                                               |
| Desfazer / Refazer           | Ctrl+Z / Ctrl+Shift+Z (Ctrl+Y também refaz)                                                                                                                              |
| Relógio                      | Abre o [Histórico de versões](#8-histórico-de-versões)                                                                                                                   |
| Grafo pequeno                | Mostra ou esconde o [minimapa](#72-minimapa)                                                                                                                             |

**Comentários:** selecione o trecho exato que quer comentar e clique em **Comentar** na barra
(ou **Ctrl+Alt+M**). Escreva e confirme (**Ctrl+Enter** também salva). O trecho fica marcado no
texto e o comentário aparece no painel **Comentários**, à direita, que abre e fecha pelo botão de
balão no fim da barra (o número é quantos comentários estão abertos). No painel:

- clique num comentário para ir até o trecho; clique num trecho marcado para ver o comentário;
- **lápis** edita, **✓** resolve (o trecho deixa de ser marcado, e o comentário vai para
  "Mostrar resolvidos", de onde pode ser reaberto) e a **lixeirinha** exclui (pede confirmação e
  não tem volta);
- o comentário segue o trecho mesmo que você escreva antes ou dentro dele. Se o trecho inteiro
  for apagado, o comentário fica na lista com o aviso "(trecho apagado)".

Os comentários são só para você: não entram no arquivo `.md` nem no livro exportado. Ficam em
`.talia/comentarios/` e vão junto na sincronização com o Drive.

**Aparência do texto** (botão **T**): escolha a fonte (Literata, EB Garamond, Fraunces, Georgia,
Figtree sem serifa ou máquina de escrever), o tamanho da letra, o espaço entre as letras, as
palavras e as linhas, e o **recuo da primeira linha** dos parágrafos (como nos livros: o primeiro
parágrafo depois de um título ou separador fica sem recuo). Vale para todos os textos e o app lembra a escolha. É só a forma de ver o
texto na tela: o arquivo `.md` e o livro exportado não mudam (a tipografia do livro fica no
[Diagramação](#104-diagramação)). **Voltar ao padrão** desfaz tudo.

Você também pode formatar escrevendo como no Markdown: `**negrito**`, `*itálico*`, `~~tachado~~`,
`==destaque==`, `# ` no começo da linha para título, `> ` para citação, `- ` para lista, `1. `
para lista numerada.

O corretor ortográfico do sistema funciona normalmente (o texto é marcado como português do
Brasil).

### 4.2 Menu do botão direito

Selecione um trecho e clique com o **botão direito**. Aparece um menu com:

- negrito, itálico, tachado e destacar;
- **Recortar** e **Copiar**;
- **Título** (transforma o parágrafo em Título 2), **Citação**, **Lista**;
- se o trecho for curto (até 80 letras, numa linha só):
  - se já existe uma cena ou nota com esse nome: **Transformar em link [[…]]** e **Abrir "…"**;
  - se não existe: **Criar nota "…"** como **Personagem**, **Lugar** ou **Ideia** (o trecho
    vira um `[[link]]` para a nota nova);
- **Limpar formatação**;
- quantas palavras estão selecionadas.

**Sem seleção, ou segurando Shift**, o botão direito abre o menu normal do sistema — é nele que
ficam as **sugestões do corretor ortográfico**.

### 4.3 Links e menções

Para ligar um texto a outro, escreva o nome entre colchetes duplos: `[[Helena]]`. Para mostrar
outra palavra no lugar do nome, use uma barra: `[[Helena|a amiga]]`.

- Ao digitar `[[`, aparece uma lista com as notas e cenas do projeto (as notas primeiro).
  Use **↑ ↓** e **Enter** (ou **Tab**), ou clique. Se o nome digitado não existe, a lista
  oferece criar uma nota nova com esse nome (personagem, lugar ou ideia).
- Links aparecem destacados. Um link para algo que ainda não existe aparece **tracejado**.
- **Ctrl + clique** num link abre o texto ligado. Num link tracejado, **Ctrl + clique cria uma
  nota do tipo Ideia** com esse nome e abre.
- O nome é procurado sem diferenciar maiúsculas e minúsculas.
- **Menções:** sempre que o nome de uma **nota** aparece no texto, mesmo sem colchetes, ele
  ganha um sublinhado leve e conta como ligação no grafo, automaticamente, enquanto você digita.
  Maiúsculas não importam ("Lucas", "lucas" e "LUCAS" contam); só contam palavras inteiras.
  Ctrl + clique numa menção também abre a nota.
- **Passe o mouse** numa menção ou num link para ver um cartão com o nome e o tipo (Personagem,
  Lugar, Ideia… ou a cena e o capítulo). Leve o mouse até o cartão para usá-lo:
  - **clique no nome** para abrir a ficha da nota no Mundo (ou a cena);
  - o **lápis** abre a **edição rápida**: o texto da ficha num quadro por cima do manuscrito, para
    corrigir os campos da ficha e as anotações sem sair da cena (os campos gravam ao sair de cada um). **Salvar** (ou Ctrl+Enter) grava; **Esc** ou **Cancelar** fecha
    (o app pergunta antes de descartar mudanças); **Abrir ficha** leva à página completa.
- Ao **renomear** uma cena ou nota, todos os `[[Nome antigo]]` do projeto viram `[[Nome novo]]`
  automaticamente (o texto depois da barra é mantido) e o app avisa quantos links mudaram.
- Na exportação, os links viram texto comum: `[[Helena]]` sai como "Helena" e
  `[[Helena|a amiga]]` sai como "a amiga".

> Se uma cena e uma nota tiverem exatamente o mesmo nome, evite: o link pode abrir a cena em vez
> da nota.

### 4.4 Quando o arquivo muda fora do app

Os textos são arquivos `.md` comuns, que você pode abrir em outro programa. A Tália percebe a
mudança quando você volta para a janela dela ou reabre o texto:

- se você não estava editando aquele texto na Tália, ela simplesmente passa a mostrar o texto
  novo (e dá para desfazer com Ctrl+Z);
- se os dois lados mudaram ao mesmo tempo, **nada se perde**: a versão de fora é guardada como
  um texto novo chamado **"Nome (versão externa)"**, logo abaixo do original, e o app avisa.

---

## 5. Anexos (imagens, vídeos, áudios e arquivos)

Imagens, vídeos, áudios, PDFs e outros arquivos podem fazer parte do projeto. Eles são
**copiados** para a pasta `anexos/` (o arquivo original fica onde estava).

**Para anexar:**

- **arraste** o arquivo para dentro do texto, ou **cole** (Ctrl+V) uma imagem copiada;
- ou clique no botão de **imagem** (só imagens) ou no **clipe** (qualquer arquivo) da barra de
  ferramentas;
- depois de inserir, o cursor já fica na linha logo abaixo do anexo, para continuar escrevendo;
- ou use o **+** da seção **Anexos** na barra lateral (só copia, não insere no texto).

**No texto**, o anexo aparece como um bloco: imagens são mostradas, vídeos e áudios ganham um
tocador, outros arquivos aparecem como um cartão com o nome. **Clique duas vezes** para abrir no
programa padrão do computador. Se o arquivo sumir da pasta, o bloco avisa
"Arquivo não encontrado".

**Na barra lateral (seção Anexos):**

- com um texto aberto, clicar num anexo **insere** ele no texto, onde está o cursor;
- sem texto aberto, clicar **abre** o arquivo;
- o botão de **abrir** (setas) abre no programa padrão;
- a **lixeira** manda o anexo para a [Lixeira](#9-lixeira). Os textos que usavam o arquivo vão
  mostrar que ele sumiu (até você restaurá-lo).

O nome do arquivo dentro de `anexos/` é simplificado (sem acentos e espaços) e ganha `-2`, `-3`
se já existir outro igual. Formatos reconhecidos: imagens PNG, JPG, GIF, WebP, AVIF, BMP, SVG;
vídeos MP4, M4V, WebM, MOV, OGV; áudios MP3, WAV, OGG, OGA, Opus, M4A, AAC, FLAC. Qualquer outro
arquivo também pode ser anexado, mas aparece só como cartão.

Por segurança, o app desktop só **abre no programa padrão** imagens, áudios, vídeos, PDF, textos
(`.txt`, `.md`, `.rtf`), documentos de escritório (Word, Excel, PowerPoint e os equivalentes do
LibreOffice), CSV e EPUB. Outros tipos (um `.zip`, um programa) continuam guardados na pasta
`anexos/`, mas a Tália não os abre: abra pela pasta do projeto, no gerenciador de arquivos.

Na exportação e na Diagramação, as **imagens** (PNG, JPG, GIF, WebP, AVIF, BMP e SVG) entram no
livro (na exportação, só se "Imagens" estiver marcado; no EPUB, AVIF e BMP viram PNG). Vídeos, áudios e outros arquivos ficam de fora.

---

## 6. Busca no projeto

**Ctrl + Shift + F** (ou a lupa na barra lateral) abre a busca no lugar das listas da barra.

- Procura no **texto e no título** de todas as cenas (na ordem do livro) e notas.
- Por padrão **ignora maiúsculas e acentos**: "joao" encontra "João".
- **Aa** — diferenciar maiúsculas e acentos.
- **ab** sublinhado — só palavras inteiras ("mar" não encontra "amar").
- Os resultados mostram cada texto, quantas vezes o termo aparece e um trecho de cada
  ocorrência (até 30 por texto). Clique num trecho para abrir o texto **com a ocorrência
  selecionada**. **Enter** no campo abre o primeiro resultado.
- Enquanto a busca está aberta, as ocorrências aparecem destacadas também no editor.
- **Esc** (ou o **×**) fecha a busca.

A busca não procura dentro dos anexos nem na lixeira.

---

## 7. Grafo e minimapa

### 7.1 Grafo de conexões

O botão **Grafo** (barra lateral) mostra todos os textos do projeto como pontos e as ligações
entre eles como linhas, no estilo do Obsidian:

- cada **cor** é um tipo: cenas, personagens, lugares, ideias, calendários, idiomas e organizações. Clique nos botões do alto para
  esconder ou mostrar cada tipo;
- **linha cheia** = link `[[…]]` escrito; **linha tracejada** = menção automática (o nome de uma
  nota aparecendo no texto). A caixa **Menções automáticas** liga ou desliga essas linhas;
- pontos com mais ligações são maiores; o texto aberto ganha um contorno;
- **passe o mouse** sobre um ponto para destacar os vizinhos;
- **clique** num ponto para abrir o texto;
- **arraste um ponto** para mexer nele; **arraste o fundo** para mover a visão;
- **roda do mouse** aproxima e afasta (zoom);
- **Centralizar** enquadra o grafo de novo.

Se ainda não há nenhuma ligação, o grafo explica como criar: escreva `[[Nome]]` numa cena ou crie
uma nota com um nome que aparece nas cenas.

### 7.2 Minimapa

O minimapa é um grafo pequeno, no canto da página, com **o texto aberto e tudo o que se liga a
ele**. O número em "Conexões" é quantos textos estão ligados.

- clique num ponto para abrir aquele texto;
- **+**, **−** e o alvo: aproximar, afastar e centralizar;
- o botão de expandir abre o grafo completo; o **×** esconde o minimapa (ele volta pelas
  Configurações ou pelo botão de grafo na barra de ferramentas);
- **para mudar de lugar**, arraste o minimapa pela barra de cima dele: ao soltar, ele encaixa na
  posição mais próxima. Pelo teclado, selecione a barra (Tab) e use as setas.

São 8 posições: os 4 cantos (o minimapa flutua sobre a página) e o meio de cada lado (no topo e
embaixo ele ocupa a largura toda; nas laterais, a altura toda). A posição e a opção de contar
menções ficam em [Configurações → Geral](#101-geral).

---

## 8. Histórico de versões

O histórico guarda **fotografias do projeto inteiro** (a estrutura e o texto de todas as cenas e
notas) para você poder voltar atrás. Abra pelo **relógio** na barra de ferramentas do editor.

### 8.1 Quando as versões são guardadas

- **Automaticamente:** ao abrir o projeto, a cada 10 minutos com o projeto aberto e ao fechar ou
  trocar de projeto — **só quando algo mudou** desde a última versão.
- **Por você:** escreva um nome (opcional, por exemplo "Antes da revisão") e clique em
  **Salvar versão agora**.
- Antes de qualquer restauração, o app guarda uma versão "Antes de restaurar…" / "Antes de
  voltar para…", para você poder desfazer.

As versões automáticas mais recentes (20) ficam todas; das mais antigas, fica **uma por dia**.
As versões salvas por você **nunca são apagadas sozinhas**.

> Os **anexos não entram** no histórico (eles ficam só na pasta `anexos/`). A versão "Ao fechar o
> projeto" é gravada sempre que você sai do projeto, inclusive ao fechar a janela do app direto.

### 8.2 Comparar e restaurar

À esquerda ficam as versões, agrupadas por dia (Hoje, Ontem, datas), com o horário, o nome, as
palavras do manuscrito e quanto mudou em relação à versão anterior.

Ao escolher uma versão, o centro mostra cada texto com uma etiqueta:

- **Mudou depois** — o texto está diferente agora;
- **Excluído depois** — existia nessa versão e foi excluído;
- **Não existia** — foi criado depois dessa versão;
- **Igual a agora** — escondidos por padrão ("Mostrar N textos iguais a agora").

Clique num texto para ver como ele estava. Então:

- **Restaurar este texto** — volta só esse texto para como estava (o resto do projeto não muda);
- **Recriar este texto** — para um texto excluído depois: ele volta no mesmo capítulo (ou num
  capítulo novo com o mesmo nome, se o capítulo também sumiu);
- **Restaurar projeto inteiro** — volta tudo: capítulos, cenas, notas e textos. As pastas
  `manuscrito/` e `notas/` atuais vão antes para a [Lixeira](#9-lixeira) e a situação atual fica
  guardada no histórico;
- **Excluir esta versão** — a lixeirinha, com confirmação.

---

## 9. Lixeira

Na Tália **nada é apagado de verdade** quando você exclui: cenas, capítulos, notas e anexos vão
para a **Lixeira**, que fica dentro da pasta do projeto (`.talia/lixeira/`). Abra pelo rodapé
da barra lateral.

Cada item mostra o nome, o tipo (por exemplo "Cena de "Capítulo 2"", "Capítulo com 3 cenas",
"Personagem", "Anexo"), a data em que foi excluído e o começo do texto.

- **Restaurar** — põe de volta no lugar. Se o capítulo de uma cena também foi excluído, ela volta
  num capítulo novo com o mesmo nome. Se já existe algo com o mesmo nome de arquivo, o restaurado
  ganha um sufixo (`-2`).
- **Apagar de vez** — a lixeirinha do item, com confirmação. Não dá para desfazer.
- **Esvaziar lixeira** — apaga de vez tudo o que está lá.

### Cópias de segurança na Lixeira

Além do que você excluiu, a Lixeira guarda **cópias de segurança** feitas pelo app. Elas aparecem
com o ícone de relógio e o texto "Cópia de segurança", com o começo do texto (ou, numa pasta, quantos
textos e anexos ela tem). Podem ser:

| Nome na Lixeira                                                                  | De onde veio                                                                                                    |
| -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `manuscrito/ antes de voltar para "…"` e `notas/ antes de voltar para "…"`       | Você restaurou o projeto inteiro pelo histórico                                                                 |
| `"Título" — versão deste computador antes de mesclar (conferir)` (ou `do Drive`) | A sincronização mesclou edições dos dois computadores e algum parágrafo de um dos lados pode ter ficado de fora |
| `caminho/arquivo — versão do Drive (conflito)`                                   | O mesmo arquivo mudou nos dois computadores e ficou a versão deste                                              |
| `caminho/arquivo (excluído em outro computador)`                                 | O arquivo foi excluído no outro computador                                                                      |
| `"Título" — editado fora do app antes de sincronizar`                            | Você editou o arquivo `.md` em outro programa e, na mesma sincronização, chegou uma versão nova daquele texto   |
| `project.json do Drive (com problema)`                                           | A estrutura do projeto que estava no Drive veio corrompida; ficou a deste computador                            |

**Restaurar** uma cópia de segurança **não substitui nada** do projeto: tudo volta como coisa nova,
para você comparar e ficar com o que quiser.

- O texto de uma cena que ainda existe volta como uma cena nova **logo abaixo dela**, com
  "(cópia de segurança)" no nome. O de uma nota volta como nota nova do mesmo tipo.
- Um texto que não existe mais no projeto vai para o capítulo **Recuperados da Lixeira**, no fim do
  manuscrito.
- A pasta `manuscrito/` de antes de voltar para uma versão vira um capítulo novo para cada capítulo
  que havia nela, com "(recuperado)" no nome. As cenas entram em ordem alfabética, porque a ordem
  antiga não fica guardada na cópia: para ter o projeto exatamente como era, use o
  [Histórico](#8-histórico-de-versões), que guarda uma versão antes de cada volta.
- A pasta `notas/` devolve as notas, cada uma no seu tipo.
- Imagens, áudios, vídeos e documentos voltam para os anexos.

Arquivos técnicos do app (como `project.json` ou o estado do editor) não voltam pela Lixeira: uma
cópia só com eles não tem o botão Restaurar, e numa pasta eles ficam na Lixeira depois de
restaurar o resto. Se precisar de um deles, abra a pasta `.talia/lixeira/` do projeto no
gerenciador de arquivos (no Windows, ative "Itens ocultos" para ver `.talia`). Veja também
[Conflitos de sincronização](#a-sincronização-avisou-que-um-arquivo-foi-alterado-aqui-e-em-outro-computador).

> A Lixeira fica só neste computador: ela **não é sincronizada** com o Drive.

---

## 10. Configurações

Abra pelo rodapé da barra lateral (ou pela engrenagem da tela inicial). A aba **Exportação** só
aparece com um projeto aberto. O app volta na última aba usada. A Diagramação não fica aqui: tem
item próprio na barra lateral, abaixo de **Mapa**.

### 10.1 Geral

- **Tema:** Sistema (segue o modo claro/escuro do computador), Claro ou Escuro.
- **Minimapa:**
  - **Mostrar minimapa nos textos** — liga ou desliga;
  - **Posição** — clique num dos 8 quadradinhos em volta de "Página";
  - **Incluir menções automáticas** — se o minimapa também liga os textos em que o nome de uma
    nota aparece, mesmo sem `[[link]]`.

Essas preferências valem para todos os projetos e ficam guardadas neste computador.

### 10.2 Exportação

Gera o livro em outros formatos. À direita aparece uma **prévia** que muda conforme as opções.

**Formatos:**

| Formato      | Para quê                                                                                                              |
| ------------ | --------------------------------------------------------------------------------------------------------------------- |
| **Word**     | `.docx` para revisar, enviar a editoras, agentes literários e concursos                                               |
| **PDF**      | Abre a janela de impressão do sistema; escolha **Salvar como PDF** (no Windows também serve "Microsoft Print to PDF") |
| **E-book**   | `.epub` (EPUB 3) para Kindle (via "Enviar para Kindle"), Kobo, Apple Livros e celular                                 |
| **Markdown** | Um arquivo `.md` com o livro todo, formatação simples                                                                 |
| **Texto**    | Um arquivo `.txt`, só o texto                                                                                         |

**Livro:** título (vem do projeto, mas pode ser outro só na exportação) e **autor** (fica
guardado no projeto e também aparece na Diagramação).

**Aparência** (Word e PDF):

- **Livro** — fonte com serifa, recuo na primeira linha do parágrafo, texto justificado, cada
  capítulo numa página nova, número de página no rodapé. **Página:** 14 × 21 cm, A5 ou A4.
- **Manuscrito padrão** — o formato de originais para editoras: Times New Roman 12, espaço
  duplo, margens de 2,5 cm, página A4, alinhado à esquerda e cabeçalho
  "Sobrenome / TÍTULO / página" (o sobrenome é a última palavra do nome do autor).

No E-book, a página e a fonte são ajustadas pelo aparelho de leitura.

**Incluir:**

- **Folha de rosto** — página com título e autor;
- **Sumário** — no Word é um campo que o Word preenche (veja a
  [pergunta sobre o Word](#o-word-pergunta-se-quero-atualizar-os-campos)); no PDF e no EPUB é
  uma lista de capítulos com links;
- **"Capítulo 1" antes do título** — numeração dos capítulos;
- **Título de cada cena** — sem isso, as cenas de um capítulo são separadas por `* * *`;
- **Imagens** — as imagens anexadas no texto.

**Capítulos:** marque quais entram (**Todos** / **Nenhum**). Capítulos novos entram marcados.
Embaixo aparecem quantos capítulos e palavras vão sair. O botão **Exportar** pergunta onde salvar
o arquivo (exceto no PDF, que abre a janela de impressão).

O que muda na exportação: os `[[links]]` viram texto comum, o **destaque (marca-texto) sai**, e
anexos que não são imagem ficam de fora. As escolhas desta aba ficam guardadas por projeto.

**Com o projeto gráfico feito** (na Diagramação): o **PDF** no estilo Livro usa a diagramação do
miolo (tamanho, fonte, margens, cabeçalhos, capitular, ornamento) em vez do tamanho escolhido
aqui, com créditos, dedicatória, epígrafe, agradecimentos e colofão. O **EPUB** usa o mesmo
projeto gráfico, adaptado à tela: a **fonte vai embutida** no arquivo, a abertura de capítulo
(rótulo, número — por extenso ou romano, como escolhido —, título e afundamento), a capitular, a
primeira linha em versalete e o ornamento entre cenas são os mesmos; entram a **capa** (a capa
oficial do e-book, a que aparece na estante do leitor), os créditos (com ISBN e ficha), a
dedicatória, a epígrafe, os agradecimentos e o colofão. Com ISBN, ele vira o identificador do
e-book; a editora entra nos dados do arquivo. O que é do papel (tamanho da página, margens,
cabeço, número de página, corpo em pt) fica com o leitor de e-book. A prévia desta aba mostra o
miolo com a diagramação.

### 10.3 Sincronização (Google Drive)

A sincronização mantém o mesmo projeto em dois ou mais computadores, usando o **seu** Google
Drive. Ela só existe no app desktop.

**Como funciona, em resumo:**

- cada projeto sincronizado vira uma pasta `Tália/<nome do projeto>` no seu Drive;
- a Tália usa a permissão `drive.file`: **só enxerga as pastas e arquivos que ela mesma
  criou** no seu Drive, nada mais;
- o app sincroniza **ao abrir** o projeto, **ao fechar** (ou trocar de projeto, ou fechar a
  janela), **de tempos em tempos** (a cada 5, 15 ou 30 minutos, ou "Só quando eu pedir") e quando
  você clica em **Sincronizar agora**;
- o ícone de nuvem no alto do texto mostra o estado (sincronizando, último horário ou erro);
  clique nele para abrir esta aba.

#### Passo 1 — Credenciais do Google (uma vez só)

A Tália ainda não vem com credenciais próprias, então você precisa criar um "ID do cliente
OAuth" grátis no Google Cloud. Faça isso uma vez; depois serve para todos os seus computadores.

1. Entre em <https://console.cloud.google.com> com sua conta Google e **crie um projeto** (por
   exemplo, "Tália").
2. Vá em **APIs e serviços → Biblioteca**, procure **Google Drive API** e clique em **Ativar**.
3. Vá em **APIs e serviços → Tela de consentimento OAuth** (em algumas contas aparece como
   **Google Auth Platform**):
   - tipo de usuário **Externo**;
   - preencha o nome do app (por exemplo, "Tália") e o seu e-mail;
   - em **Público-alvo** / **Usuários de teste**, adicione as contas Google que vão usar o app
     (a sua, pelo menos).
4. Vá em **Credenciais → Criar credenciais → ID do cliente OAuth**:
   - tipo de aplicativo: **App para computador** (em inglês, "Desktop app");
   - copie o **ID do cliente** (termina em `.apps.googleusercontent.com`) e a **Chave secreta do
     cliente**.
5. Na Tália: **Configurações → Sincronização**, cole os dois campos e clique em **Salvar**.

> Enquanto o app estiver no modo "Teste" no Google Cloud, o Google pede para você entrar de novo
> **a cada 7 dias**. Isso é normal; basta conectar a conta outra vez. Para trocar as credenciais
> depois, use o link **Credenciais** nesta aba.

#### Passo 2 — Conectar a conta

Clique em **Conectar conta Google**. O navegador abre a página de login do Google; escolha a
conta, autorize e volte à Tália quando a página disser "Pronto!". (Se o Google avisar que o
app não foi verificado, é porque as credenciais são suas e estão em modo de teste: clique em
"Continuar".) O login espera até 5 minutos.

A conta conectada vale para o app todo e fica guardada **só neste computador**. **Desconectar**
remove a conta daqui e cancela a autorização no Google.

#### Passo 3 — Ligar a sincronização do projeto

Com um projeto aberto, ligue **Sincronizar este projeto**. O app cria a pasta no Drive e faz a
primeira sincronização. A partir daí aparecem a frequência (5, 15, 30 minutos ou "Só quando eu
pedir"), o horário da última sincronização e o botão **Sincronizar agora**.

Desligar a chave para de sincronizar este projeto (nada é apagado nem aqui nem no Drive).

> Renomear o projeto renomeia também a pasta no Drive, na sincronização seguinte. O app continua
> usando a mesma pasta (ela é reconhecida pelo projeto, não pelo nome).

#### Baixar um projeto do Drive em outro computador

1. Instale a Tália no outro computador, faça o [Passo 1](#passo-1--credenciais-do-google-uma-vez-só)
   (cole as mesmas credenciais) e o [Passo 2](#passo-2--conectar-a-conta) com a mesma conta.
2. Na **tela inicial**, em **No Google Drive**, clique em **Ver projetos no Drive**.
3. Clique em **Baixar** ao lado do projeto e escolha onde criar a pasta. O projeto é baixado,
   aberto e já fica com a sincronização ligada.

#### O que acontece quando os dois computadores mudam a mesma coisa

- **O mesmo texto editado nos dois computadores:** as duas edições são **mescladas**, como num
  documento compartilhado. Se alguma palavra de um dos lados não aparecer no resultado (por
  exemplo, um lado dividiu o parágrafo que o outro editou), a versão inteira daquele lado vai para
  a [Lixeira](#cópias-de-segurança-na-lixeira) como cópia de segurança, e o app avisa.
- **Capítulos, cenas e notas criados, renomeados, movidos ou excluídos dos dois lados:** as
  mudanças são juntadas. Se os dois lados mudaram o nome ou a posição da mesma cena, vale o deste
  computador. Uma cena cujo capítulo foi excluído do outro lado vai para o primeiro capítulo (ou
  para um capítulo novo, "Recuperados"), para não sumir. Se os dois computadores criaram textos
  com o mesmo nome, um deles ganha um sufixo no nome do arquivo (`-2`).
- **Outros arquivos** (anexos, projeto gráfico) alterados dos dois lados: fica o deste
  computador, e o do Drive vai para a Lixeira.
- **Excluído num computador e alterado no outro:** fica o alterado — vale também para uma cena ou
  nota excluída de um lado e editada do outro.
- **Excluído no outro computador:** aqui ele vai para a Lixeira, em vez de sumir. No Drive, o que
  você exclui vai para a lixeira do Drive (recuperável por 30 dias).

O histórico de versões também é sincronizado. A Lixeira e o estado da sincronização
(`.talia/sync.json`) ficam só em cada computador.

### 10.4 Diagramação

A **Diagramação** (na barra lateral, abaixo de Mapa) faz o **projeto gráfico** do livro impresso: capa, quarta capa, lombada,
orelhas e miolo, com uma prévia ao vivo. Tudo é gravado sozinho em `.talia/livro.json`
(sincronizado com o Drive); as imagens ficam em `anexos/`. Se não entender algum termo, veja o
[glossário](#glossário-de-termos-editoriais) no fim desta seção.

#### Prévia

No alto da prévia:

- **Livro 3D** — o livro montado; **arraste para girar**. Os botões Capa, Lombada e Quarta capa
  viram o livro para aquele lado; **Girar** faz ele rodar sozinho;
- **Capa aberta** — a capa inteira como vai para a gráfica: (orelha), quarta capa, lombada,
  capa, (orelha), com a borda de sangria de 3 mm e marquinhas das dobras;
- **Miolo paginado** — o livro inteiro paginado de verdade, em páginas duplas (verso à esquerda,
  frente à direita): folha de rosto, créditos, sumário, aberturas de capítulo, cabeços, números de
  página e imagens anexadas, com o projeto gráfico atual. Use as setas, a barra ou **Ir para o
  capítulo…**; o contador mostra as páginas à vista e o total. Cada ajuste no Miolo refaz a
  paginação na hora. As imagens também entram no livro 3D da tela inicial, na prévia da Exportação
  e nos arquivos exportados.

#### Aba Capa

- **Título** — vem do nome do projeto (para mudar, renomeie o projeto);
- **Subtítulo** e **Autor** (o autor fica guardado no projeto);
- **Imagem da capa** — escolha uma imagem dos anexos ou use **Escolher imagem…** para escolher um
  arquivo do computador (ele é copiado para `anexos/`). Use uma imagem grande, de pelo menos
  1800 × 2700 pixels, para a impressão sair nítida;
- **Escurecer a imagem** (0 a 80%) — para o título aparecer sobre a foto;
- cores: uma amostra da capa mostra o resultado na hora, e seis **combinações prontas** (Noite,
  Vinho, Floresta, Areia, Névoa, Carvão) trocam as quatro cores de uma vez. Cada cor também pode
  ser escolhida à parte, clicando na bolinha: **Fundo**, **Degradê** (segunda cor, de cima para
  baixo; o × volta à cor única), **Texto** e **Destaque** (o fio entre título e subtítulo, a frase
  da quarta capa, o autor na lombada);
- **Fonte do título:** Garamond (clássica), Literata (leitura), Fraunces (marcante) ou Figtree
  (sem serifa);
- **Posição do título:** Em cima, No meio ou Embaixo.

#### Aba Quarta capa

- **Frase de destaque** — uma linha no alto, para chamar a atenção;
- **Sinopse** — o texto principal (entre 100 e 200 palavras costuma caber bem). Com orelhas, ela
  também vai na orelha da frente ("Sobre o livro");
- **Sobre o autor** — vai embaixo da sinopse, ou na orelha de trás quando há orelhas;
- **Imagem de fundo da quarta capa**;
- **Código de barras do ISBN** — um retângulo branco no canto de baixo. Com o **ISBN** preenchido
  (aqui ou em Miolo → Créditos e ISBN; vale ISBN-10 ou 13, com ou sem hífens), o app desenha o
  código de barras EAN-13 de verdade, com o número em cima e embaixo. Sem ISBN, fica só o espaço
  reservado (e a verificação avisa).

> Enquanto a sinopse estiver vazia, a quarta capa mostra um texto de exemplo apagado
> ("Escreva a sinopse do livro…"). **Preencha a sinopse antes de gerar o PDF da capa**, porque
> esse texto também sai no arquivo.

#### Aba Lombada e orelhas

- **Papel do miolo** — Branco (offset 75–90 g) ou Creme (pólen 80 g). O papel muda a espessura;
- **Número de páginas** — em branco, o app **conta as páginas do miolo paginado** com o projeto
  gráfico atual (enquanto conta, usa uma estimativa pelo número de palavras) e recalcula sozinho
  quando o texto ou a diagramação mudam. Digite um número só se a gráfica pedir outro; o app avisa
  se ele for muito diferente do miolo;
- o app mostra a **largura da lombada** (páginas × espessura do papel + 1 mm da capa) e o tamanho
  da **capa aberta** com sangria. Lombadas com menos de 6 mm são finas demais para ter texto;
- **Orelhas** e a **largura de cada orelha** (40 a 120 mm; padrão 80 mm).

O texto da lombada é impresso de cima para baixo, com o nome do autor antes do título, como pede a norma ABNT NBR 12225. Textos longos diminuem até caber.

No alto do painel ficam as quatro abas (**Capa**, **Quarta capa**, **Lombada e orelhas**,
**Miolo**), em blocos com ícone. Em cada aba, os ajustes vêm em cartões com título e uma descrição
curta; clique no título do cartão para recolher ou abrir. Os números têm − e + dos lados e a
unidade ao lado (mm, pt, em, %…); dá para digitar o valor também.

#### Aba Miolo

- **Tamanho do livro:** 14 × 21 cm (o mais comum), 16 × 23 cm, A5 (14,8 × 21 cm) ou A4;
- **Fonte do texto**, **Corpo** (tamanho da letra, em pontos) e **Entrelinha** (em múltiplos do
  corpo: 1,45 = 45% a mais que o tamanho da letra);
- margens, em milímetros: **de cima**, **de baixo**, **medianiz** (a margem do lado da costura)
  e **de fora**. As margens são espelhadas entre as páginas da esquerda e da direita;
- **Ornamento entre cenas** (opcional) — ❦, ✦, ⁂, \* \* \*, ~ ou ◆ no lugar do separador de
  cena, ou **Sem**: a quebra de cena vira só uma linha em branco (o parágrafo seguinte começa sem
  recuo);
- **Capítulo sempre começa na página da direita**.

**Texto** (os controles que as editoras usam na composição):

- **Alinhamento** — justificado (o padrão dos livros) ou à esquerda;
- **Recuo do parágrafo** (em "em", a largura da letra M; 0 = sem recuo) e **Espaço entre
  parágrafos** (0 no romance; use um pouco em livros técnicos e de não ficção);
- **Viúvas e órfãs** — quantas linhas de um parágrafo, no mínimo, ficam sozinhas no pé ou no alto
  da página;
- **Espaço do ornamento** — o respiro antes e depois do separador de cena;
- **Divisão silábica** — hifenização no fim da linha (deixa o justificado mais uniforme).

**Abertura de capítulo:**

- **Rótulo** ("Capítulo", "Parte", ou vazio) e **Número**: 1, 2, 3 — I, II, III — um, dois, três —
  ou sem número;
- **Afundamento** — o espaço em branco antes do título, em % da altura da página;
- **Tamanho do título** e **Título do capítulo** em caixa normal, CAIXA ALTA ou versalete;
- **Capitular** — sem, de 2 ou de 3 linhas; **Primeira linha em versalete**.

**Página:**

- **Número da página (fólio)** — embaixo no canto de fora (padrão), embaixo no meio, em cima no
  canto de fora, ou sem número;
- **Cabeço (título corrente)** — autor nas páginas pares e título nas ímpares (padrão editorial
  brasileiro), título nas duas, ou sem cabeço.

**Modelos** (no alto da aba Miolo) — **Clássico** (Garamond justificado, capitular e versalete, o
padrão), **Moderno** (alinhado à esquerda, títulos grandes, espaço entre parágrafos), **Poesia**
(margens largas, títulos em versalete) e **Infantil** (letra grande, capitular de 3 linhas). Cada
um troca de uma vez fonte, corpo, entrelinha, margens, texto, abertura de capítulo e página; o
formato, o papel e os textos abaixo ficam. Depois, tudo continua editável (o modelo marcado some
quando algo muda: vira "Personalizado").

**Desfazer e refazer** — os botões ↶ ↷ no alto da prévia, ou **Ctrl+Z** e **Ctrl+Shift+Z** (ou
Ctrl+Y), desfazem qualquer mudança da diagramação (capa, quarta capa, lombada, miolo, modelo,
"Voltar ao padrão"). Mudanças seguidas no mesmo campo contam como uma. Dentro de um campo de
texto, o atalho desfaz a digitação do próprio campo.

Grupos de **páginas do livro** (fechados até serem preenchidos; vazio = a página não entra):

- **Créditos e ISBN** — **Edição** (ex.: "1ª edição, 2026"), **Editora ou selo**, **ISBN** (o app
  confere o dígito verificador) e **Ficha catalográfica (CIP)**, colada como o bibliotecário enviou.
  Tudo sai no verso da folha de rosto, junto do "© ano autor"; a ficha sai num quadro, no pé da
  página;
- **Dedicatória e epígrafe** — cada uma numa página própria, depois dos créditos: a dedicatória em
  itálico, alinhada à direita; a epígrafe com o **autor** em versalete embaixo;
- **Agradecimentos e colofão** — os agradecimentos abrem uma página depois do último capítulo; o
  **colofão** (opcional) vai na última página, com a fonte, o corpo/entrelinha e o papel do livro
  (ex.: "Este livro foi composto em Garamond, corpo 11,5/16,7, e impresso em papel pólen 80 g").

Essas páginas entram no PDF do miolo, no miolo paginado, na contagem de páginas (e na lombada). Se
o pré-texto tiver um número ímpar de páginas, o app põe uma em branco para o 1º capítulo cair na
direita.

**Voltar ao padrão** restaura o desenho do miolo (os textos acima, o papel e o número de páginas
ficam). Folha de rosto, créditos, dedicatória, epígrafe, sumário, colofão e páginas de abertura de
capítulo e dos agradecimentos ficam sem cabeço nem número.

#### Verificação para a gráfica

Acima dos botões de arquivo, uma linha mostra **Pronto para a gráfica** ou quantos **problemas** e
**dicas** existem. Clicando, abre a lista, e cada item tem um link para a aba onde se corrige:

- **imagens** da capa, quarta capa ou lombada abaixo de 200 dpi no tamanho de impressão (com o
  tamanho mínimo em pixels) e imagens do miolo que ficariam borradas;
- **margem interna** pequena para o número de páginas (o texto some na dobra) e margens abaixo de
  10 mm (o corte pode pegar o texto ou o número da página);
- **corpo** menor que 9 pt e **entrelinha** apertada;
- **linhas viúvas e órfãs** liberadas;
- **lombada** fina demais para ter texto (ou para uma lombada pronta), número de páginas informado
  diferente do miolo e total que não é múltiplo de 4 (a gráfica completa o caderno com páginas em
  branco);
- **ISBN** inválido, ou código de barras ligado sem ISBN;
- falta do **autor** na capa e da **sinopse** na quarta capa.

#### Arquivos para a gráfica e as lojas

- **PDF do miolo** — abre a janela de impressão com o livro paginado (folha de rosto, página de
  créditos com "© ano autor — Todos os direitos reservados", sumário e capítulos). Escolha
  **Salvar como PDF** e, nas margens, **Nenhuma** ou **Padrão**;
- **PDF da capa aberta** — a capa inteira a 300 dpi, com 3 mm de sangria. Na impressão, escolha
  **Salvar como PDF** e margens **Nenhuma**;
- **Capa para e-book (PNG)** — só a capa da frente, com 1600 pixels de largura (o tamanho que as
  lojas de e-book pedem). Também entra sozinha no EPUB exportado.

**Limites conhecidos do PDF** (vêm do motor de impressão do navegador interno): só o primeiro
capítulo tem garantia de começar numa página da direita, e o cabeçalho pode aparecer também na
página de abertura de capítulo. Confira o PDF antes de mandar para a gráfica.

#### Glossário de termos editoriais

| Termo                                           | O que é                                                                                                                                              |
| ----------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Capa** (1ª capa)                              | A frente do livro, com título, subtítulo e autor                                                                                                     |
| **Quarta capa**                                 | A parte de trás do livro, com sinopse, frase de destaque e código de barras. (A "2ª" e a "3ª capa" são o verso da capa e da quarta capa, por dentro) |
| **Lombada**                                     | A "costa" do livro, que aparece na estante. A largura depende do número de páginas e do papel. Pela ABNT NBR 12225, o texto corre de cima para baixo |
| **Orelhas**                                     | Abas da capa dobradas para dentro. A da frente costuma falar do livro; a de trás, do autor                                                           |
| **Capa aberta**                                 | A capa inteira "planificada": quarta capa + lombada + capa (+ orelhas), como a gráfica imprime                                                       |
| **Sangria**                                     | Uma faixa a mais (aqui, 3 mm) em volta da arte, que a gráfica corta. Serve para não sobrar filete branco na borda                                    |
| **Miolo**                                       | O conjunto das páginas internas do livro (todo o conteúdo, sem a capa)                                                                               |
| **Formato**                                     | O tamanho do livro fechado, por exemplo 14 × 21 cm                                                                                                   |
| **Mancha** (mancha gráfica)                     | A área da página ocupada pelo texto, dentro das margens                                                                                              |
| **Medianiz**                                    | A margem do lado da costura (margem interna). Costuma ser maior, porque parte dela some na encadernação                                              |
| **Margem externa** ("de fora")                  | A margem do lado oposto à costura                                                                                                                    |
| **Página ímpar / direita** e **par / esquerda** | No livro aberto, a página da direita é ímpar (1, 3, 5…) e a da esquerda é par. Capítulos costumam abrir na ímpar                                     |
| **Corpo**                                       | O tamanho da letra, em pontos (pt). Livros de ficção costumam usar entre 10,5 e 12 pt                                                                |
| **Entrelinha**                                  | O espaço entre as linhas. Aqui é um múltiplo do corpo                                                                                                |
| **Capitular**                                   | Letra inicial grande que ocupa duas ou mais linhas no começo do capítulo                                                                             |
| **Versalete**                                   | Letras com forma de maiúscula e altura de minúscula, usadas na primeira linha do capítulo                                                            |
| **Cabeço** (título corrente)                    | O texto pequeno no alto das páginas, com o título do livro ou o nome do autor                                                                        |
| **Fólio**                                       | O número da página                                                                                                                                   |
| **Ornamento** (vinheta)                         | Símbolo que separa duas partes de um capítulo (❦, ⁂, \* \* \*)                                                                                       |
| **Folha de rosto**                              | A página do começo com título e autor                                                                                                                |
| **Página de créditos**                          | O verso da folha de rosto, com o © e "Todos os direitos reservados" (e, num livro publicado, a ficha catalográfica e o ISBN)                         |
| **Sumário**                                     | A lista dos capítulos com as páginas, no começo do livro (não confundir com "índice", que é a lista de assuntos no fim)                              |
| **Offset** e **pólen**                          | Tipos de papel. Offset é branco; pólen é creme, mais confortável para leitura longa e um pouco mais grosso                                           |
| **Gramatura** (g)                               | O "peso" do papel, em gramas por metro quadrado. Quanto maior, mais grosso                                                                           |
| **ISBN**                                        | O número que identifica o livro no mundo. O código de barras da quarta capa é feito a partir dele                                                    |
| **dpi**                                         | Pontos por polegada: a resolução da imagem. Para impressão, use 300 dpi                                                                              |
| **Manuscrito padrão**                           | Formato de original para enviar a editoras e concursos: Times New Roman 12, espaço duplo, margens largas                                             |
| **E-book / EPUB**                               | Livro digital. O EPUB é o formato aberto aceito por Kobo, Apple Livros e pelo "Enviar para Kindle"                                                   |

---

## 11. Atalhos de teclado

| Atalho                               | O que faz                                                  |
| ------------------------------------ | ---------------------------------------------------------- |
| **Ctrl + \\**                        | Esconde ou mostra a barra lateral                          |
| **Ctrl + Shift + F**                 | Abre a busca no projeto                                    |
| **Esc** (na busca)                   | Fecha a busca                                              |
| **Enter** (na busca)                 | Abre o primeiro resultado                                  |
| **Ctrl + B**                         | Negrito                                                    |
| **Ctrl + I**                         | Itálico                                                    |
| **Ctrl + Shift + S**                 | Tachado                                                    |
| **Ctrl + Shift + H**                 | Marca-texto                                                |
| **Ctrl + Alt + 1 / 2 / 3**           | Título 1 / 2 / 3                                           |
| **Ctrl + Alt + 0**                   | Parágrafo comum (Texto)                                    |
| **Ctrl + Shift + 8**                 | Lista                                                      |
| **Ctrl + Shift + 7**                 | Lista numerada                                             |
| **Ctrl + Shift + B**                 | Citação                                                    |
| **Shift + Enter**                    | Quebra de linha dentro do mesmo parágrafo                  |
| **Ctrl + Z**                         | Desfazer                                                   |
| **Ctrl + Shift + Z** ou **Ctrl + Y** | Refazer                                                    |
| **Ctrl + X / C / V**                 | Recortar / copiar / colar (colar uma imagem cria um anexo) |
| **`[[`**                             | Começa um link e mostra as sugestões (↑ ↓, Enter ou Tab)   |
| **Ctrl + clique** num link ou menção | Abre o texto ligado (ou cria a nota, se não existe)        |
| **Botão direito** num trecho         | Menu de ações rápidas                                      |
| **Shift + botão direito**            | Menu do sistema (corretor ortográfico)                     |
| **Enter** / **Esc** ao renomear      | Confirma / cancela                                         |
| **Setas** na barra do minimapa       | Mudam o minimapa de posição                                |

No Mac, troque **Ctrl** por **⌘** e **Alt** por **⌥ (Option)**.

---

## 12. Perguntas frequentes e solução de problemas

### Onde meus textos ficam guardados?

Na pasta do projeto que você escolheu ao criar. Cada cena é um arquivo `.md` em
`manuscrito/<capítulo>/`, e cada nota em `notas/<tipo>/`. Você pode abrir esses arquivos em
qualquer editor de texto (e até no Obsidian). Para fazer um backup, basta copiar a pasta inteira
— **inclusive a pasta escondida `.talia`**, que guarda a ordem dos capítulos, o histórico e a
lixeira. As preferências do app (tema, minimapa, projetos recentes, a conta Google) ficam no
computador, fora da pasta do projeto.

### O PowerShell diz que "a execução de scripts foi desabilitada"

O Windows vem bloqueando scripts do PowerShell, e o comando `pnpm` é um script (`pnpm.ps1`).
Escolha uma das saídas:

- liberar só para o seu usuário (recomendado para quem programa), uma vez:
  `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`;
- ou usar `pnpm.cmd` no lugar de `pnpm` (`pnpm.cmd install`, `pnpm.cmd tauri dev`);
- para rodar o script de instalação sem mudar nada:
  `powershell -ExecutionPolicy Bypass -File .\setup-windows.ps1`.

### O que é o "modo de desenvolvimento"?

`pnpm tauri dev` abre o app compilado na hora, a partir do código, e recarrega a interface a cada
mudança. É o modo para testar. A primeira vez demora porque compila a parte em Rust. Ele usa os
mesmos projetos (pastas) que o app instalado, então cuidado ao testar com o seu livro de verdade:
faça uma cópia da pasta antes. `pnpm dev` (sem `tauri`) abre só a
[prévia no navegador](#14-prévia-no-navegador), que guarda projetos à parte.

### O Word pergunta se quero "atualizar os campos"

Responda **Sim**. O sumário do arquivo Word é um campo que o próprio Word monta com os números de
página. Se você disser "Não", o sumário fica vazio; para preencher depois, clique com o botão
direito sobre ele e escolha **Atualizar campo**.

### Como gero o PDF?

Em **Configurações → Exportação**, escolha **PDF** e clique em **Exportar PDF**. Abre a janela de
impressão do sistema: em "Destino" (ou "Impressora"), escolha **Salvar como PDF** (no Windows
também serve **Microsoft Print to PDF**) e salve. Para o PDF da gráfica, use a aba
**Diagramação → PDF do miolo** e **PDF da capa aberta**, com margens **Nenhuma**.

### A sincronização avisou que um arquivo foi alterado "aqui e em outro computador"

Isso acontece quando o mesmo arquivo mudou nos dois computadores entre uma sincronização e outra.
Nada foi perdido: a Tália manteve (ou mesclou) a versão deste computador e guardou a outra na
**Lixeira**, como [cópia de segurança](#cópias-de-segurança-na-lixeira). Clique em **Restaurar**
nela: a outra versão aparece como uma cena nova logo abaixo do texto, para você comparar e copiar o
trecho que faltou. Para evitar conflitos, deixe o app sincronizar antes de
trocar de computador (fechar o projeto ou a janela já sincroniza).

### O Google pede para entrar de novo / "A autorização do Google expirou"

Com credenciais em modo "Teste" no Google Cloud, a autorização vale 7 dias. Vá em
**Configurações → Sincronização** e clique em **Conectar conta Google** de novo.

### "O Google recusou (invalid_client)" ou "O Google recusou o login"

O ID do cliente ou a chave secreta estão errados, ou a sua conta não está na lista de
**Usuários de teste** da tela de consentimento. Confira o
[Passo 1](#passo-1--credenciais-do-google-uma-vez-só) e use o link **Credenciais** para corrigir.

### Apareceu uma cena "(versão externa)"

O arquivo daquele texto foi alterado por outro programa enquanto ele estava aberto e com edições
na Tália. Para não perder nada, o app guardou a versão de fora como um texto novo, logo abaixo.
Compare, junte o que quiser e exclua a cópia.

### Excluí um capítulo sem querer

Abra a **Lixeira** e clique em **Restaurar**. Se você já esvaziou a lixeira, tente o
**Histórico de versões**: escolha uma versão anterior e use **Recriar este texto** em cada cena,
ou **Restaurar projeto inteiro**.

### O app não fecha e diz "Não foi possível salvar as últimas alterações"

A pasta do projeto ficou inacessível (pen drive removido, pasta de rede desconectada, falta de
permissão). Resolva o acesso e tente fechar de novo. O app não fecha enquanto não conseguir
gravar, para você não perder texto.

### Movi a pasta do projeto e ela sumiu da lista

A lista de recentes guarda o caminho antigo. Use **Abrir projeto existente** e escolha a pasta no
lugar novo; se quiser, tire a entrada antiga da lista com o **×**.

## Mapa-múndi

**Mapa**, na barra lateral, abre o mapa do planeta inteiro do projeto, em projeção
equirretangular (rios, reinos e estradas atravessam a linha de 180° sem emenda), os polos têm mar
congelado e o painel mostra as coordenadas (latitude e longitude) sob o mouse. O relevo é gerado sobre a esfera, então os continentes têm
o mesmo tamanho real no equador e perto dos polos (no globo não ficam esticados), e, para que tudo
apareça inteiro no mapa plano, o planeta é girado para que a borda de 180° caia num oceano e não
há terra nas latitudes muito altas (onde o plano deforma). No mapa plano, como em todo mapa-múndi desse tipo, o que
fica perto dos polos aparece esticado na horizontal, e a sobra acima e abaixo mostra só uma faixa com o nome do polo; para ver os polos sem deformação, use a vista **Polos**. Na primeira vez, escolha o **tipo de
mundo** (**Como a Terra**, o padrão, Continentes, Arquipélago ou Pangeia), o **tamanho do planeta** (igual à Terra, 40.075 km de volta no equador, ou maior: 1,5×, 2× ou 3×; nunca menor), quanto é **terra** (29% como na Terra), quantos **estados** e
**cidades**, se há **terras nos polos**, e clique em **Gerar mapa**. Em **Como a Terra**, o app sorteia continentes com a cara dos daqui: um grande bloco no norte com penínsulas ao sul (como a Eurásia), um largo que cruza o equador (como a África), um par ligado de norte a sul do outro lado (como as Américas), um menor no sul (como a Austrália), arquipélagos, mais terra no hemisfério norte, terras até perto de 75° N, um continente gelado no polo sul e mar com uma ilha grande no norte (como a Groenlândia); a forma muda a cada mapa. Em Continentes, o app cria de
3 a 6 continentes separados por oceano, cada um com penínsulas, golfos e serras junto às bordas
(como os Andes); com terras nos polos, há um continente gelado no polo sul e uma terra grande com
ilhas no norte (no mapa plano, como em todo mapa-múndi, elas aparecem esticadas; no globo, no
tamanho real). O app cria continentes com relevo, clima e **biomas**
(desertos, savanas, florestas, taiga, tundra, geleiras, pântanos, montanhas), **rios** que
descem até o mar, **estados** com fronteiras a partir das capitais, **cidades** (com nomes
inventados) e **estradas** entre elas.

- **Zoom e tela cheia:** o zoom aparece em % no canto (100% = o planeta inteiro, sem rolagem). Em
  100% o mapa todo cabe na área, e a sobra (o planeta é duas vezes mais largo que alto) é pintada
  como continuação do mar polar, sem faixas vazias; não dá para afastar além disso, e ao aproximar
  o mapa para nas bordas (não rola sem fim). Logo depois de o mapa ficar pronto, o planeta
  inteiro é redesenhado em alta resolução em segundo plano (com textura do terreno, copas nas matas
  e costas e lagos de contorno liso) e passa a valer em todas as vistas, em qualquer zoom comum.
  Bem de perto, além dessa resolução, o trecho visível é refeito na resolução da tela e trocado de
  uma vez quando fica pronto (sem blocos aparecendo aos poucos); no **Globo**, ao parar de girar. O botão de mapa inteiro volta a 100%. **Tela cheia**,
  no alto, põe o mapa (plano ou globo) na tela toda do computador; **Esc** ou **Sair da tela
  cheia** volta.
- **Clima de verdade:** a temperatura cai do equador aos polos e com a altitude, e a chuva é
  trazida pelos ventos de cada faixa de latitude (alísios, ventos de oeste, ventos polares): chove
  muito nas encostas voltadas para o vento e pouco atrás das serras e no interior dos continentes.
  Os biomas saem da combinação de temperatura e chuva, então desertos, savanas, florestas, taiga e
  tundra aparecem onde fariam sentido.
- **Culturas:** o mundo tem de 4 a 12 povos, cada um com um jeito de viver (Navegante, Montanhês,
  Ribeirinho, Lacustre, Nômade, Caçador, Genérico) que define por onde ele se espalha, e um
  "sotaque" de nomes (Lusitana, Nórdica, Élfica, Desértica, Eslava, Latina, Celta). Cidades e
  reinos têm nomes inventados no sotaque do povo do lugar (cadeias de Markov). O estilo
  **Culturas** pinta o território de cada povo, e a legenda lista os povos. No **Editar povoado**,
  a Cultura vem preenchida com o povo do lugar, e o mouse sobre o mapa mostra o povo.
- **Época:** no alto do painel (e ao gerar um mundo novo) escolha **Fantasia** ou **Real** (como o
  mundo de hoje). No Real o mapa vira um atlas moderno (mar claro, autoestradas vermelhas, letras
  sem serifa), os governos viram República, Federação, União, Estado… (convertidos sozinhos ao
  trocar), as estradas viram Autoestrada A1, rodovias numeradas e estradas vicinais, as cidades
  têm milhões de habitantes, e os marcadores viram o que seriam hoje (cachoeira vira usina
  hidrelétrica, farol vira porto de contêineres, ruínas viram sítio arqueológico; capitais ganham
  aeroporto e universidade). O mundo também muda: o **clima** fica 1,2 °C mais quente (mais perto
  dos polos), as cidades viram manchas de **Área urbana** cercadas de **Lavouras**, a
  **população do mundo** no painel passa de centenas de milhões a bilhões, e a prévia e a vista
  de rua mostram prédios de concreto de até 12 andares, com laje. O relevo e as cidades gravados
  não mudam: voltar à Fantasia devolve tudo. Trocar de época entra no Desfazer.
- **Configurar mundo:** o botão no painel abre a janela do clima do planeta (arraste pelo título).
  Escolha a temperatura média no **Equador**, no **Polo Norte** e no **Polo Sul** e a
  **Precipitação** (100% = como na Terra). A temperatura cai do equador até cada polo, devagar nos
  trópicos e depressa nas latitudes médias, e mais 6,5 °C a cada quilômetro de altitude. O globo
  ao lado mostra as faixas de temperatura, a linha do equador em vermelho e o meridiano central;
  as setas à direita são os **ventos** de cada faixa de 30° (clique para girar 45°, Shift+clique
  para o outro lado; **Restaurar ventos** volta aos da Terra: alísios, ventos de oeste e polares).
  O vento traz a chuva do mar, então mudar a direção muda onde ficam desertos e florestas.
  **Predefinições** (Terra, Era do gelo, Estufa, Árido, Úmido) preenchem tudo de uma vez. Com
  **aplicar alterações automaticamente**, o mapa se refaz ao soltar o controle; senão, use
  **Atualizar mundo**. A mudança entra no Desfazer e fica gravada no mapa. O mouse sobre o mapa
  mostra também a temperatura média do lugar.
- **Rios e lagos:** a chuva que sobra depois da evaporação (que é maior no calor) escorre pelo
  maior declive do relevo e vai se juntando; onde a vazão é grande nasce um rio, que engrossa rio
  abaixo e faz meandros nas planícies. Depressões no terreno enchem e viram **lagos**, até o nível
  em que transbordam: o rio de saída começa na margem. Num lago em lugar quente e seco, que perde
  mais água por evaporação do que recebe, a água não transborda: ele vira um **lago salgado** (sem
  saída, de cor mais clara). Lagos têm nome no idioma do povo em volta, e o rio termina na margem
  do mar ou do lago, sem desenho por cima da água. Na prévia do povoado, o rio desce para o mar
  quando ele está naquele lado e se funde à água, sem contorno na foz.
- **Províncias:** cada reino se divide em províncias a partir da capital e das cidades mais
  afastadas umas das outras; o nome segue a forma de governo (Condado, Província, Marca, Baronato,
  Distrito, Diocese, Ulus, Cantão). A camada **Províncias** mostra as divisas pontilhadas e, de
  perto, os nomes; o painel do reino lista as províncias (clique para abrir a sede).
- **Religiões:** cada povo tem a sua crença (folclórica: xamanismo, animismo, culto aos
  ancestrais, politeísmo); algumas religiões organizadas nascem em capitais e se espalham (mais
  depressa dentro do próprio reino), e há pequenos cultos em volta de uma cidade. O estilo
  **Religiões** pinta onde cada uma predomina, com a legenda (tipo, forma e divindade).
- **Marcadores:** vulcões, fontes termais, cachoeiras (onde o rio cai de um degrau alto), minas,
  ruínas, faróis, estalagens nas estradas, cavernas, bosques sagrados e campos de batalha nas
  fronteiras, cada um com nome e uma pequena lenda (passe o mouse sobre o ícone). A camada
  **Marcadores** liga e desliga os ícones; os nomes aparecem bem de perto. Para pôr um marcador seu,
  use a ferramenta **Marcador** (ou **Pôr marcador** na aba Legendas) e clique no mapa: abre a
  janela **Editar marcador**, com nome, tipo, ícone (os dos tipos e outros, como castelo,
  dragão, caveira, tesouro) e lenda. Clicar em qualquer marcador abre essa janela, e com a
  ferramenta **Mover** dá para arrastá-lo. Editar ou mover um marcador gerado pelo mapa o torna
  seu (o gerado some e fica a cópia); **Tirar do mapa** esconde um gerado, e **Excluir** apaga um
  seu. Tudo entra no Desfazer. Províncias, religiões e
  marcadores saem do mapa e se refazem sozinhos quando ele muda.
- **Economia:** cada cidade tem uma **vocação** (o caminho da sua economia) tirada do lugar: terra
  boa e rio dão agricultura, campos dão pecuária, a costa dá pesca e comércio, serras e minas dão
  mineração, matas dão madeira, cidades grandes e capitais dão indústria e serviços, e praias
  quentes, picos nevados, termas, parques e ruínas dão turismo (na fantasia, peregrinação). A
  vocação é o setor em que a cidade mais se destaca no mundo, então há caminhos diferentes. No
  **Editar povoado**, a seção **Economia** mostra os principais setores, o que a cidade produz, a
  riqueza (de 1 a 5 estrelas), a renda por pessoa e o PIB, e deixa escolher outra vocação (fica
  na ficha, campo `vocacao`). A ficha do estado tem a aba **Economia**: vocação, PIB, renda por
  pessoa, setores, principais produtos e cidades por vocação (o estado soma as cidades e o
  campo). O estilo **Economia** pinta cada estado pela vocação, com a legenda na aba Legendas.
  Na fantasia os valores são em moedas; no mundo Real, em dólares. Há **estados ricos e pobres**: a riqueza
  vem do acesso ao mar, da terra fértil, do clima (desertos e gelo pesam), das estradas, das
  minas e de uma parte de história fixa de cada estado, e multiplica a renda das cidades e do
  campo. A aba Economia do estado mostra se ele é **rico**, **médio** ou **pobre**, a posição em
  renda por pessoa e o desenvolvimento, e deixa escolher a **riqueza** e a **vocação** do estado
  (campos `riqueza` e `vocacao` da ficha). O estilo **Riqueza** pinta os estados de verde (ricos),
  amarelo (médios) e vermelho (pobres). Na fantasia, os estados são **reinos** e as cidades,
  **povoados** ("Editar povoado"); no mundo Real, o tipo do lugar vira **Estado** e a janela,
  "Editar cidade".
- **Reinos:** cada reino tem uma **forma de governo** (Reino, Império, Principado, Ducado,
  República, Teocracia, Canato, Liga), sorteada pelo tamanho e pelo povo e trocável no painel do
  reino; os textos mostram o nome completo ("Reino de Faeris").
- **Cidades:** o tipo vem do lugar (Porto, Lacustre, Montanha, Fluvial, Nômade, Caça, Genérico) e
  os elementos vêm da população: cidades grandes quase sempre têm muralha e cidadela; templo e
  favela aparecem com o tamanho.
- **Tela do mapa:** os controles ficam sobre o mapa, em vidro escuro: ferramentas num trilho à
  esquerda (só ícones; o nome aparece ao passar o mouse, e **›** mostra os nomes), a vista
  (Plano, Globo, Polos) no alto, tela cheia e **Painel** no canto direito, zoom e escala embaixo
  à direita, e o que está sob o mouse embaixo à esquerda. O painel tem as abas Mundo, Rotas,
  Lugares e Legendas; em Mundo, os estilos vêm em **Natureza** e **Sociedade** e as camadas são
  interruptores. Em **Vistas salvas**, dê um nome e clique em **Salvar vista** para guardar o
  estilo e as camadas de agora; um clique no nome volta a eles (× apaga). As vistas ficam no
  mapa e vão junto no sync. Em telas estreitas, o painel abre como uma folha por cima do mapa.
- **Plano, Globo, Polos ou Atlas:** o botão no alto do mapa alterna entre o mapa plano, o **globo**, o **Atlas** (veja abaixo) e os **Polos** (os dois polos vistos de cima, do polo até 30°, sem a deformação do plano, com paralelos, meridianos e o círculo polar; passe o mouse para ver a coordenada e clique para ir ao ponto no mapa plano). O globo é desenhado
  na placa de vídeo (gira sem atraso). Arraste para girar, a roda do mouse (ou **+**/**−**)
  aproxima e **⟳** faz o planeta girar sozinho; nomes de reinos e cidades aparecem no lado
  visível, com luz, atmosfera e as linhas de latitude e longitude. Clicar numa cidade abre o
  **Editar povoado**; num reino, seleciona o reino. As ferramentas de edição ficam no modo Plano.
- **No globo:** o relevo é iluminado de verdade, o mar brilha com o sol, há **nuvens** (☁, andam
  devagar e somem ao aproximar) e atmosfera; **☾ Dia e noite** deixa o sol parado no planeta, com o
  lado escuro e as **luzes das cidades** acesas (mais fortes nas maiores); **◎** mostra o equador,
  os trópicos e os círculos polares com nome. Aparecem também os ícones dos marcadores (com nome de
  perto), as formações e os lagos. **Ir até…** procura cidade, reino, formação, lago ou marcador e
  gira o globo até lá; clique duplo aproxima no ponto; **⤓** exporta a imagem do globo. Dá para
  **editar no globo**: com Terreno, Cidade ou Marcador ativos, clique e arraste para usar a
  ferramenta (Shift + arrastar ou o botão direito giram o planeta). Embaixo há uma **escala** em
  km que acompanha o zoom. Os nomes dos reinos seguem o território em arco, os dos rios correm ao
  longo do curso, e formações e lagos aparecem conforme a importância (os maiores de longe, os
  menores ao aproximar). Perto dos polos, o globo usa uma imagem própria do polo, nítida e sem
  esticar. Na tela de toque, **dois dedos** aproximam (pinça) e giram o globo, sem pintar sem
  querer.
- **Navegar:** roda do mouse aproxima suavemente (no ponto do mouse), arrastar move e, ao soltar
  com velocidade, o mapa continua deslizando; na tela de toque, **pinça** com dois dedos aproxima.
  **+**, **−** e o botão de mapa inteiro ficam no canto (com animação). Embaixo à esquerda aparece
  o bioma, o estado e a altitude do ponto sob o mouse.
- **Nomes por zoom:** sem zoom (o mapa como abre, e o globo inteiro), só os **nomes dos estados**
  aparecem. Aproximando:
  1. Primeiro, as capitais, as grandes formações (cordilheiras, desertos, golfos), os lagos
     grandes e as rotas.
  2. Depois, as outras cidades, os ícones dos marcadores, os rios, as províncias, ilhas e
     penínsulas.
  3. Bem de perto, todos os nomes, inclusive os detalhes do litoral, as estradas e os nomes dos
     marcadores.

  As imagens exportadas e o Atlas continuam com todos os nomes.
- **Ir até…** (no alto, à direita, no mapa plano) procura cidade, reino, formação, lago ou marcador
  e voa até lá. Ao aproximar, aparece um **minimapa** com o retângulo da área vista: clique ou
  arraste nele para ir a outro ponto.
- **Atlas:** a quarta vista mostra o planeta inteiro numa projeção de atlas — **Robinson** (o
  meio-termo clássico), **Equal Earth** (áreas em proporção certa) ou **Mollweide** (elipse de
  áreas iguais) —, sem os polos esticados do plano, com nomes, camadas e grade. A roda aproxima,
  arrastar move e clicar abre o ponto no mapa plano.
- **Medir (régua):** com a ferramenta **Medir**, clique para marcar pontos. Aparece a distância
  pelo caminho mais curto sobre o planeta, a **área** (com três pontos ou mais) e o **tempo de
  viagem** (a pé, a cavalo, de carroça e navio a vela; na época atual, a pé, de carro, de navio e de
  avião). Backspace desfaz o último ponto e Esc limpa.
- **Cartografia de atlas:** nomes de reinos seguem a forma do território em arco; os maiores rios
  têm nome escrito ao longo do curso (de perto) e se abrem em **deltas** na foz; no Relevo, as
  serras ganham **pictogramas de montanha** (com neve nas mais altas) e o mar mostra
  **isóbatas** (linhas de profundidade). De perto aparecem dunas nos desertos, fendas nas geleiras,
  copas na floresta e espuma na costa. A camada **Grade** mostra latitude e longitude com números
  nas bordas.
- Depois de editar o terreno ou gerar, clima, rios e fronteiras se refazem **em segundo plano**
  (aviso "Refazendo…" no alto); o mapa continua respondendo enquanto isso.
- **Estilo:** **Satélite** (o padrão: cores naturais, como uma foto do espaço, com neve, gelo marinho nos polos e sombra das serras), **Relevo**, **Altitude** (terra em faixas de altitude e mar em azuis pela profundidade), **Temperatura** (média em °C, do roxo gelado ao vermelho) e **Chuva** (do seco ao muito úmido), com legenda no canto; e **Político** (estados em cores
  chapadas, como num atlas), **Culturas**, **Religiões**, **Economia** ou **Riqueza**. **Formações geográficas:** o mapa acha e batiza, no idioma do povo do lugar, cordilheiras,
  planaltos, mesetas, geleiras, desertos (dizendo a causa: subtropical, sombra de chuva, costeiro,
  continental ou polar), ilhas, arquipélagos, penínsulas, cabos, falésias, istmos, baías, golfos,
  estreitos, fiordes e deltas; os nomes aparecem conforme o zoom e, ao passar o mouse, aparece
  como a formação surgiu. Os vulcões ficam onde a geologia os põe: em serras junto à costa com mar
  fundo ao lado (arcos, como os Andes) ou em ilhas isoladas no oceano (pontos quentes, como o
  Havaí). Os marcadores usam ícones simples em traço branco sobre um disco na cor da categoria (natureza, história, economia); um ícone escolhido à mão continua como emoji. Os rios têm margem, água e brilho no meio dos maiores. **Camadas** liga e desliga rios,
  estradas, fronteiras, a cor dos estados, províncias, cidades, marcadores, formações e nomes.
- **Trocar nomes:** tudo o que o mapa batiza (formações, rios, lagos, províncias e religiões)
  pode ganhar outro nome em **Lugares › Nomes do mapa** (com busca e um botão para ir até o
  lugar), ou clicando no nome direto no mapa plano ou no globo: abre uma caixa de texto ali
  mesmo (Enter salva, Esc cancela). Apagar o nome volta ao gerado. Cidades e reinos se renomeiam
  na ficha deles.
- **Ferramentas** (à esquerda): **Mover** (arrasta o mapa; clique numa cidade, num estado ou num
  marcador para editar; arraste uma cidade ou um marcador para mudá-lo de lugar), **Terreno**,
  **Cidade** (clique em terra para criar uma), **Marcador** e **Rota**. **Desfazer** e **Refazer**
  (Ctrl+Z, Ctrl+Shift+Z) voltam até 30 passos.
- **Planeta inteiro e textura** (no painel do Terreno): **Mar sobe**, **Mar desce**, **Erosão**
  (envelhece todo o relevo), **Mais detalhe** e **Suavizar** agem no mapa todo (e entram no
  Desfazer); **Textura do terreno** vai de lisa a forte e vale para o plano e o globo.
- **Editar terreno:** a ferramenta **Terreno** abre a paleta de pincéis: **Terra** (cria terra no
  mar), **Mar** (afunda a terra: abre baías e estreitos e separa um continente ao meio),
  **Montanha** (serras com picos irregulares), **Neve** (picos acima da linha da neve, com gelo
  no topo), **Lago** (cava uma bacia fechada que enche de água até transbordar), **Elevar**,
  **Rebaixar**, **Suavizar**, **Vulcão** (cone com cratera; no mar vira ilha vulcânica), **Ilha** (ilha de contorno irregular), **Rugosidade** (morros e vales miúdos), **Erosão** (desgasta encostas e cava vales por onde a água escorre) e **Aplainar** (nivela pela altura onde o traço começou), com
  **Tamanho** e **Força**. Ao soltar, o mapa se reorganiza sozinho: rios mudam de curso, lagos
  enchem, neve e biomas acompanham a altitude, fronteiras, estradas e províncias se refazem, e
  cidades (e centros de povos) que ficaram no mar vão para a terra mais perto; se não houver
  terra por perto, a cidade sai do mapa.
- **Mapa e Mundo são a mesma coisa:** cada estado do mapa é um lugar no Mundo (tipo **Reino**) e
  cada cidade também (tipo **Cidade** ou **Capital**, com **Fica em** apontando para o reino). Ao
  gerar o mapa, os lugares aparecem sozinhos em Mundo → Lugares; um lugar que já existia com o
  mesmo nome é aproveitado. Renomear num lado renomeia no outro (e atualiza os `[[links]]`);
  apagar o lugar no Mundo tira a cidade ou o estado do mapa; excluir no mapa manda o lugar para a
  lixeira se ele nunca foi mexido (com texto, imagem ou campos seus, ele fica no Mundo).
  **Lugares fora do mapa**, no painel, lista os lugares do Mundo que ainda não estão no mapa:
  **Pôr no mapa** e um clique em terra o colocam como cidade.
- **Editar povoado:** clicar numa cidade abre a janela **Editar povoado** sobre o mapa (arraste
  pelo título; **−** minimiza, **×** fecha). Ela mostra o reino, o **brasão** do lugar, o
  **Nome**, o **Grupo** (Metrópole, Cidade, Vila, Aldeia, Povoado — acompanha a população, a não
  ser que você escolha), o **Tipo** (Genérico, Porto, Fluvial, Lacustre, Montanha, Fronteira,
  Nômade), a **Cultura**, a **População**, a **Temperatura** e a **Elevação** (tiradas do mapa), os
  **Elementos** (Capital, Porto, Muralhas, Cidadela, Praça, Templo, Favela; clique para ligar ou
  desligar — Capital cria ou desfaz o reino), **Etiquetas** e a **Prévia do povoado**: o mapa da
  cidade, que muda com a população e os elementos (muralha com torres, cidadela, praça, templo,
  casebres do lado de fora). O botão de recarregar no título sorteia outro desenho. Tudo fica na
  ficha do lugar; a prévia é fiel ao mapa-múndi — o mar ou lago fica do lado em que está no mapa, o rio corre
  na mesma direção, as estradas saem para onde vão as da região, e o chão e as árvores seguem o
  bioma. As construções também seguem o lugar e o tipo de povoado: casas de telha e sobrados no
  clima temperado, adobe com terraços e casas de pátio no deserto, cabanas redondas de palha nos
  trópicos, madeira escura e casas compridas na taiga, telhados com neve no frio extremo, pedra e
  ardósia na montanha, tendas e iurtas para nômades e cabanas de caçadores; o templo muda junto
  (cúpula, torre ou cabana grande), e os portos ganham cais, barcos e armazéns. O estilo aparece
  escrito embaixo da prévia, com o número de
  construções. A densidade segue a população: um povoado de 80 pessoas tem meia dúzia de casas, e
  uma cidade grande ocupa mais chão, aperta as casas no miolo e sobe sobrados de até 5 andares. No
  mundo **Real** a cidade é moderna: ruas em grade, prédios de concreto com casas nos bairros e
  arranha-céus no centro das metrópoles (só os nômades seguem em tendas). **Gerar outra** mantém essa geografia e só redistribui casas, ruas e lavouras. Ela é o mesmo **Mapa da região** da ficha (com a vista de rua), aberto por
  **Ver na ficha** ou **Abrir ficha**. Na ficha de uma cidade ou de um estado do mapa-múndi, os
  campos **População** e **Clima** vêm do mapa e não se digitam: a população é a do povoado (ou,
  no estado, a soma das cidades com a gente do campo), e o clima diz o tipo (tropical, temperado,
  frio…; árido, seco, úmido), a temperatura média e o bioma que domina. Para mudar a população de
  uma cidade, use o Editar povoado. Na ficha aparece **Ver no mapa-múndi**, que volta ao mapa
  com a cidade no centro.
- **Estado selecionado:** mude o nome e a cor; o painel mostra quanto das terras ele ocupa,
  quantas cidades tem e a capital. Clicar num estado também abre a **ficha do estado** sobre o
  mapa (arraste pelo título): bandeira, forma de governo, capital e se tem litoral; em **Visão
  geral**, habitantes, área em km², densidade, províncias, temperatura média (mínima e máxima),
  ponto mais alto, rios e lagos, quanto da gente vive nas cidades, barras de paisagens (biomas),
  povos e religiões, os vizinhos e as províncias (clique para ir até eles) e os lugares notáveis
  (lagos e marcadores); em **Cidades**, a lista das cidades com província e população (a capital
  primeiro; clique para abrir o Editar povoado). **Abrir ficha** abre o lugar do estado no Mundo.
- **Abas do painel:** o painel lateral abre na aba **Mundo** (números, época, estilo, camadas,
  Configurar mundo, exportar e gerar). As outras abas, no alto do painel, são **Rotas**,
  **Lugares** (lugares do Mundo que ainda não estão no mapa, com o número deles na aba) e
  **Legendas** (culturas, religiões, marcadores e biomas). O que estiver
  selecionado no mapa (estado, rota, estrada) aparece no topo de qualquer aba.
- **Recolher:** a seta no alto das ferramentas deixa só os ícones, e **Esconder opções** (no
  canto direito) tira o painel lateral para o mapa ocupar a tela; **Opções** traz de volta. O app
  lembra a escolha.
- **Estradas de verdade:** as estradas geradas seguem o terreno como na engenharia: evitam rampas
  fortes (contornam as encostas), serras altas, pântanos e geleiras, preferem os vales ao lado dos
  rios, aproveitam as estradas que já existem e cruzam rios por **pontes** (desenhadas no mapa ao
  aproximar), escolhendo onde o rio é mais estreito. Rodovias e estradas geradas têm nome
  automático (ex.: "Rodovia Beena–Orumbeor", escrito ao longo dela quando o mapa está aproximado);
  clique numa para ver o nome, o tipo e o comprimento. Mudar o nome ou o tipo a transforma numa
  rota sua.
- **Rotas:** o mapa gera sozinho três tipos de caminho: **rodovias principais** (faixa amarela
  com bordas, entre as capitais de reinos vizinhos), **estradas** (traço contínuo, de cada cidade
  até a capital do seu reino) e **trilhas** (pontilhado, de povoados ao vizinho mais perto). Para
  traçar uma rota sua — uma rodovia como a Castelo Branco, uma estrada de romeiros, uma trilha na
  serra ou uma **rota marítima** —, use a ferramenta **Rota** (ou **Traçar rota**, no painel):
  clique para marcar os pontos de passagem (perto de uma cidade, o ponto encaixa nela);
  **Enter**, duplo clique ou **Concluir** termina, **Backspace** desfaz o último ponto e **Esc**
  cancela. Entre os pontos a rota segue o terreno, desviando de montanhas e água (a marítima vai
  reta; ela é escolhida sozinha se a rota começa ou termina no mar). Selecione a rota (clicando
  nela ou na lista **Rotas** do painel) para dar o **nome**, que aparece escrito ao longo dela,
  escolher o **tipo** e ver o comprimento em km; **Excluir rota** apaga.
- **Gerar outro mundo** (no painel) substitui o mapa inteiro; dá para desfazer. Enquanto o novo
  mundo é calculado, uma tela de carregamento cobre o mapa (em todas as vistas), sem misturar
  marcações do mundo antigo.
- **Nitidez:** o planeta inteiro fica em alta resolução em todas as vistas (plano, globo, polos,
  Atlas e exportação), inclusive enquanto você pinta: só o trecho do pincel é refeito. Bem de
  perto, o trecho visível ganha ainda mais detalhe quando a vista para.
- **Exportar imagem** abre uma janela para escolher a **região** (planeta inteiro ou só a área
  visível), o **tamanho** (de pequeno a enorme, com o total de pixels) e as **camadas** (nomes,
  fronteiras, rotas, cidades, marcadores, grade, rosa dos ventos e escala) e salva como PNG.
- **Detalhes:** o tamanho do marcador da cidade acompanha a população, portos ganham uma âncora,
  e os nomes desviam uns dos outros (e dos nomes dos reinos). No canto há uma **escala** em km
  (cada célula vale 1°, cerca de 111 km no equador) e a **rosa dos ventos**. Com Elevar/Rebaixar/Suavizar, um
  círculo mostra o tamanho do pincel (o círculo de dentro é a parte de força total); o controle
  **Borda** vai de suave a dura, e ao passar o mouse aparece a altura antes e depois
  ("Pincel: −844 m → −188 m"); enquanto pinta, o relevo e a costa mudam na hora, e rios,
  biomas e fronteiras se refazem ao soltar. **Esc** cancela o "Pôr no mapa", fecha a janela da
  cidade ou volta à ferramenta Mover.

O mapa fica em `.talia/mapa-mundi.json` e vai junto no sync. A imagem nítida já pronta de cada
estilo fica guardada em `.talia/cache/` (só neste computador), então reabrir o mapa não espera
assar de novo. O **Desfazer** do mapa (↶ ↷, Ctrl+Z, Ctrl+Shift+Z ou Ctrl+Y) cobre pintura,
cidades, reinos, povos, nomes trocados (inclusive o nome da ficha ligada) e vistas salvas.
