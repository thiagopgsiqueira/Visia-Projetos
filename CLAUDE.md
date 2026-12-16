# AGENTS.md — Visia-Projetos

Localizador dos projetos (PDFs) da obra 260 Santa Catarina guardados no OneDrive do Thiago.
O app não guarda nenhum projeto no repositório: ele lê a pasta do OneDrive com o login Microsoft do próprio
Thiago, encontra o arquivo e abre o PDF dentro do próprio app (visualizador PDF.js). Peças, componentes e o
cronograma de cada módulo vêm do app de produção Visia (Apps Script), só leitura.

## 1. Stack

- HTML + CSS + JavaScript puro, sem build, sem framework. Abre direto do GitHub Pages.
- Login: OAuth 2.0 código + PKCE, contas pessoais Microsoft (`/consumers`), escopo `Files.Read offline_access`.
- Dados do OneDrive: Microsoft Graph v1.0 (`/me/drive`), lidos no navegador do Thiago.
- Peças e cronograma: Apps Script do app de produção, ações `produtos`, `listar_pecas` e `abastecimento` por JSONP (só leitura).
- Visualizador de PDF: PDF.js 3.11.174, build legado (vendor/pdfjs, Apache-2.0), em `js/visor.js`.
- Esquadrias: o caderno de esquadrias (PDF) é lido no aparelho com o mesmo PDF.js (`js/esquadrias.js`, texto + posição).
- Ambientes: índice `_SINCRONIZACAO/ambientes.json` gerado FORA do app por `tools/ambientes.js` (Node + o mesmo PDF.js),
  lido pelo app com `js/ambientes.js` (validação, texto e busca).
- Leitor: html5-qrcode 2.3.8 (vendor/), Code 128 + Code 39 + QR, mesmo ajuste do leitor do app de produção.
- QR: qrcode-generator 1.4.4 (vendor/). Code 39: implementação própria em `js/etiquetas.js`.
- PWA: `manifest.json` + `sw.js` (rede primeiro; nunca guarda chamadas ao Graph, ao login nem ao Apps Script).

## 2. Arquitetura e regras duras

- **Nenhum dado de projeto no repositório.** Nome de arquivo, lista de módulos, imagem de prancha ou
  link do OneDrive não entram em commit. O repositório é público (GitHub Pages gratuito).
- Fonte única: a pasta `Documentos/3. Engenharia/Visia/05 - Projetos/Santa Catarina`.
  Existe uma cópia antiga em `3. Engenharia/...` na raiz do OneDrive: o app a ignora.
- Pasta extra (`PASTAS_EXTRA` no config): `05 - Projetos/BOOK DE ESQUADRIAS/260 - PENITENCIARIAS DE SANTA CATARINA`.
  Entra na lista com o caminho começando em `BOOK DE ESQUADRIAS/`; todo PDF dali é do tipo `ESQ` (caderno de esquadrias).
  Se a pasta não existir, o app segue sem esquadrias. Revisão velha vai para `_OBSOLETOS` (ignorada).
- Pastas ignoradas: `_SINCRONIZACAO`, `Claude outputs`, `_OBSOLETOS`, qualquer pasta que comece com `_`.
  Única exceção: o app lê o arquivo `_SINCRONIZACAO/ambientes.json` (`INDICE_AMBIENTES` no config), nada mais dali.
- Classificação só pelo nome do arquivo e das pastas (`js/parser.js`). Nada de status do Autodoc.
- Revisão: a maior revisão do mesmo código é a ÚLTIMA; as outras ficam no relógio de cada prancha (histórico)
  e no filtro "Atual + antigas". Empate de revisão (ex.: `_00` e `_R00`): vence o arquivo modificado por último.
- Ordem das pranchas no módulo: Arquitetônico (3D), Hidrossanitário, Elétrico, ESQUADRIAS, depois o resto (`TIPOS[].ordem`;
  ESQ = 3,5). Decisão do Thiago em 09/12/2026.
- Tela do módulo: pranchas do módulo (com o bloco de esquadrias em 4º), documentos do raio (inclui o caderno que cobre
  o raio), e por último os componentes (fechados; abrem sozinhos quando o módulo foi aberto pela leitura de uma peça).
