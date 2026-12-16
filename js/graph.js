/* graph.js — leitura da pasta do projeto no OneDrive (Microsoft Graph, só leitura). */
const VP_GRAPH = (() => {
  const C = window.VP_CONFIG;
  const BASE = 'https://graph.microsoft.com/v1.0';

  class ErroLogin extends Error {}

  async function g(caminho, tentativa = 0) {
    const tk = await VP_AUTH.token();
    if (!tk) throw new ErroLogin('login');
    const url = caminho.startsWith('http') ? caminho : BASE + caminho;
    const r = await fetch(url, { headers: { Authorization: 'Bearer ' + tk } });
    if (r.status === 401 && tentativa === 0) { VP_AUTH.invalidarAcesso(); return g(caminho, 1); }
    if (r.status === 401) throw new ErroLogin('login');
    if ((r.status === 429 || r.status === 503) && tentativa < 4) {
      const espera = (+r.headers.get('Retry-After') || 2) * 1000;
      await new Promise(ok => setTimeout(ok, espera));
      return g(caminho, tentativa + 1);
    }
    if (!r.ok) {
      const j = await r.json().catch(() => ({}));
      const e = new Error((j.error && j.error.message) || ('HTTP ' + r.status));
      e.status = r.status; throw e;
    }
    return r.json();
  }

  const codCaminho = p => p.split('/').map(encodeURIComponent).join('/');

  async function pastaRaiz(caminho, reservaId) {
    try { return await g('/me/drive/root:/' + codCaminho(caminho || C.PASTA)); }
    catch (e) {
      const id = caminho ? reservaId : C.PASTA_ID;
      if (e instanceof ErroLogin || !id) throw e;
      return g('/me/drive/items/' + encodeURIComponent(id));
    }
  }

  // monta a lista de arquivos com o caminho relativo à pasta-raiz
  function montar(raiz, itens) {
    const pastas = new Map([[raiz.id, { nome: '', pai: null, webUrl: raiz.webUrl }]]);
    itens.forEach(i => { if (i.folder && i.id !== raiz.id) pastas.set(i.id, { nome: i.name, pai: i.parentReference && i.parentReference.id, webUrl: i.webUrl }); });
    const cache = new Map();
    function caminho(id) {
      if (id === raiz.id) return '';
      if (cache.has(id)) return cache.get(id);
      const p = pastas.get(id);
      if (!p) return null;                    // fora da pasta-raiz
      const pai = caminho(p.pai);
      const c = pai === null ? null : (pai ? pai + '/' : '') + p.nome;
      cache.set(id, c); return c;
    }
    const saida = [];
    // nomes das pastas de raio ("RAIO 15 - GUARITA"), mesmo vazias: a busca por raio avisa quando a pasta está vazia
    saida.pastasRaio = [...new Set([...pastas.entries()].filter(([id, p]) => id !== raiz.id && /^RAIO\s*\d/i.test(p.nome || '') && caminho(id) !== null).map(([, p]) => p.nome))];
    itens.forEach(i => {
      if (!i.file || i.deleted) return;
      const pai = i.parentReference && i.parentReference.id;
      const c = caminho(pai);
      if (c === null) return;
      saida.push({ id: i.id, name: i.name, path: c, webUrl: i.webUrl, size: i.size, lastModified: i.lastModifiedDateTime,
        pastaUrl: (pastas.get(pai) || {}).webUrl || '' });
    });
    return saida;
  }

  async function porDelta(raiz, progresso) {
    const itens = [];
    let url = '/me/drive/items/' + encodeURIComponent(raiz.id) + '/delta';
    while (url) {
      const j = await g(url);
      (j.value || []).forEach(x => itens.push(x));
      progresso && progresso(itens.length);
      url = j['@odata.nextLink'] || null;
    }
    return itens;
  }

  async function porFilhos(raiz, progresso) {
    const itens = [];
    const fila = [raiz.id];
    async function trabalhador() {
      while (fila.length) {
        const id = fila.shift();
        let url = '/me/drive/items/' + encodeURIComponent(id) + '/children?$top=200';
        while (url) {
          const j = await g(url);
          (j.value || []).forEach(x => {
            if (!x.parentReference) x.parentReference = { id };
            itens.push(x);
            if (x.folder && !VP_PARSER.pastaIgnorada(x.name)) fila.push(x.id);
          });
          progresso && progresso(itens.length);
          url = j['@odata.nextLink'] || null;
        }
      }
    }
    // 4 em paralelo; repete enquanto aparecerem pastas novas
    while (fila.length) await Promise.all([trabalhador(), trabalhador(), trabalhador(), trabalhador()]);
    return itens;
  }

  async function arquivosDe(raiz, progresso) {
    let brutos;
    try { brutos = await porDelta(raiz, progresso); }
    catch (e) { if (e instanceof ErroLogin) throw e; brutos = await porFilhos(raiz, progresso); }
    let arquivos = montar(raiz, brutos);
    if (!arquivos.length && brutos.length) arquivos = montar(raiz, await porFilhos(raiz, progresso));
    return arquivos;
  }

  async function listarTudo(progresso) {
    const raiz = await pastaRaiz();
    const arquivos = await arquivosDe(raiz, progresso);
    const pastasRaio = arquivos.pastasRaio || [];
    // pastas extras (ex.: book de esquadrias): o caminho dentro do app começa pelo prefixo; falha numa delas não derruba a lista
    const extras = [];
    for (const x of (C.PASTAS_EXTRA || [])) {
      try {
        const r = await pastaRaiz(x.caminho, x.id);
        const lista = await arquivosDe(r, n => progresso && progresso(arquivos.length + n));
        lista.forEach(a => { a.path = x.prefixo + (a.path ? '/' + a.path : ''); arquivos.push(a); });
        extras.push({ prefixo: x.prefixo, id: r.id, webUrl: r.webUrl, n: lista.length });
      } catch (e) {
        if (e instanceof ErroLogin) throw e;
        extras.push({ prefixo: x.prefixo, erro: e.status === 404 ? 'pasta não encontrada' : (e.message || 'falha na leitura') });
      }
    }
    return { raiz: { id: raiz.id, webUrl: raiz.webUrl, nome: raiz.name }, arquivos: [...arquivos], extras, pastasRaio, em: new Date().toISOString() };
  }

  // um arquivo pelo caminho a partir da pasta-base (ex.: índice de ambientes em _SINCRONIZACAO, que a lista por
  // "children" pula). null se não existir.
  async function itemPorCaminho(rel) {
    try {
      const j = await g('/me/drive/root:/' + codCaminho(C.PASTA + '/' + rel));
      return j && j.file ? { id: j.id, name: j.name, path: '', lastModified: j.lastModifiedDateTime } : null;
    } catch (e) {
      if (e instanceof ErroLogin) throw e;
      if (e.status === 404) return null;
      throw e;
    }
  }

  // miniatura da pré-visualização (URL temporária, não é guardada). Pede 1600 px para o zoom ficar legível;
  // se o OneDrive não aceitar o tamanho sob medida, volta para a "large" padrão (~800 px).
  async function miniatura(id) {
    const base = '/me/drive/items/' + encodeURIComponent(id) + '/thumbnails';
    try {
      const j = await g(base + '?select=c1600x1600');
      const t = (j.value || [])[0] || {};
      if (t.c1600x1600 && t.c1600x1600.url) return t.c1600x1600.url;
    } catch (e) { if (e instanceof ErroLogin) throw e; }
    const j = await g(base);
    const t = (j.value || [])[0] || {};
    return (t.large || t.medium || t.small || {}).url || null;
  }

  // baixa o PDF para o visualizador do app: link temporário pré-autenticado do OneDrive (aceita CORS);
  // reserva: /content com o token. progresso(fração 0–1)
  async function baixarArquivo(id, progresso) {
    const item = await g('/me/drive/items/' + encodeURIComponent(id));
    const total = item.size || 0;
    let r = null;
    const url = item['@microsoft.graph.downloadUrl'];
    if (url) { try { r = await fetch(url); } catch (_) { r = null; } }
    if (!r || !r.ok) {
      const tk = await VP_AUTH.token();
      if (!tk) throw new ErroLogin('login');
      r = await fetch(BASE + '/me/drive/items/' + encodeURIComponent(id) + '/content', { headers: { Authorization: 'Bearer ' + tk } });
    }
    if (!r.ok) throw new Error('download HTTP ' + r.status);
    if (!r.body || !r.body.getReader || !total) return r.arrayBuffer();
    const leitor = r.body.getReader(), partes = [];
    let recebido = 0;
    for (;;) {
      const { done, value } = await leitor.read();
      if (done) break;
      partes.push(value); recebido += value.length;
      progresso && progresso(Math.min(1, recebido / total));
    }
    const buf = new Uint8Array(recebido); let pos = 0;
    partes.forEach(p => { buf.set(p, pos); pos += p.length; });
    return buf.buffer;
  }

  return { listarTudo, miniatura, baixarArquivo, itemPorCaminho, ErroLogin };
})();
