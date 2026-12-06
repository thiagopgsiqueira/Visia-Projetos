# AGENTS.md — Visia-Projetos

Localizador dos projetos (PDFs) da obra 260 Santa Catarina guardados no OneDrive do Thiago.
O app não guarda nenhum projeto: ele lê a pasta do OneDrive com o login Microsoft do próprio Thiago,
encontra o arquivo e devolve o botão para abrir no OneDrive. Peças e componentes de cada módulo vêm
do cadastro do app de produção Visia (Apps Script), só leitura.

## 1. Stack

- HTML + CSS + JavaScript puro, sem build, sem framework. Abre direto do GitHub Pages.
- Login: OAuth 2.0 código + PKCE, contas pessoais Microsoft (`/consumers`), escopo `Files.Read offline_access`.
- Dados do OneDrive: Microsoft Graph v1.0 (`/me/drive`), lidos no navegador do Thiago.
- Peças: Apps Script do app de produção, ações `produtos` e `listar_pecas` por JSONP (só leitura).
- Leitor: html5-qrcode 2.3.8 (vendor/), Code 128 + Code 39 + QR, mesmo ajuste do leitor do app de produção.
- QR: qrcode-generator 1.4.4 (vendor/). Code 39: implementação própria em `js/etiquetas.js`.
- PWA: `manifest.json` + `sw.js` (rede primeiro; nunca guarda chamadas ao Graph, ao login nem ao Apps Script).

## 2. Arquitetura e regras duras

- **Nenhum dado de projeto no repositório.** Nome de arquivo, lista de módulos, imagem de prancha ou
  link do OneDrive não entram em commit. O repositório é público (GitHub Pages gratuito).
- Fonte única: a pasta `Documentos/3. Engenharia/Visia/05 - Projetos/Santa Catarina`.
  Existe uma cópia antiga em `3. Engenharia/...` na raiz do OneDrive: o app a ignora.
- Pastas ignoradas: `_SINCRONIZACAO`, `Claude outputs`, `_OBSOLETOS`, qualquer pasta que comece com `_`.
- Classificação só pelo nome do arquivo e das pastas (`js/parser.js`). Nada de status do Autodoc.
- Revisão: a maior revisão do mesmo código é a ÚLTIMA; as outras aparecem em cinza, abaixo.
  Empate de revisão (ex.: `_00` e `_R00`): vence o arquivo modificado por último.
- Uma prancha pode valer para vários módulos: pasta "MI-1-02 - MI-1-34", piso "MI-1-05-06-07-08…".
- Documento sem módulo no nome fica em "do raio" (dentro de cada módulo do raio) ou em "Geral".
- Componentes do módulo = peças do cadastro (`produtos[].pecas` → `listar_pecas`). Um módulo pode ter
  mais de um produto (ex.: `CI-2-08 - P1`): todos entram.
- Tokens ficam no `localStorage` do aparelho. Todo texto vindo de fora passa por `esc()` antes do HTML.
- Abrir arquivo = `webUrl` devolvido pelo Graph (link de dono, abre só logado na conta do Thiago).
  Nunca criar link de compartilhamento.

## 3. O que NÃO fazer

- Não usar proxy de CORS de terceiros (corsproxy.io, allorigins etc.).
- Não escrever nada no Apps Script do app de produção (nenhuma ação de escrita é chamada).
- Não escrever, mover nem apagar nada no OneDrive (escopo é só leitura).
- Não publicar miniaturas, catálogo ou fixture com nomes reais. Teste com dado real roda só fora do repositório.
- Não trocar a etiqueta de peça: ela é a mesma do app de produção (100 × 50 mm, Code 39 do serial/OP).

## 4. Contratos

### Rotas (hash)
| Rota | Tela |
|---|---|
| `#/` | início: busca, filtros, módulos por raio |
| `#/m/{MODULO}` | módulo (ex.: `#/m/MI-1-05`): componentes, pranchas, documentos do raio |
| `#/p/{ID_PECA}` | peça: dados do cadastro e pranchas ligadas |
| `#/busca?q={texto}` | resultado de busca |
| `#/ler` | leitor de etiqueta |
| `#/etiquetas` | impressão de etiquetas de módulo e de peça |
| `#/config` | login, Client ID, atualização |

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
- `GET /me/drive/items/{id}/thumbnails` → miniatura da pré-visualização (URL temporária, não é guardada).

### Apps Script do app de produção (só leitura, JSONP com `callback`)
- `action=produtos` → `[{ id_produto, nome_produto, pecas:[id_peca], data_programada, data_saida }]`
- `action=listar_pecas` → `[{ id_peca, nome_peca, serial, produto, status, setor, posicao, … }]`

### Etiquetas (100 × 50 mm, Tally Dascom DL-200, 203 dpi)
- Peça: igual ao app de produção — título `nome_peca | id_peca`, Code 39 do serial, `*S E R I A L*`, `OP: serial`, produto.
- Módulo: título `Módulo {codigo}`, Code 39 do código do módulo, QR com o link `#/m/{codigo}`, raio e nº de peças.
