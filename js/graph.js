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

  async function pastaRaiz() {
    try { return await g('/me/drive/root:/' + codCaminho(C.PASTA)); }
    catch (e) {
      if (e instanceof ErroLogin || !C.PASTA_ID) throw e;
      return g('/me/drive/items/' + encodeURIComponent(C.PASTA_ID));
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

  async function listarTudo(progresso) {
    const raiz = await pastaRaiz();
    let brutos;
    try { brutos = await porDelta(raiz, progresso); }
    catch (e) { if (e instanceof ErroLogin) throw e; brutos = await porFilhos(raiz, progresso); }
    let arquivos = montar(raiz, brutos);
    if (!arquivos.length && brutos.length) arquivos = montar(raiz, await porFilhos(raiz, progresso));
    return { raiz: { id: raiz.id, webUrl: raiz.webUrl, nome: raiz.name }, arquivos, em: new Date().toISOString() };
  }

  // miniatura grande (URL temporária, não é guardada)
  async function miniatura(id) {
    const j = await g('/me/drive/items/' + encodeURIComponent(id) + '/thumbnails');
    const t = (j.value || [])[0] || {};
    return (t.large || t.medium || t.small || {}).url || null;
  }

  return { listarTudo, miniatura, ErroLogin };
})();
