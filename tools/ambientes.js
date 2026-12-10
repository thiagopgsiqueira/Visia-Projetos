#!/usr/bin/env node
/* tools/ambientes.js — gera o índice de ambientes (ambientes.json) a partir dos PDFs do arquitetônico de cada módulo.
   Roda FORA do app (no computador ou na rotina de segunda); o app só lê o índice pronto em _SINCRONIZACAO.
   Nenhum dado de projeto mora neste arquivo: ele só sabe a regra de leitura.

   Regra (planta de acabamentos = página que tem "LEGENDA DE PAREDES"):
   - nome de ambiente usa a MESMA fonte do cabeçalho "LEGENDA DE PAREDES" e fica ACIMA dele (carimbo e legenda ficam abaixo);
   - é linha isolada: nota tem várias linhas empilhadas na mesma fonte, nome de ambiente não;
   - até 4 palavras, começa por letra, não é rótulo de legenda (PAREDE, TETO, PISO) nem título de vista/detalhe;
   - nomes repetidos na mesma planta viram quantidade (PARLATÓRIO ×4).

   Uso:
     node tools/ambientes.js <pasta ou PDFs...> [--base ambientes.json] [--saida ambientes.json]
   --base: índice anterior; módulos que não vieram na leitura de agora ficam como estavam.
   Do mesmo módulo, vale o arquivo de maior revisão (_Rnn). Saída padrão: imprime o JSON. */
const fs = require('fs'), path = require('path');

const RX_MOD = /(?<![A-Z])([A-Z]{2}-\d-\d{2})(?!\d)/;
const RX_REV = /_R(\d{1,2})(?=\.pdf$)/i;
const NAO = /^(PAREDE|PAREDES|TETO|PISO|LEGENDA DE PAREDES|DETALHE\b.*|DET\.? \d+.*|VISTA\b.*|PLANTA\b.*|CORTE\b.*|NOTAS?:?)$/;
const VERSAO = 1;

const codigoDoArquivo = nome => { const m = path.basename(nome).match(RX_MOD); return m ? m[1] : null; };
const revDoArquivo = nome => { const m = path.basename(nome).match(RX_REV); return m ? parseInt(m[1], 10) : -1; };

let _pdfjs = null;
function pdfjs() {
  if (_pdfjs) return _pdfjs;
  const raiz = path.join(__dirname, '..'), log = console.log;
  console.log = () => {};                     // o PDF.js avisa no stdout que não há 'canvas' no Node (não precisa: só texto)
  try { _pdfjs = require(path.join(raiz, 'vendor/pdfjs/pdf.min.js')); } finally { console.log = log; }
  _pdfjs.GlobalWorkerOptions.workerSrc = path.join(raiz, 'vendor/pdfjs/pdf.worker.min.js');
  return _pdfjs;
}

async function itensDaPagina(pg) {
  const vp = pg.getViewport({ scale: 1 }), tc = await pg.getTextContent(), itens = [];
  for (const t of tc.items) {
    const s = (t.str || '').trim(); if (!s) continue;
    const [x, y] = vp.convertToViewportPoint(t.transform[4], t.transform[5]);
    itens.push({ s, x, y, f: Math.hypot(t.transform[0], t.transform[1]) || Math.hypot(t.transform[2], t.transform[3]) });
  }
  return itens;
}