- Esquadrias por módulo (decisões de 09/12/2026):
  - Saem das tabelas do caderno atual: "2.3/2.4 Tabela de Portas/Janelas de Aço por Módulo" (colunas lado a lado ou
    empilhadas) e "Tabela de Esquadria por módulo" (Raio 01). Linhas antes do 1º código de módulo de uma coluna = do raio.
  - Valem para o módulo pelo código, em QUALQUER obra (o caderno é de outra obra; "esquadrias são iguais em qualquer obra").
  - No módulo: "Instalar na fábrica" / "Instalar na obra"; código, descrição (do carimbo do detalhe), vão e quantidade.
    Tocar abre SÓ as páginas do detalhe daquela esquadria (`VP_VISOR.abrir(d, {faixa: [primeira, última], titulo})`),
    nunca o caderno inteiro; no visor, "Caderno inteiro" abre o resto na mesma página (decisão do Thiago em 09/12/2026).
  - Detalhe = bloco de páginas seguidas: começa na página com o código grande no carimbo e vai até a página antes
    do próximo código (as seguintes repetem o código pequeno ou não trazem código). Código pode ter sufixo
    (`PF120-e1`, `PF130-T2`): conta como código próprio nas tabelas e no detalhe.
  - O que está nos totais do raio (2.1/2.2) e em nenhum módulo vira "Do raio NN, sem módulo no caderno" (recolhido).
    Cabeçalho "RAIO 02, 03, 04 E 05" vale para os quatro raios. Página sem "RAIO nn" (implantação) fica fora.
  - Cada caderno é lido uma vez no aparelho e o resultado fica em `vp_esq` (`{id: {m: data do arquivo, ind}}`);
    lê de novo quando o arquivo muda no OneDrive ou quando `VP_ESQ.VERSAO` muda. O PDF fica no cache `vp-pdfs`.
  - Selo ESQ no cartão do módulo; filtro Documento "Com esquadrias" / "Sem esquadrias no caderno"; busca pelo código
    da esquadria (código → caderno no detalhe + módulos que usam).
- Nome dos ambientes (decisões de 10/12/2026):
  - Fonte: a planta de acabamentos (página com "LEGENDA DE PAREDES") da maior revisão do arquitetônico de cada módulo.
    Nome = texto na MESMA fonte do cabeçalho "LEGENDA DE PAREDES", ACIMA dele, em linha isolada (nota tem várias linhas),
    até 4 palavras, sem rótulos da legenda. Repetido na mesma planta vira quantidade (`BOX ×2`).
  - O nome é o da planta, sem tradução: "encontro íntimo" no projeto é `APART. ÍNTIMO`. A busca é por palavra, sem acento,
    pelo começo da palavra, aceitando 1 letra errada em palavra de 5+ letras; fica só com os nomes de melhor nota.
  - O app NÃO lê os PDFs do arquitetônico para isso (seriam ~95 MB no celular): lê só o índice (~9 KB), gerado por
    `node tools/ambientes.js <pastas ARQ> --base ambientes.json --saida ambientes.json` e gravado em `_SINCRONIZACAO`
    pela rotina de segunda quando entra arquitetônico novo (aprovado pelo Thiago em 10/12/2026). O índice fica só no
    OneDrive; nunca no repositório.
  - Formato: `{versao: 1, gerado_em, modulos: {"XX-1-01": {amb: [["SALA DE TESTE", 1], ["BOX", 2]], arq: "<arquivo lido>"}}}`.
    Versão diferente de `VP_AMB.VERSAO` é recusada.
  - Guardado em `vp_amb` (`{id, m: data do arquivo, ind}`); baixa de novo só quando o arquivo muda no OneDrive.
    Se a lista veio pela reserva `children` (que pula pastas `_`), o app pergunta pelo caminho.
  - Cartão do módulo: ambientes embaixo do código, sem "Circulação" quando há outro. Cabeçalho do módulo: todos, com
    quantidade, "Circulação" no fim. Módulos: filtro Ambiente (nome exato, `~termo` vindo da busca, "Sem nome").
    Busca: grupo AMBIENTES (resumo "Ver todos na lista de módulos" + até 6 módulos) e bloco Ambientes na tela de busca.
  - Módulo sem arquitetônico na pasta fica sem nome; não inventar nome.
