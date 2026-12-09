/* producao.js — peças, produtos e cronograma (abastecimento) do app de produção (Apps Script), só leitura.
   Mesmo caminho do app de produção: JSONP primeiro, fetch de reserva. Sem proxy de terceiros. */
const VP_PROD = (() => {
  const C = window.VP_CONFIG;
  const K = 'vp_producao';
  let _cb = 0;

  function jsonp(params) {
    return new Promise((ok, falha) => {
      const cb = '__vp' + (_cb++) + '_' + Date.now();
      const s = document.createElement('script');
      const to = setTimeout(() => { limpa(); falha(new Error('tempo esgotado')); }, 20000);
      function limpa() { clearTimeout(to); try { delete window[cb]; } catch (_) { window[cb] = undefined; } s.remove(); }
      window[cb] = d => { limpa(); ok(d); };
      s.onerror = () => { limpa(); falha(new Error('rede')); };
      s.src = C.URL_PRODUCAO + '?' + params + '&callback=' + cb + '&t=' + Date.now();
      document.body.appendChild(s);
    });
  }
  async function api(params) {
    try { return await jsonp(params); } catch (_) {}
    try {
      const r = await fetch(C.URL_PRODUCAO + '?' + params + '&t=' + Date.now(), { cache: 'no-store' });
      if (r.ok) return JSON.parse(await r.text());
    } catch (_) {}
    return null;
  }

  // organiza: módulo → produtos → peças
  function indexar(produtos, pecas) {
    const P = VP_PARSER;
    const porId = new Map(), porSerial = new Map(), porModulo = new Map();
    (pecas || []).forEach(p => {
      if (!p || !p.id_peca) return;
      porId.set(P.norm(p.id_peca), p);
      const s = String(p.serial || '').trim();
      if (s) porSerial.set(s.toUpperCase(), p);
    });
    const garante = m => { if (!porModulo.has(m)) porModulo.set(m, new Map()); return porModulo.get(m); };
    const usados = new Set();
    (produtos || []).forEach(pr => {
      const mod = P.normModulo(pr.id_produto);
      if (!mod) return;
      const lista = (Array.isArray(pr.pecas) ? pr.pecas : String(pr.pecas || '').split(','))
        .map(x => String(x).trim()).filter(Boolean)
        .map(id => { usados.add(P.norm(id)); return porId.get(P.norm(id)) || { id_peca: id, nome_peca: '', serial: '', _semCadastro: true }; });
      garante(mod).set(pr.id_produto, { id_produto: pr.id_produto, nome_produto: pr.nome_produto || '', data_programada: pr.data_programada || '', data_saida: pr.data_saida || '', pecas: lista });
    });
    // peças com campo "produto" que não vieram pela lista de produtos
    (pecas || []).forEach(p => {
      if (!p || !p.id_peca || usados.has(P.norm(p.id_peca))) return;
      const mod = P.normModulo(p.produto || p.id_produto || p.id_peca);
      if (!mod) return;
      const chave = p.produto || p.id_produto || mod;
      const mp = garante(mod);
      if (!mp.has(chave)) mp.set(chave, { id_produto: chave, nome_produto: p.nome_produto || '', pecas: [] });
      mp.get(chave).pecas.push(p);
    });
    // produto de cada peça (para a tela da peça)
    const produtoDaPeca = new Map();
    porModulo.forEach((mp, mod) => mp.forEach(pr => pr.pecas.forEach(p => produtoDaPeca.set(P.norm(p.id_peca), { modulo: mod, id_produto: pr.id_produto }))));
    return { porId, porSerial, porModulo, produtoDaPeca, total: porId.size };
  }

  // cronograma (mesma fonte do Gantt do app de produção): guarda só módulo, entrada e saída
  const dia = s => {
    let m = String(s || '').trim().match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) return Date.UTC(+m[3], +m[2] - 1, +m[1]) / 864e5;
    m = String(s || '').trim().match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) / 864e5 : null;
  };
  function reduzirCronograma(lista) {
    if (!Array.isArray(lista)) return null;
    return lista.map(x => ({ p: String(x.id_produto || ''), e: dia(x.data_entrada), s: dia(x.data_saida) }))
      .filter(x => x.p && x.e != null);
  }
  const hojeLocal = () => { const d = new Date(); return Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5; };
  const fmtDia = n => { const x = new Date(n * 864e5); return String(x.getUTCDate()).padStart(2, '0') + '/' + String(x.getUTCMonth() + 1).padStart(2, '0'); };
  // módulos com entrada ≤ hoje ≤ saída (sem saída: só no dia da entrada). Devolve módulo → { ate, produtos }
  function emExecucao(cron) {
    const out = new Map(); if (!Array.isArray(cron)) return out;
    const h = hojeLocal();
    cron.forEach(x => {
      const fim = x.s != null ? x.s : x.e;
      if (x.e > h || fim < h) return;
      const mod = VP_PARSER.normModulo(x.p); if (!mod) return;
      const o = out.get(mod) || { ate: fim, ent: x.e, produtos: [] };
      o.ate = Math.max(o.ate, fim); o.ent = Math.min(o.ent, x.e); o.produtos.push(x.p); out.set(mod, o);
    });
    out.forEach(o => { o.ateTxt = fmtDia(o.ate); o.entraHoje = o.ent === h; o.saiHoje = o.ate === h; });
    return out;
  }

  async function carregar() {
    const [produtos, pecas, abast] = await Promise.all([api('action=produtos'), api('action=listar_pecas'), api('action=abastecimento')]);
    if (!Array.isArray(pecas)) throw new Error('O cadastro de peças não respondeu.');
    const anterior = LS.ler(K) || {};
    const cron = reduzirCronograma(abast);
    const dados = { produtos: Array.isArray(produtos) ? produtos : [], pecas, cron: cron || anterior.cron || null, em: new Date().toISOString() };
    LS.gravar(K, dados);
    return dados;
  }
  const doCache = () => LS.ler(K);

  return { carregar, doCache, indexar, emExecucao };
})();