// nomes de ambiente de um PDF (bytes) → [[NOME, quantidade], ...] na ordem em que aparecem
async function ambientesDoPdf(bytes) {
  const pdf = await pdfjs().getDocument({ data: new Uint8Array(bytes), isEvalSupported: false, verbosity: 0 }).promise;
  const achados = [];
  try {
    for (let p = 1; p <= pdf.numPages; p++) {
      const itens = await itensDaPagina(await pdf.getPage(p));
      const leg = itens.find(i => i.s === 'LEGENDA DE PAREDES'); if (!leg) continue;
      const mesma = itens.filter(i => Math.abs(i.f - leg.f) < 0.05 && i.y < leg.y - 10);
      for (const i of mesma) {
        const s = i.s.replace(/\s+/g, ' ');
        if (!/[A-ZÀ-Ú]{3}/.test(s) || !/^[A-ZÀ-Ú]/.test(s) || NAO.test(s) || s.split(' ').length > 4) continue;
        const vizinho = mesma.some(j => j !== i && (
          (Math.abs(j.y - i.y) >= 3 && Math.abs(j.y - i.y) < i.f * 2.2 && Math.abs(j.x - i.x) < 80) ||   // linha de cima/baixo
          (Math.abs(j.y - i.y) < 3 && Math.abs(j.x - i.x) < 70)));                                       // pedaço na mesma linha
        if (!vizinho) achados.push(s);
      }
    }
  } finally { try { pdf.destroy(); } catch (_) {} }
  const cont = new Map();
  achados.forEach(n => cont.set(n, (cont.get(n) || 0) + 1));
  return [...cont.entries()];
}

function listarPdfs(entradas) {
  const saida = [];
  const andar = c => {
    const st = fs.statSync(c);
    if (st.isDirectory()) fs.readdirSync(c).forEach(n => { if (!n.startsWith('_')) andar(path.join(c, n)); });
    else if (/\.pdf$/i.test(c)) saida.push(c);
  };
  entradas.forEach(andar);
  return saida;
}

// do mesmo módulo, só o arquivo de maior revisão
function ultimosPorModulo(arquivos) {
  const por = new Map();
  arquivos.forEach(a => {
    const cod = codigoDoArquivo(a); if (!cod) return;
    const atual = por.get(cod);
    if (!atual || revDoArquivo(a) > revDoArquivo(atual)) por.set(cod, a);
  });
  return por;
}

async function gerar(entradas, base) {
  const ind = { versao: VERSAO, gerado_em: new Date().toISOString(), modulos: Object.assign({}, (base && base.modulos) || {}) };
  for (const [cod, arq] of ultimosPorModulo(listarPdfs(entradas))) {
    ind.modulos[cod] = { amb: await ambientesDoPdf(fs.readFileSync(arq)), arq: path.basename(arq) };
  }
  const ordenado = {};
  Object.keys(ind.modulos).sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true })).forEach(k => { ordenado[k] = ind.modulos[k]; });
  ind.modulos = ordenado;
  return ind;
}

module.exports = { ambientesDoPdf, codigoDoArquivo, revDoArquivo, ultimosPorModulo, gerar, VERSAO };

if (require.main === module) {
  (async () => {
    const args = process.argv.slice(2), entradas = [];
    let base = null, saida = null;
    for (let i = 0; i < args.length; i++) {
      if (args[i] === '--base') base = JSON.parse(fs.readFileSync(args[++i], 'utf8'));
      else if (args[i] === '--saida') saida = args[++i];
      else entradas.push(args[i]);
    }
    if (!entradas.length) { console.error('uso: node tools/ambientes.js <pasta ou PDFs...> [--base ambientes.json] [--saida ambientes.json]'); process.exit(2); }
    const ind = await gerar(entradas, base);
    // um módulo por linha: fácil de ler e de comparar entre semanas
    const linhas = Object.keys(ind.modulos).map(k => ' ' + JSON.stringify(k) + ': ' + JSON.stringify(ind.modulos[k]));
    const txt = '{"versao": ' + ind.versao + ', "gerado_em": ' + JSON.stringify(ind.gerado_em) + ', "modulos": {\n' + linhas.join(',\n') + '\n}}';
    if (saida) fs.writeFileSync(saida, txt + '\n'); else process.stdout.write(txt + '\n');
    const n = Object.keys(ind.modulos).length, comNome = Object.values(ind.modulos).filter(m => m.amb.length).length;
    console.error(`ambientes: ${n} módulos no índice, ${comNome} com nome`);
  })().catch(e => { console.error(e); process.exit(1); });
}