- Busca pelo raio (decisão de 16/12/2026): o nome da pasta do raio ("RAIO 11 - COZINHA, PANIFICAÇÃO E LAVANDERIA")
  é pesquisável do mesmo jeito que o ambiente (por palavra, sem acento, 1 letra errada) e também "raio 11"; "raios" lista
  todos. Grupo RAIOS nas sugestões e bloco Raios na tela de busca: raio com módulos → Módulos filtrado no raio
  (`#/modulos?raio=NN&doc=&sit=&amb=`); só com pranchas → `#/docs?raio=NN`; pasta de raio vazia aparece com
  "Pasta vazia: nenhum projeto deste raio foi baixado do Autodoc" (não clicável), nunca "Nada encontrado".
  As pastas vazias vêm de `pastasRaio` da lista do Graph (nomes de pasta que começam com "RAIO"), guardado em `vp_onedrive`.
- Cronograma (`abastecimento`): "na linha" = `data_entrada ≤ hoje ≤ data_saida` (sem saída: só no dia da
  entrada), hoje no fuso do aparelho. DESTAQUE só para quem ENTRA hoje (selo verde) ou SAI hoje (selo laranja):
  primeiro nos cartões e no bloco "Hoje na produção" da Visão geral. Os outros da linha levam só o selo discreto
  "na linha até dd/mm" e um link "N módulos na linha" (decisão do Thiago em 09/12/2026: 24 destacados era ruído).
- Só dados reais na tela: números da Visão geral, "Atualizações recentes" (data do arquivo no OneDrive) e
  histórico de revisões saem do OneDrive e do cadastro. Nada inventado.
- Navegação: menu lateral no PC (recolhível, guardado em `vp_menu_curto`), menu estreito que abre por cima no
  tablet (700–1079 px), barra embaixo no celular (Início, Projetos, Módulos, Documentos, Mais).
- Filtros são listas com seta (`<select data-f="grupo.campo">`), guardados no aparelho (`vp_fm`, `vp_fd`).
  Tabelas de esquadrias lidas ficam em `vp_esq` e o índice de ambientes em `vp_amb` (apagados em "Apagar tudo deste aparelho").
  Favoritos (`vp_favs`), últimos abertos (`vp_recentes`) e pesquisas recentes (`vp_buscas`) também ficam só no aparelho.
- Uma prancha pode valer para vários módulos: pasta "MI-1-02 - MI-1-34", piso "MI-1-05-06-07-08…".
- Documento sem módulo no nome fica em "do raio" (dentro de cada módulo do raio) ou em "Geral".
- Componentes do módulo = peças do cadastro (`produtos[].pecas` → `listar_pecas`). Um módulo pode ter
  mais de um produto (ex.: `CI-2-08 - P1`): todos entram.
- Tokens ficam no `localStorage` do aparelho. Todo texto vindo de fora passa por `esc()` antes do HTML.
- Abrir arquivo = visualizador do app (`VP_VISOR.abrir`). O PDF é baixado pelo Graph com o login do Thiago
  (`@microsoft.graph.downloadUrl` temporário; reserva `/content` com o token) e uma cópia fica só no Cache
  Storage do aparelho (`vp-pdfs`), apagável em Configurações. Nunca no repositório.
- O botão "OneDrive" usa o `webUrl` do Graph (link de dono). Nunca criar link de compartilhamento.
- Pré-visualização (segurar 0,4 s, olho ou botão direito): folha grande (90% da tela no celular, janela
  centralizada no PC), miniatura de 1600 px pedida quando o dedo encosta, zoom, arrastar para baixo fecha,
  voltar do celular fecha só a prévia; "Abrir a prancha inteira" troca a prévia pelo visualizador no histórico.
  Sem navegação anterior/próxima dentro da prévia (o Thiago recusou em 09/12/2026).
- Visualizador: troca de revisão (mesmo código), girar, tela cheia, informações com histórico e comparação lado
  a lado de duas revisões (zoom e rolagem sincronizados; no celular em pé, uma em cima da outra).

## 3. O que NÃO fazer

- Não usar proxy de CORS de terceiros (corsproxy.io, allorigins etc.).
- Não escrever nada no Apps Script do app de produção (nenhuma ação de escrita é chamada).
- Não escrever, mover nem apagar nada no OneDrive pelo app (escopo é só leitura). O índice de ambientes é escrito
  só fora do app (rotina de segunda / `tools/ambientes.js`).
- Não publicar miniaturas, catálogo ou fixture com nomes reais. Teste com dado real roda só fora do repositório.
- Não trocar a etiqueta de peça: ela é a mesma do app de produção (100 × 50 mm, Code 39 do serial/OP).

## 4. Contratos

### Rotas (hash)
| Rota | Tela |
|---|---|
| `#/` | Visão geral: números, em execução hoje, últimos abertos, atualizações, favoritos, sincronização |
| `#/projetos` | raios do projeto: módulos, pranchas, hoje, documentos do raio |
| `#/modulos?raio=&doc=&sit=&ordem=&amb=` | cartões de módulo com filtros (o link aplica e limpa o endereço); `amb` = nome exato, `~termo` ou `semnome` |
| `#/docs?raio=&escopo=&cat=&rev=&ordem=&q=` | todos os documentos por categoria (colunas no PC) |
| `#/revisoes` | atualizações recentes e documentos com mais de uma revisão |
| `#/favoritos` | módulos favoritos |
| `#/mais` | atalhos do celular (revisões, favoritos, leitor, etiquetas, configurações) |
| `#/m/{MODULO}` | módulo (ex.: `#/m/MI-1-05`): pranchas, esquadrias (4º bloco), documentos do raio, componentes (fechados) |
| `#/m/{MODULO}?cat=ESQ` | módulo já filtrado na categoria (vem da busca de esquadria; o endereço é limpo) |
| `#/p/{ID_PECA}` | peça: dados do cadastro e pranchas ligadas |
| `#/busca?q={texto}` | resultado de busca |
| `#/ler` | leitor de etiqueta |
| `#/etiquetas` | impressão de etiquetas de módulo e de peça |
| `#/config` | login, Client ID, sincronização, dados do aparelho |

### Leitura de etiqueta (ordem de resolução)
1. Link do próprio app (`…#/m/X`, `…#/p/X`) → rota.
2. Link com `id_peca=` → peça.
3. Texto sem `*` igual a um `serial` (OP) do cadastro → peça → módulo.
4. Igual a um `id_peca` → peça.
5. Código de módulo (`MI-1-05`) → módulo.
6. Qualquer outro texto → busca.

### Graph
- `GET /me/drive/root:/{PASTA}` → id da pasta (reserva: `PASTA_ID` do config).
- `GET /me/drive/items/{id}/delta` (paginado) → árvore inteira; reserva: `children` recursivo.
- `GET /me/drive/items/{id}/thumbnails?select=c1600x1600` → miniatura da pré-visualização (zoom); se não vier,
  `GET …/thumbnails` padrão. URL temporária, não é guardada.
- `GET /me/drive/items/{id}` → `@microsoft.graph.downloadUrl` para o visualizador (reserva: `…/content`).
- Pastas extras: mesmo `root:/{caminho}` + `delta` (reserva `children`); falha numa extra não derruba a lista.
- `listarTudo` devolve também `pastasRaio`: nomes das pastas "RAIO nn - NOME" da pasta-base, inclusive vazias.
- Índice de ambientes: item da lista (`delta`) com caminho `_SINCRONIZACAO/ambientes.json`; se não vier na lista,
  `GET /me/drive/root:/{PASTA}/_SINCRONIZACAO/ambientes.json` (404 = sem índice). Conteúdo pelo mesmo download do visor.

### Testes
- `node tests/parser.test.js`, `node tests/esquadrias.test.js` (caderno FICTÍCIO em `tests/fixtures/`, gerado por
  `tests/gerar_caderno_ficticio.py`) e `node tests/ambientes.test.js` (planta FICTÍCIA em `tests/fixtures/arq_ficticio/`,
  gerada por `tests/gerar_arq_ficticio.py`). Teste com projeto real roda só fora do repositório.

### Apps Script do app de produção (só leitura, JSONP com `callback`)
- `action=produtos` → `[{ id_produto, nome_produto, pecas:[id_peca], data_programada, data_saida }]`
- `action=listar_pecas` → `[{ id_peca, nome_peca, serial, produto, status, setor, posicao, … }]`
- `action=abastecimento` → `[{ id_produto, data_entrada, data_saida (dd/mm/aaaa), pecas, … }]`; o app guarda
  só `{ produto, entrada, saída }`.

### Etiquetas (100 × 50 mm, Tally Dascom DL-200, 203 dpi)
- Peça: igual ao app de produção — título `nome_peca | id_peca`, Code 39 do serial, `*S E R I A L*`, `OP: serial`, produto.
- Módulo: título `Módulo {codigo}`, Code 39 do código do módulo, QR com o link `#/m/{codigo}`, raio e nº de peças.
