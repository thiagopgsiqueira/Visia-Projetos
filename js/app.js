/* app.js — navegação, telas, busca com sugestões e pré-visualização no toque longo.
   Menu lateral no computador (recolhível), menu estreito que abre no tablet, barra embaixo no celular. */
(() => {
  const C = window.VP_CONFIG, P = VP_PARSER, T = P.TIPOS;
  const K_OD = 'vp_onedrive';
  const S = {
    cat: null, odEm: null, raiz: null, odErro: null, carregandoOD: false, progresso: 0,
    prodBruto: null, prod: null, prodErro: null, carregandoProd: false,
    loginErro: null, miniaturas: new Map(), mais: {},
    compAberto: new Set(), histAberto: new Set(),
    favs: new Set(LS.ler('vp_favs', [])),
    recentes: LS.ler('vp_recentes', []),
    buscas: LS.ler('vp_buscas', []),
    fm: Object.assign({ raio: '', doc: '', sit: '', ordem: 'codigo', amb: '' }, LS.ler('vp_fm', {})),          // filtros de Módulos
    fd: Object.assign({ raio: '', escopo: '', cat: '', rev: 'atuais', ordem: 'data', q: '' }, LS.ler('vp_fd', {})),   // Documentos
    fmod: { q: '', cat: '', rev: 'atuais' }, fmodCod: '',                                                 // dentro do módulo
    menuCurto: !!LS.ler('vp_menu_curto', false),
    esq: null, esqLendo: null, esqErro: null, esqFaltam: 0, esqRaioAberto: new Set(), extras: [],   // esquadrias (cadernos)
    amb: null, ambArq: null, ambEm: null, ambErro: null,                                            // nomes dos ambientes (índice)
    pastasRaio: [],                                                                                 // pastas "RAIO nn - NOME" (mesmo vazias)
    _im: new Map(), _hoje: new Map(), _linha: new Map()
  };
  const K_ESQ = 'vp_esq', K_AMB = 'vp_amb';
  const GUARDA = { fm: 'vp_fm', fd: 'vp_fd' };
  const $ = s => document.querySelector(s);
  const app = () => $('#app');

  /* ───────── dados ───────── */
  function aplicarOneDrive(d) {
    if (!d || !Array.isArray(d.arquivos)) return;
    const cat = P.montarCatalogo(d.arquivos);
    const porCodigo = new Map();
    cat.docs.forEach(x => { if (!porCodigo.has(x.codigo)) porCodigo.set(x.codigo, []); porCodigo.get(x.codigo).push(x); });
    porCodigo.forEach(l => l.sort((a, b) => (b.ultima - a.ultima) || (b.rev - a.rev) || String(b.data).localeCompare(String(a.data))));
    cat.porCodigo = porCodigo;
    S.cat = cat; S.odEm = d.em; S.raiz = d.raiz; S.extras = d.extras || []; S.pastasRaio = d.pastasRaio || [];
    const alvo = String(C.INDICE_AMBIENTES || '').toLowerCase();
    S.ambArq = alvo ? d.arquivos.find(a => ((a.path ? a.path + '/' : '') + a.name).toLowerCase() === alvo) || null : null;
    aplicarEsquadrias(); aplicarAmbientes();
    setTimeout(atualizarAmbientes, 200);
    setTimeout(atualizarEsquadrias, 300);
  }

  /* ambientes: índice pequeno (_SINCRONIZACAO/ambientes.json) gerado fora do app a partir do arquitetônico;
     baixado uma vez e guardado em vp_amb; baixa de novo quando o arquivo muda no OneDrive */
  function aplicarAmbientes() {
    if (typeof VP_AMB === 'undefined') return;
    const g = LS.ler(K_AMB, null);
    if (!g || !g.ind) { S.amb = null; S.ambEm = null; return; }
    try { S.amb = VP_AMB.ler(g.ind); S.ambEm = g.ind.gerado_em || g.em || null; }
    catch (e) { S.amb = null; S.ambErro = e.message; }
  }
  let lendoAmb = false;
  async function atualizarAmbientes(forcar) {
    if (lendoAmb || typeof VP_AMB === 'undefined' || !S.cat) return;
    const g = LS.ler(K_AMB, null);
    if (!S.ambArq && C.INDICE_AMBIENTES) {               // a lista de reserva ("children") pula pastas com "_": pergunta pelo caminho
      try { S.ambArq = await VP_GRAPH.itemPorCaminho(C.INDICE_AMBIENTES); } catch (_) { return; }
    }
    const f = S.ambArq;
    if (!f) { if (g) { LS.apagar(K_AMB); aplicarAmbientes(); render(); } return; }      // índice saiu da pasta
    if (!forcar && g && g.id === f.id && g.m === (f.lastModified || '')) return;
    lendoAmb = true; S.ambErro = null;
    try {
      const buf = await VP_GRAPH.baixarArquivo(f.id);
      const ind = JSON.parse(new TextDecoder('utf-8').decode(buf));
      VP_AMB.ler(ind);                                                  // valida antes de guardar
      if (!LS.gravar(K_AMB, { id: f.id, m: f.lastModified || '', em: new Date().toISOString(), ind })) S.ambErro = 'sem espaço no aparelho para guardar o índice';
    } catch (e) {
      S.ambErro = e instanceof VP_GRAPH.ErroLogin ? 'entre com a conta Microsoft para ler o índice de ambientes' : (e.message || 'falha ao ler o índice de ambientes');
    }
    lendoAmb = false;
    aplicarAmbientes(); render();
  }

  /* esquadrias: cada caderno atual é lido uma vez no aparelho (tabelas por módulo, totais do raio e páginas de detalhe)
     e o resultado fica em vp_esq; lê de novo só quando o arquivo muda no OneDrive ou a leitura muda (VP_ESQ.VERSAO) */
  const cadernosAtuais = () => S.cat ? S.cat.docs.filter(d => d.tipo === 'ESQ' && d.ultima) : [];
  const esqValido = (g, d) => g && g.m === (d.data || '') && g.ind && g.ind.versao === VP_ESQ.VERSAO;
  function aplicarEsquadrias() {
    if (typeof VP_ESQ === 'undefined') return;
    const guard = LS.ler(K_ESQ, {}), cads = cadernosAtuais();
    const lista = cads.filter(d => esqValido(guard[d.id], d)).map(d => ({ doc: d, ind: guard[d.id].ind }));
    S.esq = lista.length ? VP_ESQ.juntar(lista) : null;
    S.esqFaltam = cads.length - lista.length;
  }
  let lendoEsq = false;
  async function atualizarEsquadrias(forcar) {
    if (lendoEsq || !window.pdfjsLib || typeof VP_ESQ === 'undefined') return;
    const guard = forcar ? {} : LS.ler(K_ESQ, {}), cads = cadernosAtuais();
    let limpou = false;
    Object.keys(guard).forEach(id => { if (!cads.some(d => d.id === id)) { delete guard[id]; limpou = true; } });   // caderno que saiu ou foi substituído
    if (limpou || forcar) LS.gravar(K_ESQ, guard);
    const faltam = cads.filter(d => !esqValido(guard[d.id], d));
    if (!faltam.length) { aplicarEsquadrias(); return; }
    lendoEsq = true; S.esqErro = null;
    for (const d of faltam) {
      try {
        S.esqLendo = { txt: 'baixando o caderno…' }; renderStatus();
        const b = await VP_VISOR.bytes(d, f => { S.esqLendo = { txt: 'baixando o caderno ' + Math.round(f * 100) + '%' }; renderStatus(); });
        const pdf = await pdfjsLib.getDocument({ data: new Uint8Array(b.buf), isEvalSupported: false }).promise;
        const ind = await VP_ESQ.ler(pdf, (pg, n) => { S.esqLendo = { txt: `lendo o caderno, pág. ${pg} de ${n}` }; renderStatus(); });
        try { pdf.destroy(); } catch (_) {}
        guard[d.id] = { m: d.data || '', em: new Date().toISOString(), ind };
        if (!LS.gravar(K_ESQ, guard)) S.esqErro = 'sem espaço no aparelho para guardar as tabelas';
      } catch (e) {
        S.esqErro = e instanceof VP_GRAPH.ErroLogin ? 'entre com a conta Microsoft para ler o caderno' : (e.message || 'falha na leitura do caderno');
      }
    }
    lendoEsq = false; S.esqLendo = null;
    aplicarEsquadrias(); render();
  }
  const cadsDoRaio = r => (S.esq && r && S.esq.cadDoRaio.get(r) || []).map(id => S.cat && S.cat.porId.get(id)).filter(Boolean);
  const num = n => String(n).replace('.', ',');
  function aplicarProducao(d) {
    if (!d) return;
    S.prodBruto = d; S.prod = VP_PROD.indexar(d.produtos, d.pecas);
  }

  async function atualizarOneDrive(interativo) {
    if (!VP_AUTH.clientId()) { S.odErro = 'config'; render(); return; }
    if (S.carregandoOD) return;
    S.carregandoOD = true; S.odErro = null; S.progresso = 0; renderStatus();
    try {
      const d = await VP_GRAPH.listarTudo(n => { S.progresso = n; renderStatus(); });
      LS.gravar(K_OD, d) || LS.gravar(K_OD, Object.assign({}, d, { arquivos: d.arquivos.map(a => Object.assign({}, a, { pastaUrl: '' })) }));
      aplicarOneDrive(d);
      sessionStorage.removeItem('vp_auto_login');
    } catch (e) {
      if (e instanceof VP_GRAPH.ErroLogin) {
        S.odErro = 'login';
        if (interativo || !sessionStorage.getItem('vp_auto_login')) {
          sessionStorage.setItem('vp_auto_login', '1');
          S.carregandoOD = false;
          return VP_AUTH.entrar(location.hash || '#/');
        }
      } else S.odErro = e.message || 'falha ao ler o OneDrive';
    }
    S.carregandoOD = false; render();
  }

  async function atualizarProducao() {
    if (S.carregandoProd) return;
    S.carregandoProd = true; S.prodErro = null; renderStatus();
    try { aplicarProducao(await VP_PROD.carregar()); }
    catch (e) { S.prodErro = e.message || 'cadastro indisponível'; }
    S.carregandoProd = false; render();
  }

  /* ───────── ajudantes de dados ───────── */
  const doc = id => S.cat && S.cat.porId.get(id);
  const ordemMod = (a, b) => a.localeCompare(b, 'pt-BR', { numeric: true });
  const ordemTipo = (a, b) => T[a].ordem - T[b].ordem;
  const revisoesDe = d => (S.cat && S.cat.porCodigo && S.cat.porCodigo.get(d.codigo)) || [d];
  function modulosConhecidos() {
    const set = new Set();
    if (S.cat) S.cat.modulos.forEach((_, k) => set.add(k));
    if (S.prod) S.prod.porModulo.forEach((_, k) => set.add(k));
    S._linha.forEach((_, k) => set.add(k));
    return [...set].sort(ordemMod);
  }
  function infoModulo(cod) {
    if (S._im.has(cod)) return S._im.get(cod);
    const m = S.cat && S.cat.modulos.get(cod);
    let raio = m ? m.raio : '', raioNome = m ? m.raioNome : '';
    if (!raio && S.cat && S.cat.prefixoRaio[cod.slice(0, 2)]) {
      raio = S.cat.prefixoRaio[cod.slice(0, 2)];
      raioNome = (S.cat.raios.get(raio) || {}).nome || '';
    }
    const produtos = S.prod && S.prod.porModulo.get(cod) ? [...S.prod.porModulo.get(cod).values()] : [];
    const nPecas = produtos.reduce((a, p) => a + p.pecas.length, 0);
    const docs = m ? m.docs.map(doc).filter(Boolean) : [];
    const ultimas = docs.filter(d => d.ultima);
    const tem = new Set(ultimas.map(d => d.tipo));
    const ultimaData = ultimas.reduce((a, d) => (d.data > a ? d.data : a), '');
    const esqM = (S.esq && S.esq.porModulo.get(cod)) || [];        // vale para o módulo em qualquer obra
    const amb = (S.amb && S.amb.get(cod)) || [];                    // nomes da planta de acabamentos (índice)
    const i = { codigo: cod, raio, raioNome, m, produtos, nPecas, docs, ultimas, tem, ultimaData, esq: esqM, amb };
    S._im.set(cod, i);
    return i;
  }
  function pecaPorId(id) { return S.prod && S.prod.porId.get(P.norm(id)); }
  function contextoPeca(p) {
    const ctx = S.prod && S.prod.produtoDaPeca.get(P.norm(p.id_peca));
    const modulo = ctx ? ctx.modulo : P.normModulo(p.produto || p.id_peca);
    const idProduto = ctx ? ctx.id_produto : (p.produto || '');
    const pr = S.cat && modulo ? P.pranchasDaPeca(S.cat, p.id_peca, idProduto, modulo, C.PECA_TIPOS) : { como: 'nenhum', docs: [] };
    return { modulo, idProduto, pr };
  }
  const ultimasPrimeiro = docs => docs.slice().sort((a, b) => (b.ultima - a.ultima) || (b.rev - a.rev));
  // cronograma do app de produção: "na linha" = entrada ≤ hoje ≤ saída; destaque só para quem ENTRA ou SAI hoje
  const modsLinha = () => VP_PROD.emExecucao(S.prodBruto && S.prodBruto.cron);
  const soDestaque = linha => new Map([...linha].filter(([, x]) => x.entraHoje || x.saiHoje));
  const seloHoje = x => x.entraHoje ? '<span class="selo entra">ENTRA HOJE</span>' : x.saiHoje ? '<span class="selo sai">SAI HOJE</span>' : '';
  const seloLinha = x => `<span class="selo linha">na linha até ${esc(x.ateTxt)}</span>`;
  const raiosOrdenados = () => S.cat ? [...S.cat.raios.values()].sort((a, b) => a.raio.localeCompare(b.raio)) : [];
  // busca pelo nome da pasta do raio ("cozinha", "guarita") ou "raio 11"; inclui raio com pasta vazia
  function raiosDaBusca(q) {
    if (!S.cat || typeof VP_AMB === 'undefined') return [];
    const todos = new Map();
    raiosOrdenados().forEach(r => todos.set(r.raio, { raio: r.raio, nome: r.nome }));
    (S.pastasRaio || []).forEach(n => {
      const m = String(n).match(/^RAIO\s*(\d{1,2})\s*-\s*(.+)$/i);
      if (m && !todos.has(m[1].padStart(2, '0'))) todos.set(m[1].padStart(2, '0'), { raio: m[1].padStart(2, '0'), nome: m[2].trim() });
    });
    const t = String(q || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
    const nr = (t.match(/\braio\s*0*(\d{1,2})\b/) || [])[1];
    const tudo = /^raios?$/.test(t);
    const mods = modulosConhecidos();
    return [...todos.values()].filter(r => tudo || (nr ? parseInt(r.raio, 10) === parseInt(nr, 10) : VP_AMB.casa(q, r.nome) > 0))
      .sort((a, b) => a.raio.localeCompare(b.raio))
      .map(r => Object.assign(r, { nMods: mods.filter(c => infoModulo(c).raio === r.raio).length, nDocs: S.cat.docs.filter(d => d.ultima && d.raio === r.raio).length }));
  }
  const linkRaio = r => r.nMods ? `#/modulos?raio=${encodeURIComponent(r.raio)}&doc=&sit=&amb=` : `#/docs?raio=${encodeURIComponent(r.raio)}`;
  const PASTA_VAZIA = 'Pasta vazia: nenhum projeto deste raio foi baixado do Autodoc';
  const ondeDoc = d => d.tipo === 'ESQ' ? ondeCaderno(d) : d.modulos.length ? d.modulos.slice(0, 3).join(', ') + (d.modulos.length > 3 ? ` +${d.modulos.length - 3}` : '') : (d.raio ? 'Raio ' + d.raio : 'Geral');
  function ondeCaderno(d) {
    const r = S.esq && S.esq.raiosDoCad.get(d.id);
    if (!r || !r.length) return 'Caderno de esquadrias';
    return r.length === 1 ? 'Raio ' + r[0] : 'Raios ' + r.slice(0, 3).join(', ') + (r.length > 3 ? ` +${r.length - 3}` : '');
  }
  const soData = dataCurta;
  function quando(iso) {
    const d = new Date(iso); if (isNaN(d)) { const m = String(iso || '').match(/^(\d{4})-(\d{2})-(\d{2})/); return m ? `${m[3]}/${m[2]}/${m[1]}` : ''; }
    const hoje = new Date(), ontem = new Date(Date.now() - 864e5);
    const hm = d.toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' });
    if (d.toDateString() === hoje.toDateString()) return 'Hoje, ' + hm;
    if (d.toDateString() === ontem.toDateString()) return 'Ontem, ' + hm;
    return d.toLocaleDateString('pt-BR', d.getFullYear() === hoje.getFullYear() ? { day: '2-digit', month: '2-digit' } : undefined) + ', ' + hm;
  }

  /* favoritos, recentes, pesquisas */
  function alternarFav(cod) {
    S.favs.has(cod) ? S.favs.delete(cod) : S.favs.add(cod);
    LS.gravar('vp_favs', [...S.favs]);
    toast(S.favs.has(cod) ? `${cod} nos favoritos.` : `${cod} saiu dos favoritos.`, 1600);
    render();
  }
  function registrarRecente(id) {
    S.recentes = [id, ...S.recentes.filter(x => x !== id)].slice(0, 12);
    LS.gravar('vp_recentes', S.recentes);
  }
  function salvarBusca(q) {
    q = String(q || '').trim(); if (!q) return;
    S.buscas = [q, ...S.buscas.filter(x => x.toUpperCase() !== q.toUpperCase())].slice(0, 8);
    LS.gravar('vp_buscas', S.buscas);
  }
  function verDoc(id) {
    const d = doc(id);
    if (!d) { toast('Prancha não encontrada. Atualize a lista.'); return; }
    const daPrevia = !!$('#prev');
    removerPrevia(); fecharSugest();
    VP_VISOR.abrir(d, { substituir: daPrevia });
  }
  // esquadria: abre o caderno direto na página do detalhe
  // esquadria: abre só as páginas do detalhe dela no caderno (o visor tem "Caderno inteiro" se precisar do resto)
  function verEsquadria(cadId, pag, ate, cod) {
    const d = doc(cadId);
    if (!d) { toast('Caderno de esquadrias não encontrado. Atualize a lista.'); return; }
    removerPrevia(); fecharSugest();
    const c = S.esq && S.esq.codigos.get(cod);
    VP_VISOR.abrir(d, { faixa: [pag, ate || pag], titulo: cod + (c && c.desc ? ' · ' + c.desc : ''), rotulo: cod });
  }
  const nPags = x => { const n = (x.ate || x.pag) - x.pag + 1; return n + (n === 1 ? ' página' : ' páginas'); };

  /* ───────── pedaços de HTML ───────── */
  const SIGLA = { ARQ: 'ARQ', PAINEL_CAD: 'CAD', PAINEL_V: 'V', PISO_INF: 'P.I', PISO_SUP: 'P.S', PISO_TAB: 'TAB', TETO_GRC: 'GRC',
    TETO_PLACA: 'PLC', TETO_EST: 'EST', TETO_TELHA: 'TEL', TETO_TAB: 'TAB', ELE: 'ELE', HID: 'HID', ESQ: 'ESQ', CAB: 'CAB', CADERNO: 'CDN', OUTRO: '·' };
  const ic = (nome, tam = 18) => (ICONES[nome] || '').replace('<svg', `<svg width="${tam}" height="${tam}" aria-hidden="true"`);

  function cab(titulo, sub, op = {}) {
    return `<div class="cab">${op.voltar ? '<button class="voltar" data-acao="voltar" aria-label="Voltar">←</button>' : ''}
      <div class="cab-tx"><h1>${titulo}</h1>${op.l2 ? `<div class="cab-l2">${op.l2}</div>` : ''}${sub ? `<div class="sub">${sub}</div>` : ''}${op.selo || ''}</div>${op.acoes ? `<div class="cab-acoes">${op.acoes}</div>` : ''}</div>`;
  }

  // uma prancha: nome, tipo, módulos, data, tamanho, revisão, olho (prévia) e relógio (revisões)
  function linhaDoc(d, op = {}) {
    const revs = op.hist === false ? [d] : revisoesDe(d);
    const temHist = revs.length > 1;
    const aberto = temHist && S.histAberto.has(d.codigo);
    let h = `<div class="item doc ${d.ultima ? '' : 'antiga'}" role="link" tabindex="0" data-doc="${esc(d.id)}" data-ver="${esc(d.id)}">
      <div class="ic t-${d.tipo}">${SIGLA[d.tipo] || '·'}</div>
      <div class="tx"><div class="nm">${esc(d.nome)}</div>
        <div class="sub">${op.semTipo ? '' : esc(T[d.tipo].nome) + ' · '}${esc(ondeDoc(d))}${d.data ? ' · ' + esc(soData(d.data)) : ''}${d.tamanho ? ' · ' + esc(tamanho(d.tamanho)) : ''}</div></div>
      <div class="c-mod">${esc(ondeDoc(d))}</div><div class="c-data">${esc(soData(d.data))}</div><div class="c-tam">${esc(tamanho(d.tamanho))}</div>
      <div class="acao"><span class="rev ${d.ultima ? '' : 'antiga'}">${esc(d.revTxt)}${d.ultima ? '' : ' antiga'}</span>
        <button class="olho" data-prev="${esc(d.id)}" aria-label="Pré-visualizar">${ICONES.olho}</button>
        ${op.hist === false ? '' : temHist ? `<button class="olho ${aberto ? 'on' : ''}" data-hist="${esc(d.codigo)}" aria-label="Revisões deste documento" aria-expanded="${aberto}" title="Revisões">${ICONES.historico}</button>` : '<span class="olho-vazio"></span>'}</div></div>`;
    if (aberto) {
      h += `<div class="hist" role="group" aria-label="Revisões de ${esc(d.nome)}">${revs.map(r => `<div class="hist-l ${r.id === d.id ? 'eu' : ''}" role="link" tabindex="0" data-ver="${esc(r.id)}" data-doc="${esc(r.id)}">
        <b>${esc(r.revTxt)}</b><span>${esc(dataHora(r.data))}</span><span>${esc(tamanho(r.tamanho))}</span><span class="st ${r.ultima ? 'ok' : ''}">${r.ultima ? 'Atual' : 'Substituída'}</span></div>`).join('')}</div>`;
    }
    return h;
  }

  function listaDocs(docs, chave, limite = 40, op = {}) {
    const mostrar = S.mais[chave] ? docs : docs.slice(0, limite);
    let h = `<div class="lista${op.tabela ? ' tabela' : ''}">` + mostrar.map(d => linhaDoc(d, op)).join('') + '</div>';
    if (docs.length > mostrar.length) h += `<button class="mostrar" data-mais="${esc(chave)}">Mostrar mais ${docs.length - mostrar.length}</button>`;
    return h;
  }
  // agrupa por tipo, na ordem ARQ → HID → ELE → resto
  function porTipo(docs, chave, op = {}) {
    const grupos = {};
    docs.forEach(d => { (grupos[d.tipo] = grupos[d.tipo] || []).push(d); });
    return Object.keys(grupos).sort(ordemTipo).map(t => {
      const lista = grupos[t].slice().sort(op.ordenar || ((a, b) => (b.ultima - a.ultima) || a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true })));
      return `<section class="grupo"><h3>${esc(T[t].nome)} <span class="n">(${lista.filter(d => d.ultima).length})</span></h3>${listaDocs(lista, chave + ':' + t, op.limite || 40, Object.assign({ semTipo: true }, op))}</section>`;
    }).join('');
  }

  function statusTxt(p) {
    if (!p || !p.status) return '';
    const d = String(p.status).toLowerCase().startsWith('dispon');
    return `<span class="tag ${d ? 'ok' : 'falta'}">${d ? 'Disponível' : esc(p.status)}${d && p.setor ? ' · ' + esc(p.setor) + (p.posicao ? ' ' + esc(p.posicao) : '') : ''}</span>`;
  }

  function itemPeca(p, realce) {
    const { pr } = contextoPeca(p);
    const base = P.basePeca(p.id_peca, p.produto);
    const docs = ultimasPrimeiro(pr.docs).filter(d => d.ultima);
    const botoes = docs.slice(0, 6).map(d => `<span class="mini-pr" role="link" tabindex="0" data-doc="${esc(d.id)}" data-ver="${esc(d.id)}"><b>${esc(d.revTxt)}</b> ${esc(T[d.tipo].nome)}${pr.como === 'painel' && docs.length > 1 ? ' · ' + esc(d.nome.slice(0, 18)) : ''}</span>`).join('');
    return `<div class="item${realce ? ' pressionando' : ''}" id="peca-${esc(P.norm(p.id_peca))}" data-ir="#/p/${encodeURIComponent(p.id_peca)}" data-prevpeca="${esc(p.id_peca)}">
      <div class="ic">${esc(base.slice(0, 3))}</div>
      <div class="tx"><div class="nm">${esc(p.nome_peca || base)}</div>
        <div class="sub">${esc(base)}${p.serial ? ' · OP ' + esc(p.serial) : ''} ${statusTxt(p)}${p._semCadastro ? ' <span class="tag alerta">sem cadastro da peça</span>' : ''}</div>
        <div class="pecas-pr">${botoes || (S.cat ? '<span class="sub">sem prancha ligada</span>' : '')}</div></div></div>`;
  }

  // cartão de módulo: código, selo (entra/sai hoje em destaque; na linha discreto), estrela, pranchas, peças, ARQ/HID/ELE
  function cartaoMod(i) {
    const h = S._hoje.get(i.codigo), l = S._linha.get(i.codigo), fav = S.favs.has(i.codigo);
    const disp = ['ARQ', 'HID', 'ELE'].map(t => i.tem.has(t) ? `<span class="dp ok">${t}</span>` : `<span class="dp falta">sem ${t}</span>`).join('')
      + (i.esq.length ? '<span class="dp esq">ESQ</span>' : '');
    return `<a class="mcard${h ? ' hoje' + (h.saiHoje && !h.entraHoje ? ' sai' : '') : ''}" href="#/m/${encodeURIComponent(i.codigo)}">
      <div class="mc-topo"><div class="mc-id">${h ? seloHoje(h) : l ? seloLinha(l) : ''}<b class="mc-cod">${esc(i.codigo)}</b></div>
        <button class="estrela${fav ? ' on' : ''}" data-fav="${esc(i.codigo)}" aria-label="${fav ? 'Tirar dos favoritos' : 'Marcar como favorito'}" aria-pressed="${fav}">★</button></div>
      ${i.amb.length ? `<div class="mc-amb">${esc(VP_AMB.curto(i.amb))}</div>` : ''}
      <div class="mc-sub">${i.ultimas.length} prancha${i.ultimas.length === 1 ? '' : 's'} · ${i.nPecas ? i.nPecas + ' peças' : 'sem peças cadastradas'}</div>
      ${S.cat ? `<div class="mc-disp">${disp}</div>` : ''}</a>`;
  }

  // uma esquadria: código, descrição, vão, quantidade; toque abre o caderno na página do detalhe
  function linhaEsq(x, comExec) {
    const vao = x.larg && x.alt ? `Vão ${num(x.larg)} × ${num(x.alt)} cm` : 'Vão no detalhe';
    const alvo = x.pag ? `role="link" tabindex="0" data-esq="${esc(x.cad)}" data-pag="${x.pag}" data-ate="${x.ate || x.pag}" data-cod="${esc(x.cod)}"` : '';
    return `<div class="item esq-l${x.pag ? '' : ' sem-det'}" ${alvo}><div class="ic t-ESQ">${x.tipo === 'P' ? 'PT' : x.tipo === 'J' ? 'JN' : 'ESQ'}</div>
      <div class="tx"><div class="nm"><b>${esc(x.cod)}</b> · ${esc(x.desc)}</div>
        <div class="sub">${vao}${comExec && x.exec ? ' · ' + (x.exec === 'OBRA' ? 'obra' : 'fábrica') : ''} · ${x.pag ? 'detalhe: ' + nPags(x) : 'sem página de detalhe no caderno'}</div></div>
      <div class="esq-q">${x.qtd}×</div></div>`;
  }
  // 4º bloco do módulo (depois do Elétrico): fábrica, obra e, recolhido, o que o caderno dá só para o raio
  function blocoEsq(i, k) {
    const cads = cadernosAtuais();
    if (!cads.length) return '';
    const casa = x => !k || chaveBusca(x.cod + ' ' + x.desc).includes(k);
    const linhas = i.esq.filter(casa);
    const doRaio = ((S.esq && i.raio && S.esq.porRaio.get(i.raio)) || []).filter(casa);
    const cadIds = [...new Set([...i.esq.map(x => x.cad), ...((S.esq && i.raio && S.esq.cadDoRaio.get(i.raio)) || [])])];
    const cad = doc(cadIds[0]) || (cads.length === 1 ? cads[0] : null);
    let h = `<section class="grupo esq" id="esq"><div class="esq-cab"><h3>Esquadrias <span class="n">(${i.esq.length})</span></h3>
      ${cad ? `<button class="btn sec mini" data-ver="${esc(cad.id)}">Abrir caderno</button>` : ''}</div>`;
    if (!S.esq) {
      h += S.esqLendo ? `<div class="vazio">Lendo o caderno de esquadrias… ${esc(S.esqLendo.txt)}</div>`
        : `<div class="vazio">${S.esqErro ? 'Caderno de esquadrias não lido: ' + esc(S.esqErro) + '.' : 'Caderno de esquadrias ainda não lido neste aparelho.'} <button class="btn sec mini" data-acao="ler-esq">Ler agora</button></div>`;
      return h + '</section>';
    }
    if (cad) h += `<div class="sub esq-origem">Caderno ${esc(cad.revTxt)} de ${esc(soData(cad.data))} · toque numa esquadria para ver só o detalhe dela</div>`;
    if (!i.esq.length) h += '<div class="vazio">Este módulo não aparece nas tabelas por módulo do caderno.</div>';
    else if (!linhas.length) h += '<div class="vazio">Nenhuma esquadria com essa busca.</div>';
    [['FÁBRICA', 'Instalar na fábrica', 'ok'], ['OBRA', 'Instalar na obra', 'obra'], ['', 'Sem local de execução', '']].forEach(([ex, rot, cl]) => {
      const l = linhas.filter(x => (x.exec || '') === ex); if (!l.length) return;
      const un = l.reduce((a, x) => a + x.qtd, 0);
      h += `<div class="esq-sec"><span class="tag ${cl}">${rot}</span><span class="sub">${l.length} código${l.length === 1 ? '' : 's'} · ${un} un.</span></div>
        <div class="lista">${l.map(x => linhaEsq(x)).join('')}</div>`;
    });
    if (doRaio.length) h += `<details class="esq-raio" data-esqraio="${esc(i.raio)}" ${S.esqRaioAberto.has(i.raio) ? 'open' : ''}><summary><span>Do raio ${esc(i.raio)}, sem módulo no caderno <span class="n">(${doRaio.length})</span></span></summary>
      <div class="lista">${doRaio.map(x => linhaEsq(x, true)).join('')}</div></details>`;
    return h + '</section>';
  }

  // lista com seta (filtro). chave = "grupo.campo" (fm, fd ou fmod)
  function filtro(chave, rot, opcoes, valor) {
    return `<label class="campo"><span>${rot}</span><select data-f="${chave}">${opcoes.map(([v, t]) => `<option value="${esc(v)}" ${String(valor) === String(v) ? 'selected' : ''}>${esc(t)}</option>`).join('')}</select></label>`;
  }
  function campoTexto(chave, rot, valor, ph, id) {
    return `<label class="campo"><span>${rot}</span><input type="search" id="${id}" data-f="${chave}" value="${esc(valor)}" placeholder="${esc(ph)}" autocomplete="off" spellcheck="false"></label>`;
  }

  /* ───────── avisos e sincronização ───────── */
  function avisos() {
    let h = '';
    if (S.loginErro) h += `<div class="aviso erro">${esc(S.loginErro)}</div>`;
    if (!VP_AUTH.clientId()) {
      h += `<div class="aviso"><b>Falta ligar o login Microsoft.</b> Sem ele o app não lê a pasta do OneDrive; peças, leitor e etiquetas já funcionam.<br><a class="btn" href="#/config">Configurar</a></div>`;
    } else if (S.odErro === 'login' && !S.cat) {
      h += `<div class="aviso">Entre com a sua conta Microsoft para listar os projetos do OneDrive.<br><button class="btn" data-acao="entrar">Entrar</button></div>`;
    } else if (S.odErro && S.odErro !== 'login' && S.odErro !== 'config') {
      h += `<div class="aviso erro">OneDrive: ${esc(S.odErro)} <button class="btn sec" data-acao="atualizar">Tentar de novo</button></div>`;
    }
    if (S.prodErro && !S.prod) h += `<div class="aviso erro">Cadastro de peças: ${esc(S.prodErro)} <button class="btn sec" data-acao="atualizar">Tentar de novo</button></div>`;
    return h;
  }
  const vazioOD = () => `<div class="vazio">${S.carregandoOD ? 'Lendo o OneDrive…' : 'Entre com a conta Microsoft para ver as pranchas.'}</div>`;

  function estadoOD() {
    if (S.carregandoOD) return { cor: 'lendo', txt: `OneDrive: lendo… ${S.progresso || ''}` };
    if (S.odErro && S.odErro !== 'config') return { cor: 'erro', txt: S.odErro === 'login' ? 'OneDrive: entrar de novo' : 'OneDrive: erro na leitura' };
    if (S.cat) return { cor: 'ok', txt: `OneDrive ${dataHora(S.odEm)} · ${S.cat.docs.length} pranchas · ${S.cat.modulos.size} módulos` };
    return { cor: 'erro', txt: 'OneDrive: não carregado' };
  }
  function estadoProd() {
    if (S.carregandoProd) return { cor: 'lendo', txt: 'Cadastro: lendo…' };
    if (S.prod) return { cor: 'ok', txt: `Cadastro: ${S.prod.total} peças` + (S.prodBruto && Array.isArray(S.prodBruto.cron) ? ` · cronograma ${S.prodBruto.cron.length} produtos` : '') };
    return { cor: 'erro', txt: 'Cadastro: não carregado' };
  }
  function estadoEsq() {
    const n = cadernosAtuais().length; if (!n) return null;
    if (S.esqLendo) return { cor: 'lendo', txt: 'Esquadrias: ' + S.esqLendo.txt };
    if (S.esqErro) return { cor: 'erro', txt: 'Esquadrias: ' + S.esqErro };
    if (S.esq) return { cor: S.esqFaltam ? 'lendo' : 'ok', txt: `Esquadrias: ${S.esq.porModulo.size} módulos · ${n} caderno${n === 1 ? '' : 's'}` };
    return { cor: 'erro', txt: 'Esquadrias: caderno ainda não lido' };
  }
  function statusHtml() {
    const o = estadoOD(), p = estadoProd(), q = estadoEsq();
    return `<div class="st-l"><span class="pt ${o.cor}"></span><span>${esc(o.txt)}</span></div>
      <div class="st-l"><span class="pt ${p.cor}"></span><span>${esc(p.txt)}</span></div>
      ${q ? `<div class="st-l"><span class="pt ${q.cor}"></span><span>${esc(q.txt)}</span></div>` : ''}
      <button class="st-btn" data-acao="atualizar">${ic('atualizar', 14)} Atualizar</button>`;
  }
  function renderStatus() {
    const s = $('#status'); if (s) s.innerHTML = statusHtml();
    const i = $('#status-ini'); if (i) i.innerHTML = statusHtml();
  }

  /* ───────── telas ───────── */
  function telaInicio() {
    const H = S._hoje, mods = modulosConhecidos();
    let h = cab('Visão geral', `${esc(C.OBRA)} · projetos do OneDrive`) + avisos();
    const kpi = (n, rot, href) => `<a class="kpi" href="${href}"><b>${n == null ? '—' : n}</b><span>${rot}</span></a>`;
    h += `<div class="kpis">${kpi(S.cat ? S.cat.raios.size : null, 'Raios<span class="sem-cel"> no projeto</span>', '#/projetos')}${kpi(S.cat || S.prod ? mods.length : null, 'Módulos', '#/modulos')}
      ${kpi(S.cat ? S.cat.docs.filter(d => d.ultima).length : null, 'Pranchas<span class="sem-cel"> (revisão atual)</span>', '#/docs')}${kpi(S.prod ? S.prod.total : null, 'Peças<span class="sem-cel"> cadastradas</span>', '#/modulos')}</div>`;
    if (S.prodBruto && Array.isArray(S.prodBruto.cron)) {
      // só quem entra ou sai da linha hoje; o resto da linha fica num link discreto
      const lista = [...H.keys()].sort((a, b) => { const x = H.get(a), y = H.get(b); return (y.entraHoje - x.entraHoje) || ordemMod(a, b); });
      const nLinha = S._linha.size, MAX_CEL = 6;
      const nEntra = lista.filter(c => H.get(c).entraHoje).length, nSai = lista.length - nEntra;
      h += `<section class="bloco bloco-hoje"><div class="bl-cab"><h2>Hoje na produção <span class="n">${lista.length ? [nEntra ? nEntra + ' entra(m)' : '', nSai ? nSai + ' sai(em)' : ''].filter(Boolean).join(' · ') : 'nenhum módulo entra ou sai hoje'}</span></h2></div>
        ${lista.length ? `<div class="hoje-faixa">${lista.map((c, n) => { const i = infoModulo(c), x = H.get(c); return `<a class="hcard${x.saiHoje && !x.entraHoje ? ' sai' : ''}${n >= MAX_CEL ? ' extra' : ''}" href="#/m/${encodeURIComponent(c)}">${seloHoje(x)}<b>${esc(c)}</b><small>${i.ultimas.length} pranchas · ${i.nPecas ? i.nPecas + ' peças' : 'sem peças'}</small></a>`; }).join('')}
          ${lista.length > MAX_CEL ? `<a class="hcard hmais" href="#/modulos?sit=hoje"><b>+${lista.length - MAX_CEL}</b><small>ver todos</small></a>` : ''}</div>` : ''}
        ${nLinha ? `<a class="linha-lnk" href="#/modulos?sit=linha">${nLinha} módulo(s) na linha de produção agora · ver lista</a>` : ''}</section>`;
    }
    const rec = S.cat ? S.recentes.map(doc).filter(Boolean).slice(0, 6) : [];
    h += `<div class="duas">
      <section class="bloco"><h2>Últimos documentos abertos</h2>${rec.length ? `<div class="lista">${rec.map(d => linhaDoc(d, { hist: false })).join('')}</div>` : '<div class="vazio">As pranchas que você abrir aparecem aqui.</div>'}</section>
      <section class="bloco"><div class="bl-cab"><h2>Atualizações recentes</h2><a class="lnk" href="#/revisoes">Histórico</a></div>${atualizacoes(7)}</section></div>`;
    const favs = [...S.favs].sort(ordemMod);
    h += `<div class="duas">
      <section class="bloco"><div class="bl-cab"><h2>Favoritos</h2>${favs.length ? '<a class="lnk" href="#/favoritos">Ver todos</a>' : ''}</div>${favs.length ? `<div class="fav-chips">${favs.map(c => `<a class="fchip" href="#/m/${encodeURIComponent(c)}">★ ${esc(c)}</a>`).join('')}</div>` : '<div class="vazio">Toque na estrela de um módulo para guardar aqui.</div>'}</section>
      <section class="bloco"><h2>Sincronização</h2><div class="status-bloco" id="status-ini">${statusHtml()}</div></section></div>`;
    return h;
  }

  // o que mudou por último no OneDrive (data do arquivo); só dados reais
  function atualizacoes(n, chave) {
    if (!S.cat) return vazioOD();
    const todas = S.cat.docs.filter(d => d.ultima && d.data).sort((a, b) => b.data.localeCompare(a.data));
    const lista = chave && S.mais[chave] ? todas.slice(0, n * 4) : todas.slice(0, n);
    let h = `<div class="atu">${lista.map(d => {
      const ant = revisoesDe(d).find(r => r !== d && !r.ultima);
      return `<div class="atu-l" role="link" tabindex="0" data-ver="${esc(d.id)}" data-doc="${esc(d.id)}"><span class="ponto ${ant ? 'rev' : 'novo'}"></span>
        <div class="tx"><div class="nm">${esc(ondeDoc(d))} · ${esc(T[d.tipo].nome)} ${esc(d.revTxt)}${ant ? ' substitui ' + esc(ant.revTxt) : ''}</div>
        <div class="sub">${esc(quando(d.data))} · ${esc(d.nome)}</div></div></div>`;
    }).join('')}</div>`;
    if (chave && !S.mais[chave] && todas.length > n) h += `<button class="mostrar" data-mais="${esc(chave)}">Mostrar mais</button>`;
    return h;
  }

  function telaProjetos() {
    const H = S._hoje;
    let h = cab('Projetos', `${esc(C.OBRA)}${S.cat ? ' · ' + S.cat.raios.size + ' raios' : ''}`) + avisos();
    if (!S.cat) return h + `<div class="bloco">${vazioOD()}</div>`;
    h += `<section class="bloco proj"><div class="rot">PROJETO</div><div class="proj-nome">${esc(C.OBRA)}</div>
      <div class="sub">Pasta do OneDrive · lida em ${esc(dataHora(S.odEm))} · ${S.cat.docs.filter(d => d.ultima).length} pranchas</div>
      ${S.raiz && S.raiz.webUrl ? `<div class="btns" style="margin-top:10px"><button class="btn sec" data-abrir="${esc(S.raiz.webUrl)}">Abrir a pasta no OneDrive</button></div>` : ''}</section>`;
    const mods = modulosConhecidos();
    h += `<div class="grade-raios">${raiosOrdenados().map(r => {
      const ms = mods.filter(c => infoModulo(c).raio === r.raio);
      const nd = S.cat.docs.filter(d => d.ultima && d.raio === r.raio).length;
      const nh = ms.filter(c => S._linha.has(c)).length;
      const nr = r.docs.map(doc).filter(d => d && d.ultima).length + cadsDoRaio(r.raio).length;
      return `<section class="bloco rcard"><h2>Raio ${esc(r.raio)} · ${esc(r.nome)}</h2>
        <div class="rc-num"><span><b>${ms.length}</b> módulos</span><span><b>${nd}</b> pranchas</span><span><b class="az">${nh}</b> na linha</span></div>
        <div class="btns"><a class="btn" href="#/modulos?raio=${encodeURIComponent(r.raio)}">Ver módulos</a>
          <a class="btn sec" href="#/docs?raio=${encodeURIComponent(r.raio)}&escopo=raio">Documentos do raio (${nr})</a></div></section>`;
    }).join('')}</div>`;
    if (S.cat.geral.length) h += `<section class="bloco rcard"><h2>Geral <span class="n">sem raio nem módulo no nome</span></h2>
      <div class="btns"><a class="btn sec" href="#/docs?raio=geral">Ver ${S.cat.geral.map(doc).filter(d => d && d.ultima).length} documento(s)</a></div></section>`;
    return h;
  }

  function telaModulos() {
    const f = S.fm, H = S._hoje;
    let h = cab('Módulos', `${esc(C.OBRA)} · quem entra ou sai da linha hoje fica destacado e primeiro`) + avisos();
    const raios = raiosOrdenados();
    h += `<div class="filtros ${S.amb ? 'f6' : 'f4'}">
      ${filtro('fm.raio', 'Raio', [['', 'Todos os raios'], ...raios.map(r => [r.raio, `Raio ${r.raio} · ${r.nome}`])], f.raio)}
      ${filtro('fm.doc', 'Documento', [['', 'Todos'], ['ARQ', 'Com arquitetônico (3D)'], ['HID', 'Com hidrossanitário'], ['ELE', 'Com elétrico'], ['falta', 'Faltando ARQ, HID ou ELE'], ['ESQ', 'Com esquadrias'], ['semESQ', 'Sem esquadrias no caderno']], f.doc)}
      ${filtro('fm.sit', 'Situação', [['', 'Todos'], ['hoje', 'Entra ou sai hoje'], ['linha', 'Na linha de produção'], ['fav', 'Favoritos'], ['compecas', 'Com peças cadastradas'], ['sempecas', 'Sem peças cadastradas']], f.sit)}
      ${filtro('fm.ordem', 'Ordenar', [['codigo', 'Código'], ['pranchas', 'Mais pranchas'], ['recente', 'Atualizado por último']], f.ordem)}
      ${S.amb ? filtro('fm.amb', 'Ambiente', [['', 'Todos'], ...(f.amb.startsWith('~') ? [[f.amb, `“${f.amb.slice(1)}” (busca)`]] : []),
        ...VP_AMB.nomes(S.amb).map(([n, q]) => [n, `${VP_AMB.bonito(n)} (${q})`]), ['semnome', 'Sem nome (sem arquitetônico)']], f.amb) : ''}</div>`;
    const ambSet = S.amb && f.amb && f.amb !== 'semnome' ? (f.amb.startsWith('~') ? VP_AMB.filtroTermo(S.amb, f.amb.slice(1)) : null) : null;
    const lista = modulosConhecidos().map(infoModulo).filter(i => {
      if (S.amb && f.amb === 'semnome' && i.amb.length) return false;
      if (ambSet && !ambSet.has(i.codigo)) return false;
      if (S.amb && f.amb && f.amb !== 'semnome' && !ambSet && !i.amb.some(a => a[0] === f.amb)) return false;
      if (f.raio && i.raio !== f.raio) return false;
      if (f.doc === 'falta' && ['ARQ', 'HID', 'ELE'].every(t => i.tem.has(t))) return false;
      if (['ARQ', 'HID', 'ELE'].includes(f.doc) && !i.tem.has(f.doc)) return false;
      if (f.doc === 'ESQ' && !i.esq.length) return false;
      if (f.doc === 'semESQ' && i.esq.length) return false;
      if (f.sit === 'hoje' && !H.has(i.codigo)) return false;
      if (f.sit === 'linha' && !S._linha.has(i.codigo)) return false;
      if (f.sit === 'fav' && !S.favs.has(i.codigo)) return false;
      if (f.sit === 'sempecas' && i.nPecas) return false;
      if (f.sit === 'compecas' && !i.nPecas) return false;
      return true;
    });
    const ord = {
      codigo: (a, b) => ordemMod(a.codigo, b.codigo),
      pranchas: (a, b) => (b.ultimas.length - a.ultimas.length) || ordemMod(a.codigo, b.codigo),
      recente: (a, b) => String(b.ultimaData).localeCompare(String(a.ultimaData)) || ordemMod(a.codigo, b.codigo)
    }[f.ordem] || ((a, b) => ordemMod(a.codigo, b.codigo));
    const ordenar = l => l.sort((a, b) => (H.has(b.codigo) - H.has(a.codigo)) || ord(a, b));
    const nHoje = lista.filter(i => H.has(i.codigo)).length, nLin = lista.filter(i => S._linha.has(i.codigo)).length;
    const ambTxt = S.amb && f.amb ? (f.amb === 'semnome' ? 'Sem nome de ambiente · ' : `Ambiente: ${esc(f.amb.startsWith('~') ? '“' + f.amb.slice(1) + '”' : VP_AMB.bonito(f.amb))} · `) : '';
    h += `<div class="resumo">${ambTxt}${lista.length} módulo(s)${nHoje ? ` · <b>${nHoje} entra(m) ou sai(em) hoje</b>` : ''}${nLin ? ` · ${nLin} na linha` : ''}${S.cat ? '' : ' · lista do OneDrive não carregada'}</div>`;
    if (!lista.length) return h + '<div class="bloco"><div class="vazio">Nenhum módulo com esses filtros.</div></div>';
    if (!f.raio && f.ordem === 'codigo') {
      const grupos = new Map();
      lista.forEach(i => { const r = i.raio || '—'; if (!grupos.has(r)) grupos.set(r, []); grupos.get(r).push(i); });
      [...grupos.keys()].sort().forEach(r => {
        const g = ordenar(grupos.get(r)), nome = r === '—' ? 'Sem raio identificado' : `Raio ${esc(r)} · ${esc((S.cat && S.cat.raios.get(r) || {}).nome || g[0].raioNome || '')}`;
        h += `<section class="bloco"><h2>${nome} <span class="n">${g.length} módulos</span></h2><div class="grade-mc">${g.map(cartaoMod).join('')}</div></section>`;
      });
    } else h += `<section class="bloco"><div class="grade-mc">${ordenar(lista).map(cartaoMod).join('')}</div></section>`;
    return h;
  }

  function telaDocs() {
    const f = S.fd;
    let h = cab('Documentos', 'Todas as pranchas do OneDrive, por categoria') + avisos();
    if (!S.cat) return h + `<div class="bloco">${vazioOD()}</div>`;
    const tipos = [...new Set(S.cat.docs.map(d => d.tipo))].sort(ordemTipo);
    h += `<div class="filtros f6">
      ${campoTexto('fd.q', 'Buscar', f.q, 'nome, módulo ou painel', 'f-docq')}
      ${filtro('fd.raio', 'Raio', [['', 'Todos os raios'], ...raiosOrdenados().map(r => [r.raio, `Raio ${r.raio} · ${r.nome}`]), ['geral', 'Geral (sem raio)']], f.raio)}
      ${filtro('fd.escopo', 'Abrangência', [['', 'Tudo'], ['modulo', 'Pranchas de módulo'], ['raio', 'Documentos do raio']], f.escopo)}
      ${filtro('fd.cat', 'Categoria', [['', 'Todas'], ...tipos.map(t => [t, T[t].nome])], f.cat)}
      ${filtro('fd.rev', 'Revisão', [['atuais', 'Só a revisão atual'], ['todas', 'Atual + antigas']], f.rev)}
      ${filtro('fd.ordem', 'Ordenar', [['data', 'Mais recentes'], ['nome', 'Nome'], ['modulo', 'Módulo']], f.ordem)}</div>`;
    const k = chaveBusca(f.q);
    const docs = S.cat.docs.filter(d => {
      if (f.rev !== 'todas' && !d.ultima) return false;
      if (f.raio === 'geral' && (d.raio || d.modulos.length)) return false;
      if (f.raio && f.raio !== 'geral' && d.raio !== f.raio && !(!d.raio && d.modulos.some(c => infoModulo(c).raio === f.raio))
        && !(d.tipo === 'ESQ' && S.esq && (S.esq.raiosDoCad.get(d.id) || []).includes(f.raio))) return false;
      if (f.escopo === 'modulo' && !d.modulos.length) return false;
      if (f.escopo === 'raio' && d.modulos.length) return false;
      if (f.cat && d.tipo !== f.cat) return false;
      if (k && !(chaveBusca(d.nome).includes(k) || d.paineis.some(x => chaveBusca(x).includes(k)) || d.modulos.some(x => chaveBusca(x).includes(k)))) return false;
      return true;
    });
    const ordenar = {
      data: (a, b) => String(b.data).localeCompare(String(a.data)),
      nome: (a, b) => a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true }),
      modulo: (a, b) => ordemMod(a.modulos[0] || 'ZZ', b.modulos[0] || 'ZZ') || a.nome.localeCompare(b.nome, 'pt-BR', { numeric: true })
    }[f.ordem];
    const antigasOcultas = f.rev === 'todas' ? 0 : S.cat.docs.length - S.cat.docs.filter(d => d.ultima).length;
    h += `<div class="resumo">${docs.length} documento(s)${antigasOcultas ? ` · ${antigasOcultas} revisões antigas escondidas (veja pelo relógio de cada prancha)` : ''}</div>`;
    if (!docs.length) return h + '<div class="bloco"><div class="vazio">Nenhum documento com esses filtros.</div></div>';
    const chave = 'docs:' + [f.q, f.raio, f.escopo, f.cat, f.rev, f.ordem].join('|');
    h += `<section class="bloco"><div class="lista-cab"><span>Nome</span><span>Módulo</span><span>Data</span><span>Tamanho</span><span>Revisão</span></div>${porTipo(docs, chave, { ordenar, tabela: true, limite: 30 })}</section>`;
    return h;
  }

  function telaRevisoes() {
    let h = cab('Histórico de revisões', 'O que mudou na pasta do OneDrive') + avisos();
    if (!S.cat) return h + `<div class="bloco">${vazioOD()}</div>`;
    h += `<section class="bloco"><h2>Atualizações recentes</h2>${atualizacoes(10, 'rev-atu')}</section>`;
    const grupos = [...S.cat.porCodigo.values()].filter(l => l.length > 1).map(l => l.find(d => d.ultima) || l[0])
      .sort((a, b) => String(b.data).localeCompare(String(a.data)));
    const lim = S.mais.revTab ? grupos.length : 40;
    h += `<section class="bloco"><h2>Documentos com mais de uma revisão <span class="n">${grupos.length}</span></h2>
      <div class="rv-cab"><span>Documento</span><span>Módulo</span><span>Atual</span><span>Anteriores</span><span>Alterado</span></div>
      <div class="rv">${grupos.slice(0, lim).map(d => `<div class="rv-l" role="link" tabindex="0" data-ver="${esc(d.id)}" data-doc="${esc(d.id)}">
        <span class="rv-nome">${esc(d.nome)}</span><span class="rv-mod">${esc(ondeDoc(d))}</span><span class="rv-at">${esc(d.revTxt)}</span>
        <span class="rv-ant">${esc(revisoesDe(d).filter(r => r !== d).map(r => r.revTxt).join(', '))}</span><span class="rv-data">${esc(soData(d.data))}</span></div>`).join('')}</div>
      ${grupos.length > lim ? `<button class="mostrar" data-mais="revTab">Mostrar mais ${grupos.length - lim}</button>` : ''}</section>`;
    return h;
  }

  function telaFavoritos() {
    const favs = [...S.favs].sort(ordemMod);
    let h = cab('Favoritos', 'Módulos marcados com a estrela') + avisos();
    h += favs.length ? `<section class="bloco"><div class="grade-mc">${favs.map(c => cartaoMod(infoModulo(c))).join('')}</div></section>`
      : '<div class="bloco"><div class="vazio">Toque na estrela de um módulo (em Módulos ou dentro do módulo) para guardar aqui.</div></div>';
    return h;
  }

  function telaMais() {
    const itens = [['#/revisoes', 'Histórico de revisões', 'historico'], ['#/favoritos', 'Favoritos', 'favoritos'], ['#/ler', 'Ler etiqueta', 'camera'],
      ['#/etiquetas', 'Etiquetas', 'etiqueta'], ['#/config', 'Configurações', 'engrenagem']];
    return cab('Mais', '') + `<section class="bloco menu-mais">${itens.map(([href, rot, icone]) => `<a href="${href}">${ic(icone, 20)}<span>${rot}</span><b>›</b></a>`).join('')}</section>
      <section class="bloco"><h2>Sincronização</h2><div class="status-bloco" id="status-ini">${statusHtml()}</div></section>`;
  }

  function telaModulo(cod, realcePeca) {
    cod = P.normModulo(cod) || cod;
    if (S.fmodCod !== cod) { S.fmod = { q: '', cat: '', rev: 'atuais' }; S.fmodCod = cod; }
    const i = infoModulo(cod), hj = S._hoje.get(cod), ln = S._linha.get(cod), fav = S.favs.has(cod), f = S.fmod;
    const irmaos = i.m ? [...i.m.irmaos].sort(ordemMod) : [];
    let h = cab(esc(cod), `${i.raio ? 'Raio ' + esc(i.raio) + (i.raioNome ? ' · ' + esc(i.raioNome) : '') + ' · ' : ''}${i.ultimas.length} pranchas · ${i.esq.length ? i.esq.length + ' esquadria' + (i.esq.length === 1 ? '' : 's') + ' · ' : ''}${i.nPecas ? i.nPecas + ' peças' : 'sem peças cadastradas'}`, {
      voltar: true,
      l2: i.amb.length ? esc(VP_AMB.completo(i.amb)) : '',
      selo: hj ? `<span class="selo-hoje${hj.entraHoje ? ' entra' : ' sai'}">${hj.entraHoje ? 'Entra na linha hoje' : 'Sai da linha hoje'}${hj.entraHoje && !hj.saiHoje ? ' · até ' + esc(hj.ateTxt) : ''}</span>`
        : ln ? `<span class="selo-linha">Na linha de produção · até ${esc(ln.ateTxt)}</span>` : '',
      acoes: `<button class="btn sec bfav${fav ? ' on' : ''}" data-fav="${esc(cod)}" aria-pressed="${fav}">★<span class="sem-cel"> Favorito</span></button>
        <a class="btn sec" href="#/etiquetas?m=${encodeURIComponent(cod)}">${ic('etiqueta', 18)}<span class="sem-cel"> Etiqueta</span></a>`
    });
    h += avisos();
    if (irmaos.length) h += `<div class="irmaos">${irmaos.map(x => `<a class="fchip" href="#/m/${encodeURIComponent(x)}">Mesma parede: ${esc(x)}</a>`).join('')}</div>`;
    const diverge = i.docs.filter(d => d.pastaDiverge);
    if (diverge.length) h += `<div class="aviso">${diverge.length} prancha(s) deste módulo estão numa pasta com outro código (pasta ≠ nome do arquivo). Conferir com o projetista.</div>`;

    const pLida = realcePeca && pecaPorId(realcePeca);
    if (pLida) h += `<div class="bloco"><h2>Peça lida</h2><div class="lista">${itemPeca(pLida, true)}</div></div>`;

    // filtros do módulo
    const temCad = cadernosAtuais().length > 0;
    const tiposMod = [...new Set([...i.ultimas.map(d => d.tipo), ...(temCad ? ['ESQ'] : [])])].sort(ordemTipo);
    const conta = t => t === 'ESQ' ? i.esq.length : i.ultimas.filter(d => d.tipo === t).length;
    const nomeCat = t => t === 'ESQ' ? 'Esquadrias' : T[t].nome;
    h += `<div class="filtros f3">${campoTexto('fmod.q', 'Buscar neste módulo', f.q, 'nome do arquivo ou painel', 'f-modq')}
      ${filtro('fmod.cat', 'Categoria', [['', 'Todas'], ...tiposMod.map(t => [t, `${nomeCat(t)} (${conta(t)})`])], f.cat)}
      ${filtro('fmod.rev', 'Revisão', [['atuais', 'Só a revisão atual'], ['todas', 'Atual + antigas']], f.rev)}</div>`;
    const k = chaveBusca(f.q);
    const docs = i.docs.filter(d => (f.rev === 'todas' || d.ultima) && (!f.cat || d.tipo === f.cat) &&
      (!k || chaveBusca(d.nome).includes(k) || d.paineis.some(x => chaveBusca(x).includes(k))));
    const lateral = `<aside class="cats" aria-label="Categorias"><div class="rot">CATEGORIAS</div>
      ${[['', 'Todas', i.ultimas.length], ...tiposMod.map(t => [t, nomeCat(t), conta(t)])].map(([t, rot, n]) => `<button class="cat${f.cat === t ? ' on' : ''}" data-fcat="${t}"><span>${esc(rot)}</span><span class="n">${n}</span></button>`).join('')}</aside>`;
    h += `<div class="mod-corpo">${S.cat && i.ultimas.length ? lateral : ''}<div class="mod-docs">`;
    // ordem: ARQ → HID → ELE → ESQUADRIAS → o resto
    const soEsq = f.cat === 'ESQ', esqH = !S.cat || (f.cat && !soEsq) ? '' : blocoEsq(i, k);
    const vis = soEsq ? [] : docs, oEsq = T.ESQ.ordem;
    h += `<section class="bloco"><h2>${soEsq ? 'Esquadrias do módulo' : 'Pranchas do módulo'} <span class="n">${soEsq ? i.esq.length : docs.filter(d => d.ultima).length}</span></h2>`;
    if (!S.cat) h += vazioOD();
    else {
      if (!soEsq && !i.docs.length) h += '<div class="vazio">Nenhuma prancha com este código no nome.</div>';
      else if (!soEsq && !docs.length && !esqH) h += '<div class="vazio">Nenhuma prancha com esse filtro neste módulo.</div>';
      const antes = vis.filter(d => T[d.tipo].ordem < oEsq), depois = vis.filter(d => T[d.tipo].ordem > oEsq);
      h += (antes.length ? porTipo(antes, 'mod:' + cod) : '') + esqH + (depois.length ? porTipo(depois, 'mod:' + cod) : '');
    }
    h += '</section>';
    const doRaio = [...(S.cat && i.raio && S.cat.raios.get(i.raio) ? S.cat.raios.get(i.raio).docs.map(doc).filter(d => d && (f.rev === 'todas' || d.ultima)) : []),
      ...cadsDoRaio(i.raio)];
    if (doRaio.length) h += `<section class="bloco"><h2>Documentos do raio ${esc(i.raio)} <span class="n">${doRaio.filter(d => d.ultima).length}</span></h2>${porTipo(doRaio, 'mraio:' + i.raio)}</section>`;

    // componentes (cadastro): no fim, fechados; abrem sozinhos quando veio de uma peça lida
    const aberto = S.compAberto.has(cod) || !!pLida;
    h += `<details class="bloco comp" data-comp="${esc(cod)}" ${aberto ? 'open' : ''}><summary><h2>Componentes do módulo <span class="n">${i.nPecas} peça(s) no cadastro</span></h2></summary>`;
    if (!S.prod) h += `<div class="vazio">${S.carregandoProd ? 'Lendo o cadastro…' : 'Cadastro de peças indisponível.'}</div>`;
    else if (!i.produtos.length) h += '<div class="vazio">Nenhum produto deste módulo no cadastro.</div>';
    else i.produtos.forEach(pr => {
      h += `<h3>${esc(pr.id_produto)}${pr.nome_produto ? ' · ' + esc(pr.nome_produto) : ''}${pr.data_programada ? ' · programado ' + esc(pr.data_programada) : ''}</h3>
        <div class="lista">${pr.pecas.map(p => itemPeca(p, realcePeca && P.norm(p.id_peca) === P.norm(realcePeca))).join('')}</div>`;
    });
    h += '</details></div></div>';
    return h;
  }

  function telaPeca(id) {
    const p = pecaPorId(id);
    let h = cab(esc(p ? (p.nome_peca || id) : id), esc(id), { voltar: true }) + avisos();
    if (!p) return h + `<div class="bloco"><div class="vazio">${S.carregandoProd ? 'Lendo o cadastro…' : 'Peça não encontrada no cadastro.'}</div></div>`;
    const { modulo, idProduto, pr } = contextoPeca(p);
    const linha = (r, v) => v ? `<div class="item" style="cursor:default"><div class="tx"><div class="sub">${r}</div><div class="nm">${v}</div></div></div>` : '';
    h += `<div class="bloco"><div class="lista">
      ${linha('OP (serial)', esc(p.serial || ''))}
      ${linha('Módulo', modulo ? `<a href="#/m/${encodeURIComponent(modulo)}">${esc(modulo)}</a>` : '')}
      ${linha('Produto', esc(idProduto || ''))}
      ${linha('Situação', statusTxt(p))}
      ${linha('Fabricação', esc(p.data_fabricacao || ''))}
      ${linha('Setor de fabricação', esc(p.setor_fabrica || ''))}</div>
      <div class="btns" style="margin-top:10px">${modulo ? `<a class="btn" href="#/m/${encodeURIComponent(modulo)}?peca=${encodeURIComponent(p.id_peca)}">Todos os componentes do módulo</a>` : ''}
      ${p.serial ? `<a class="btn sec" href="#/etiquetas?p=${encodeURIComponent(p.id_peca)}">Etiqueta da peça</a>` : ''}</div></div>`;
    h += `<div class="bloco"><h2>Pranchas desta peça <span class="n">${pr.como === 'painel' ? 'pelo código ' + esc(pr.chave) : pr.como === 'tipo' ? 'pelo tipo ' + esc(pr.chave) : ''}</span></h2>`;
    h += !S.cat ? vazioOD()
      : pr.docs.length ? listaDocs(ultimasPrimeiro(pr.docs), 'peca:' + id) : '<div class="vazio">Nenhuma prancha ligada a esta peça pelo nome do arquivo. Veja as pranchas do módulo.</div>';
    return h + '</div>';
  }

  function telaBusca(q) {
    const k = chaveBusca(q);
    if (!k) return telaInicio();
    let h = cab(`Busca: “${esc(q)}”`, 'Módulos, raios, ambientes, peças, OP, esquadrias e pranchas', { voltar: true }) + avisos();
    const antes = h;
    const pOP = S.prod && S.prod.porSerial.get(String(q).trim().toUpperCase());
    if (pOP) h += `<div class="bloco"><h2>OP ${esc(q)}</h2><div class="lista">${itemPeca(pOP)}</div></div>`;
    const mods = modulosConhecidos().filter(c => chaveBusca(c).includes(k));
    if (mods.length) h += `<div class="bloco"><h2>Módulos <span class="n">${mods.length}</span></h2><div class="grade-mc">${mods.slice(0, 60).map(c => cartaoMod(infoModulo(c))).join('')}</div></div>`;
    const rs = raiosDaBusca(q);
    if (rs.length) h += `<div class="bloco"><h2>Raios <span class="n">${rs.length}</span></h2>${rs.map(r => `<div class="raio-l">
        <div class="raio-tx"><b>Raio ${esc(r.raio)} · ${esc(r.nome)}</b><span class="sub">${r.nMods || r.nDocs ? `${r.nMods} módulo(s) · ${r.nDocs} prancha(s)` : PASTA_VAZIA}</span></div>
        ${r.nMods ? `<a class="btn mini" href="${linkRaio(r)}">Ver módulos</a>` : ''}${r.nDocs ? `<a class="btn mini sec" href="#/docs?raio=${encodeURIComponent(r.raio)}">Pranchas</a>` : ''}</div>`).join('')}</div>`;
    if (S.amb) {
      const r = VP_AMB.buscar(S.amb, q);
      if (r.mods.length) {
        const lim = S.mais.buscaAmb ? r.mods.length : 60;
        h += `<div class="bloco"><h2>Ambientes <span class="n">${r.mods.length} módulo(s)</span></h2><div class="sub" style="margin:-4px 0 10px">${r.nomes.map(n => esc(VP_AMB.bonito(n))).join(' · ')} · nome escrito na planta de acabamentos</div>
          <div class="grade-mc">${r.mods.slice(0, lim).map(c => cartaoMod(infoModulo(c))).join('')}</div>${r.mods.length > lim ? `<button class="mostrar" data-mais="buscaAmb">Mostrar mais ${r.mods.length - lim}</button>` : ''}</div>`;
      }
    }
    if (S.prod) {
      const pecas = [...S.prod.porId.values()].filter(p => [p.id_peca, p.nome_peca, p.serial].some(v => chaveBusca(v).includes(k)));
      if (pecas.length) {
        const lim = S.mais.buscaPecas ? pecas.length : 30;
        h += `<div class="bloco"><h2>Peças do cadastro <span class="n">${pecas.length}</span></h2><div class="lista">${pecas.slice(0, lim).map(p => itemPeca(p)).join('')}</div>${pecas.length > lim ? `<button class="mostrar" data-mais="buscaPecas">Mostrar mais ${pecas.length - lim}</button>` : ''}</div>`;
      }
    }
    if (S.esq) {
      const cods = [...S.esq.codigos.values()].filter(c => chaveBusca(c.cod).includes(k) || chaveBusca(c.desc).includes(k))
        .sort((a, b) => a.cod.localeCompare(b.cod, 'pt-BR', { numeric: true }));
      if (cods.length) {
        const lim = S.mais.buscaEsq ? cods.length : 20;
        h += `<div class="bloco"><h2>Esquadrias <span class="n">${cods.length}</span></h2><div class="lista">${cods.slice(0, lim).map(c => {
          const mods = [...c.mods.keys()].sort(ordemMod);
          return linhaEsq({ cod: c.cod, desc: c.desc, tipo: c.tipo, larg: c.larg, alt: c.alt, pag: c.pag, ate: c.ate, cad: c.cad, qtd: c.un })
            .replace(/<\/div>$/, '') + `<div class="esq-mods">${mods.slice(0, 40).map(m => `<a class="fchip" href="#/m/${encodeURIComponent(m)}?cat=ESQ">${esc(m)} · ${c.mods.get(m)}×</a>`).join('')}${mods.length > 40 ? `<span class="sub">+${mods.length - 40}</span>` : ''}${!mods.length ? '<span class="sub">só na lista do raio (sem módulo no caderno)</span>' : ''}</div></div>`;
        }).join('')}</div>${cods.length > lim ? `<button class="mostrar" data-mais="buscaEsq">Mostrar mais ${cods.length - lim}</button>` : ''}</div>`;
      }
    }
    if (S.cat) {
      const docs = S.cat.docs.filter(d => d.ultima &&
        (chaveBusca(d.nome).includes(k) || d.paineis.some(x => chaveBusca(x).includes(k)) || d.modulos.some(x => chaveBusca(x).includes(k))));
      if (docs.length) h += `<div class="bloco"><h2>Pranchas <span class="n">${docs.length}</span></h2>${porTipo(docs, 'busca:' + k, { limite: 20 })}</div>`;
    }
    if (h === antes) h += `<div class="bloco"><div class="vazio">Nada encontrado para “${esc(q)}”. Tente o código do módulo (MI-1-05), o raio (cozinha, guarita), o ambiente (parlatório, copa), a peça ou a OP.</div></div>`;
    return h;
  }

  function telaLeitor() {
    return cab('Ler etiqueta', 'Código de barras da peça (OP), etiqueta de módulo ou QR', { voltar: true }) + avisos() +
      `<div class="bloco"><div id="reader"></div>
      <form class="manual" data-form="manual"><input id="manual" placeholder="Ou digite: OP, MI-1-05, E-A01-MI04" autocomplete="off" inputmode="text"><button class="btn">Ir</button></form>
      <div id="leituras" class="sub" style="margin-top:8px"></div></div>`;
  }

  function resolverLeitura(t) {
    const u = t.match(/#\/(m|p)\/([^?#&]+)/);
    if (u) { location.hash = '#/' + u[1] + '/' + u[2]; return; }
    const limpo = VP_LEITOR.limpar(t);
    const reg = $('#leituras'); if (reg) reg.innerHTML = `Última leitura: <b>${esc(limpo)}</b>`;
    if (S.prod) {
      const p = S.prod.porSerial.get(limpo.toUpperCase()) || S.prod.porId.get(P.norm(limpo));
      if (p) {
        const { modulo } = contextoPeca(p);
        location.hash = modulo ? '#/m/' + encodeURIComponent(modulo) + '?peca=' + encodeURIComponent(p.id_peca) : '#/p/' + encodeURIComponent(p.id_peca);
        return;
      }
    }
    if (P.ehModulo(limpo)) { location.hash = '#/m/' + encodeURIComponent(P.normModulo(limpo)); return; }
    if (!S.prod && /^\d+$/.test(limpo)) toast('OP lida, mas o cadastro de peças ainda não carregou.');
    location.hash = '#/busca?q=' + encodeURIComponent(limpo);
  }

  /* etiquetas */
  const SEL = { mods: new Set(), pecas: new Set(), aba: 'mod', filtro: '' };
  function telaEtiquetas(params) {
    if (params.get('m')) { SEL.aba = 'mod'; SEL.mods = new Set([P.normModulo(params.get('m')) || params.get('m')]); }
    if (params.get('p')) { SEL.aba = 'peca'; SEL.pecas = new Set([params.get('p')]); SEL.filtro = ''; }
    let h = cab('Etiquetas', '100 × 50 mm · mesma impressora do app de produção', { voltar: true });
    h += `<div class="chips"><button class="chip ${SEL.aba === 'mod' ? 'on' : ''}" data-aba="mod">Módulos</button><button class="chip ${SEL.aba === 'peca' ? 'on' : ''}" data-aba="peca">Peças (igual ao app de produção)</button></div>`;
    h += `<div class="bloco"><label class="campo"><span>Filtrar</span><input id="etq-filtro" value="${esc(SEL.filtro)}" placeholder="${SEL.aba === 'mod' ? 'ex.: MI-1, CL-1-1' : 'módulo, nome, ID ou OP'}"></label>`;
    let lista = [];
    const k = chaveBusca(SEL.filtro);
    if (SEL.aba === 'mod') {
      lista = modulosConhecidos().filter(c => !k || chaveBusca(c).includes(k));
      h += `<div class="btns"><button class="btn sec" data-acao="etq-todos">Marcar ${lista.length} visíveis</button><button class="btn sec" data-acao="etq-nenhum">Desmarcar</button>
        <button class="btn" data-acao="etq-imprimir">${ic('etiqueta', 18)} Imprimir ${SEL.mods.size}</button></div>`;
      const primeiro = [...SEL.mods][0];
      if (primeiro) h += `<h3>Prévia</h3><div class="etq-prev">${VP_ETQ.previa(VP_ETQ.htmlModulo(infoModulo(primeiro)))}</div>`;
      h += `<div class="lista sel-lista" style="margin-top:8px">${lista.slice(0, 300).map(c => { const i = infoModulo(c); return `<label class="item"><input type="checkbox" data-selmod="${esc(c)}" ${SEL.mods.has(c) ? 'checked' : ''}><div class="tx"><div class="nm">${esc(c)}</div><div class="sub">${i.raio ? 'Raio ' + esc(i.raio) : ''} · ${i.nPecas} peça(s)</div></div></label>`; }).join('')}</div>`;
    } else {
      const todas = S.prod ? [...S.prod.porId.values()] : [];
      lista = todas.filter(p => !k || [p.id_peca, p.nome_peca, p.serial, p.produto].some(v => chaveBusca(v).includes(k)));
      if (!S.prod) h += '<div class="vazio">Cadastro de peças ainda não carregou.</div>';
      h += `<div class="btns"><button class="btn sec" data-acao="etq-todos">Marcar visíveis com OP</button><button class="btn sec" data-acao="etq-nenhum">Desmarcar</button>
        <button class="btn" data-acao="etq-imprimir">${ic('etiqueta', 18)} Imprimir ${SEL.pecas.size}</button></div>`;
      const primeiro = [...SEL.pecas].map(pecaPorId).find(Boolean);
      if (primeiro) h += `<h3>Prévia</h3><div class="etq-prev">${VP_ETQ.previa(VP_ETQ.htmlPeca(primeiro))}</div>`;
      h += `<div class="lista sel-lista" style="margin-top:8px">${lista.slice(0, 300).map(p => `<label class="item"><input type="checkbox" data-selpeca="${esc(p.id_peca)}" ${SEL.pecas.has(p.id_peca) ? 'checked' : ''} ${p.serial ? '' : 'disabled'}><div class="tx"><div class="nm">${esc(p.nome_peca || p.id_peca)}</div><div class="sub">${esc(p.id_peca)} · ${p.serial ? 'OP ' + esc(p.serial) : 'sem OP (não gera código)'}</div></div></label>`).join('')}</div>`;
      if (lista.length > 300) h += `<div class="vazio">Mostrando 300 de ${lista.length}. Use o filtro.</div>`;
    }
    SEL._visiveis = lista;
    return h + '</div>';
  }

  function telaConfig() {
    const cid = VP_AUTH.clientId();
    return cab('Configurações', `Conta e atualização · versão ${esc(C.VERSAO)}`, { voltar: true }) + avisos() + `
      <div class="bloco"><h2>Conta Microsoft</h2>
        <div class="sub">${VP_AUTH.temSessao() ? 'Conectado neste aparelho.' : 'Não conectado neste aparelho.'}</div>
        <div class="btns" style="margin-top:8px">${VP_AUTH.temSessao() ? '<button class="btn sec" data-acao="sair">Sair</button>' : `<button class="btn" data-acao="entrar" ${cid ? '' : 'disabled'}>Entrar</button>`}
          <button class="btn sec" data-acao="atualizar">${ic('atualizar', 18)} Atualizar agora</button></div>
        <div class="sub" style="margin-top:8px">Pasta lida: <code>${esc(C.PASTA)}</code></div>
        ${C.INDICE_AMBIENTES ? `<div class="sub" style="margin-top:4px">Nomes dos ambientes: <code>${esc(C.INDICE_AMBIENTES)}</code> · ${S.amb ? `${S.amb.size} módulo(s) com nome${S.ambEm ? ' · índice de ' + esc(quando(S.ambEm)) : ''}` : S.cat && !S.ambArq ? '<span class="tag falta">índice não encontrado na pasta</span>' : 'ainda não lido'}${S.ambErro ? ` <span class="tag falta">${esc(S.ambErro)}</span>` : ''}</div>` : ''}
        ${(C.PASTAS_EXTRA || []).map(x => { const st = S.extras.find(e => e.prefixo === x.prefixo); return `<div class="sub" style="margin-top:4px">Também: <code>${esc(x.caminho)}</code>${st ? (st.erro ? ` <span class="tag falta">${esc(st.erro)}</span>` : ` · ${st.n} arquivo(s)`) : ''}</div>`; }).join('')}</div>
      <div class="bloco"><h2>Sincronização</h2><div class="status-bloco" id="status-ini">${statusHtml()}</div></div>
      <div class="bloco"><h2>Login Microsoft (uma vez)</h2>
        ${C.CLIENT_ID ? `<div class="sub">Client ID configurado no app.</div>` : `<label class="campo"><span>ID do aplicativo (cliente)</span><input id="cid" value="${esc(cid)}" placeholder="00000000-0000-0000-0000-000000000000"></label><button class="btn" data-acao="salvar-cid">Salvar neste aparelho</button>`}
        <ol class="passos">
          <li>Criar a conta gratuita do Azure com a conta Microsoft pessoal (cria o "Diretório padrão").</li>
          <li>Entra ID → Registros de aplicativo → Novo registro. Nome: <code>Visia-Projetos</code>. Tipos de conta: <b>Somente contas pessoais da Microsoft</b>.</li>
          <li>URI de redirecionamento: plataforma <b>Aplicativo de página única (SPA)</b>, endereço <code>${esc(VP_AUTH.redirectUri())}</code></li>
          <li>Copiar o <b>ID do aplicativo (cliente)</b> e colar aqui.</li>
        </ol></div>
      <div class="bloco"><h2>Dados neste aparelho</h2><div class="sub">A lista de arquivos, o cadastro, os favoritos e os PDFs já abertos ficam guardados aqui para abrir rápido e sem internet. Nada vai para o GitHub.</div>
        <div class="sub" id="cache-pdf" style="margin-top:6px">PDFs guardados: calculando…</div>
        <div class="btns" style="margin-top:8px"><button class="btn sec" data-acao="limpar-pdf">Apagar PDFs guardados</button>${cadernosAtuais().length ? '<button class="btn sec" data-acao="reler-esq">Ler os cadernos de esquadrias de novo</button>' : ''}${S.ambArq ? '<button class="btn sec" data-acao="reler-amb">Ler o índice de ambientes de novo</button>' : ''}<button class="btn sec" data-acao="limpar">Apagar tudo deste aparelho</button></div></div>`;
  }

  /* ───────── navegação (lateral e barra de baixo) ───────── */
  const NAV = [['inicio', '#/', 'Visão geral', 'inicio'], ['projetos', '#/projetos', 'Projetos', 'projetos'], ['modulos', '#/modulos', 'Módulos', 'modulos'],
    ['docs', '#/docs', 'Documentos', 'docs'], ['revisoes', '#/revisoes', 'Histórico de revisões', 'historico'], ['favoritos', '#/favoritos', 'Favoritos', 'favoritos'],
    ['ler', '#/ler', 'Ler etiqueta', 'camera'], ['etiquetas', '#/etiquetas', 'Etiquetas', 'etiqueta'], ['config', '#/config', 'Configurações', 'engrenagem']];
  const NAV_BAIXO = [['inicio', '#/', 'Início', 'inicio'], ['projetos', '#/projetos', 'Projetos', 'projetos'], ['modulos', '#/modulos', 'Módulos', 'modulos'],
    ['docs', '#/docs', 'Documentos', 'docs'], ['mais', '#/mais', 'Mais', 'mais']];
  const grupoNav = tela => ({ m: 'modulos', p: 'modulos', busca: '' }[tela] ?? tela);
  function montarNav() {
    $('#lat-itens').innerHTML = NAV.map(([k, href, rot, icone]) => `<a class="nav" data-nav="${k}" href="${href}" title="${rot}">${ic(icone, 20)}<span>${rot}</span></a>`).join('');
    $('#inferior').innerHTML = NAV_BAIXO.map(([k, href, rot, icone]) => `<a class="nav" data-nav="${k}" href="${href}">${ic(icone, 22)}<span>${rot}</span></a>`).join('');
    $('#lat-alt').innerHTML = ic('menu', 20);
    $('#btn-ler').innerHTML = ic('camera', 22);
    $('#lupa').innerHTML = ic('lupa', 18);
    $('#casca').classList.toggle('curta', S.menuCurto);
    $('#lat-alt').addEventListener('click', () => {
      if (window.innerWidth >= 1080) { S.menuCurto = !S.menuCurto; LS.gravar('vp_menu_curto', S.menuCurto); $('#casca').classList.toggle('curta', S.menuCurto); }
      else $('#casca').classList.toggle('lat-aberta');
      $('#lat-alt').setAttribute('aria-expanded', String(window.innerWidth >= 1080 ? !S.menuCurto : $('#casca').classList.contains('lat-aberta')));
    });
    $('#lat-fundo').addEventListener('click', () => $('#casca').classList.remove('lat-aberta'));
  }
  function marcarNav(tela) {
    const g = grupoNav(tela);
    const maisGrupo = ['revisoes', 'favoritos', 'ler', 'etiquetas', 'config', 'mais'];
    document.querySelectorAll('#lat-itens .nav').forEach(a => { const on = a.dataset.nav === g; a.classList.toggle('on', on); on ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current'); });
    document.querySelectorAll('#inferior .nav').forEach(a => { const on = a.dataset.nav === g || (a.dataset.nav === 'mais' && maisGrupo.includes(g)); a.classList.toggle('on', on); });
    $('#casca').classList.remove('lat-aberta');
  }

  /* ───────── busca com sugestões ───────── */
  function fecharSugest() { const s = $('#sugest'); if (s) s.hidden = true; const q = $('#q'); if (q) q.setAttribute('aria-expanded', 'false'); }
  function sugestoes(q) {
    const k = chaveBusca(q), g = [];
    const lin = (sig, txt, sub, attr) => `<${attr.startsWith('href') ? 'a' : 'button'} class="sg" ${attr}><span class="sg-sig">${esc(sig)}</span><span class="sg-tx"><span class="nm">${esc(txt)}</span>${sub ? `<span class="sub">${esc(sub)}</span>` : ''}</span></${attr.startsWith('href') ? 'a' : 'button'}>`;
    if (!k) {
      if (S.buscas.length) g.push(['PESQUISAS RECENTES', S.buscas.map(t => lin('⟲', t, '', `data-sq="${esc(t)}"`))]);
      return g;
    }
    const mods = modulosConhecidos().filter(c => chaveBusca(c).includes(k)).slice(0, 5);
    if (mods.length) g.push(['MÓDULOS', mods.map(c => { const i = infoModulo(c); return lin(c.slice(0, 2), c, `${i.raio ? 'Raio ' + i.raio + ' · ' : ''}${i.amb.length ? VP_AMB.curto(i.amb) + ' · ' : ''}${i.ultimas.length} pranchas${S._hoje.has(c) ? (S._hoje.get(c).entraHoje ? ' · ENTRA HOJE' : ' · SAI HOJE') : S._linha.has(c) ? ' · na linha' : ''}`, `href="#/m/${encodeURIComponent(c)}"`); })]);
    const rs = raiosDaBusca(q);
    if (rs.length) g.push(['RAIOS', rs.slice(0, 6).map(r => lin('RAIO', `Raio ${r.raio} · ${r.nome}`,
      r.nMods ? `${r.nMods} módulos · ${r.nDocs} pranchas · ver os módulos` : r.nDocs ? `${r.nDocs} pranchas · sem módulo` : PASTA_VAZIA,
      r.nMods || r.nDocs ? `href="${linkRaio(r)}"` : 'disabled aria-disabled="true"'))]);
    if (S.amb) {
      // ambiente: nome escrito na planta (parlatório, controle, copa...) → módulos que têm
      const r = VP_AMB.buscar(S.amb, q);
      if (r.mods.length) {
        const itens = [], alvo = r.nomes.length === 1 ? r.nomes[0] : '~' + String(q).trim();
        if (r.mods.length > 1) itens.push(lin('AMB', `${r.nomes.length === 1 ? VP_AMB.bonito(r.nomes[0]) : '“' + String(q).trim() + '”'} · ${r.mods.length} módulos`,
          'Ver todos na lista de módulos' + (r.nomes.length > 1 ? ' · ' + r.nomes.map(VP_AMB.bonito).join(', ') : ''), `href="#/modulos?raio=&doc=&sit=&amb=${encodeURIComponent(alvo)}"`));
        r.mods.slice(0, 6).forEach(c => { const i = infoModulo(c); itens.push(lin('MÓD', `${c} · ${VP_AMB.curto(i.amb)}`, i.raio ? 'Raio ' + i.raio : '', `href="#/m/${encodeURIComponent(c)}"`)); });
        g.push(['AMBIENTES', itens]);
      }
    }
    if (S.esq) {
      const cods = [...S.esq.codigos.values()].filter(c => chaveBusca(c.cod).includes(k)).sort((a, b) => a.cod.localeCompare(b.cod, 'pt-BR', { numeric: true })).slice(0, 5);
      if (cods.length) {
        const itens = [];
        cods.forEach(c => {
          const sub = `${c.un} un. em ${c.mods.size} módulo${c.mods.size === 1 ? '' : 's'}${c.larg ? ' · vão ' + num(c.larg) + ' × ' + num(c.alt) : ''}${c.pag ? ' · detalhe: ' + nPags(c) : ''}`;
          itens.push(lin(c.tipo === 'P' ? 'PT' : c.tipo === 'J' ? 'JN' : 'ESQ', `${c.cod} · ${c.desc}`, sub,
            c.pag ? `data-esq="${esc(c.cad)}" data-pag="${c.pag}" data-ate="${c.ate || c.pag}" data-cod="${esc(c.cod)}"` : `href="#/busca?q=${encodeURIComponent(c.cod)}"`));
          if (cods.length <= 2) [...c.mods].sort((a, b) => ordemMod(a[0], b[0])).slice(0, 3).forEach(([m, n]) => {
            const r = infoModulo(m).raio;
            itens.push(lin('MÓD', `${m} · ${n}× ${c.cod}`, r ? 'Raio ' + r : '', `href="#/m/${encodeURIComponent(m)}?cat=ESQ"`));
          });
        });
        g.push(['ESQUADRIAS', itens]);
      }
    }
    if (S.prod) {
      const pecas = [], op = S.prod.porSerial.get(String(q).trim().toUpperCase());
      if (op) pecas.push(op);
      for (const p of S.prod.porId.values()) { if (pecas.length >= 5) break; if (p !== op && [p.id_peca, p.nome_peca, p.serial].some(v => chaveBusca(v).includes(k))) pecas.push(p); }
      if (pecas.length) g.push(['PEÇAS E OP', pecas.map(p => { const { modulo } = contextoPeca(p); return lin('OP', `${p.nome_peca || p.id_peca}`, `${P.basePeca(p.id_peca, p.produto)}${p.serial ? ' · OP ' + p.serial : ''}${modulo ? ' · ' + modulo : ''}`, `href="${modulo ? '#/m/' + encodeURIComponent(modulo) + '?peca=' + encodeURIComponent(p.id_peca) : '#/p/' + encodeURIComponent(p.id_peca)}"`); })]);
    }
    if (S.cat) {
      const docs = [];
      for (const d of S.cat.docs) { if (docs.length >= 6) break; if (d.ultima && (chaveBusca(d.nome).includes(k) || d.paineis.some(x => chaveBusca(x).includes(k)))) docs.push(d); }
      if (docs.length) g.push(['PRANCHAS', docs.map(d => lin(SIGLA[d.tipo] || '·', d.nome, `${T[d.tipo].nome} · ${ondeDoc(d)} · ${d.revTxt}`, `data-ver="${esc(d.id)}" data-sqsalva="1"`))]);
    }
    return g;
  }
  function mostrarSugest() {
    const q = $('#q'), s = $('#sugest'); if (!q || !s) return;
    const g = sugestoes(q.value);
    const k = chaveBusca(q.value);
    if (!g.length && !k) { fecharSugest(); return; }
    s.innerHTML = g.map(([nome, itens]) => `<div class="sg-g">${nome}</div>${itens.join('')}`).join('') +
      (k ? (g.length ? '' : `<div class="sg-vazio">Nada encontrado. Tente o código do módulo (MI-1-05), o raio (cozinha), o ambiente (parlatório), a OP ou a esquadria.</div>`) + `<a class="sg sg-todos" href="#/busca?q=${encodeURIComponent(q.value.trim())}">Ver todos os resultados para “${esc(q.value.trim())}”</a>` : '');
    s.hidden = false; q.setAttribute('aria-expanded', 'true');
  }
  function montarBusca() {
    const q = $('#q'), s = $('#sugest');
    let t = null;
    q.addEventListener('input', () => { clearTimeout(t); t = setTimeout(mostrarSugest, 120); });
    q.addEventListener('focus', mostrarSugest);
    q.addEventListener('keydown', e => {
      if (e.key === 'Enter') { const v = q.value.trim(); if (v) { salvarBusca(v); fecharSugest(); q.blur(); location.hash = '#/busca?q=' + encodeURIComponent(v); } }
      else if (e.key === 'Escape') { fecharSugest(); q.blur(); }
      else if (e.key === 'ArrowDown') { const p = s.querySelector('.sg'); if (p && !s.hidden) { e.preventDefault(); p.focus(); } }
    });
    s.addEventListener('keydown', e => {
      const itens = [...s.querySelectorAll('.sg')], i = itens.indexOf(document.activeElement);
      if (e.key === 'ArrowDown' && i < itens.length - 1) { e.preventDefault(); itens[i + 1].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); i > 0 ? itens[i - 1].focus() : q.focus(); }
      else if (e.key === 'Escape') { fecharSugest(); q.focus(); }
    });
    s.addEventListener('pointerdown', e => e.preventDefault());        // não tira o foco da busca ao tocar numa sugestão
    s.addEventListener('click', e => {
      const sq = e.target.closest('[data-sq]');
      if (sq) { e.preventDefault(); q.value = sq.dataset.sq; salvarBusca(q.value); fecharSugest(); location.hash = '#/busca?q=' + encodeURIComponent(q.value); return; }
      if (e.target.closest('.sg')) { salvarBusca(q.value); fecharSugest(); q.blur(); }
    });
    document.addEventListener('pointerdown', e => { if (!e.target.closest('#busca-caixa')) fecharSugest(); });
    $('#limpar').addEventListener('click', () => { q.value = ''; fecharSugest(); if (location.hash.startsWith('#/busca')) location.hash = '#/'; q.focus(); });
  }

  /* ───────── roteamento ───────── */
  function rota() {
    const h = location.hash || '#/';
    const [caminho, qs] = h.slice(1).split('?');
    return { partes: caminho.split('/').filter(Boolean).map(decodeURIComponent), params: new URLSearchParams(qs || '') };
  }
  // filtros vindos do link (ex.: #/modulos?raio=01) entram no estado e saem do endereço
  function filtrosDaUrl(grupo, params, campos) {
    let mudou = false;
    campos.forEach(c => { if (params.has(c)) { S[grupo][c] = params.get(c); mudou = true; } });
    if (mudou) { LS.gravar(GUARDA[grupo], S[grupo]); history.replaceState(history.state, '', location.hash.split('?')[0]); }
  }

  let telaAtual = '';
  function render() {
    const { partes, params } = rota();
    const tela = partes[0] || 'inicio';
    if (telaAtual === 'ler' && tela !== 'ler') VP_LEITOR.parar();
    S._im = new Map(); S._linha = modsLinha(); S._hoje = soDestaque(S._linha);
    const busca = $('#q');
    if (busca && document.activeElement !== busca) busca.value = tela === 'busca' ? (params.get('q') || '') : '';
    if (tela === 'ler' && telaAtual === 'ler' && $('#reader')) { renderStatus(); return; }   // não reinicia a câmera
    let h;
    try {
      if (tela === 'm') {
        if (params.get('cat') && !params.get('peca')) {      // ex.: #/m/MI-1-05?cat=ESQ (vindo da busca): abre já filtrado e limpa o endereço
          const c = P.normModulo(partes[1] || '') || partes[1] || '';
          S.fmodCod = c; S.fmod = { q: '', cat: params.get('cat'), rev: 'atuais' };
          history.replaceState(history.state, '', location.hash.split('?')[0]);
        }
        h = telaModulo(partes[1] || '', params.get('peca'));
      }
      else if (tela === 'p') h = telaPeca(partes.slice(1).join('/'));
      else if (tela === 'busca') h = telaBusca(params.get('q') || '');
      else if (tela === 'projetos') h = telaProjetos();
      else if (tela === 'modulos') { filtrosDaUrl('fm', params, ['raio', 'doc', 'sit', 'ordem', 'amb']); h = telaModulos(); }
      else if (tela === 'docs') { filtrosDaUrl('fd', params, ['raio', 'escopo', 'cat', 'rev', 'ordem', 'q']); h = telaDocs(); }
      else if (tela === 'revisoes') h = telaRevisoes();
      else if (tela === 'favoritos') h = telaFavoritos();
      else if (tela === 'mais') h = telaMais();
      else if (tela === 'ler') h = telaLeitor();
      else if (tela === 'etiquetas') h = telaEtiquetas(params);
      else if (tela === 'config') h = telaConfig();
      else h = telaInicio();
    } catch (e) { console.error(e); h = `<div class="aviso erro">Erro ao montar a tela: ${esc(e.message)}</div>`; }
    app().innerHTML = h;
    renderStatus(); marcarNav(tela); ajustarPrevias();
    if (tela === 'config') VP_VISOR.tamanhoCache().then(t => { const el = $('#cache-pdf'); if (el) el.textContent = `PDFs guardados: ${t.n} (${tamanho(t.b) || '0 KB'})`; });
    if (tela === 'ler') VP_LEITOR.iniciar('reader', resolverLeitura).catch(e => toast('Câmera: ' + (e && e.message ? e.message : e)));
    if (tela === 'm' && params.get('peca') && telaAtual !== 'm:' + partes[1] + params.get('peca')) {
      const el = document.getElementById('peca-' + P.norm(params.get('peca'))); el && el.scrollIntoView({ block: 'center' });
    }
    telaAtual = tela === 'm' ? 'm:' + partes[1] + (params.get('peca') || '') : tela;
  }
  // redesenha sem perder o campo em que se está digitando
  function renderMantendoFoco() {
    const a = document.activeElement, id = a && a.id, pos = a && a.selectionStart;
    render();
    if (id) { const n = document.getElementById(id); if (n) { n.focus(); try { n.setSelectionRange(pos, pos); } catch (_) {} } }
  }

  function ajustarPrevias() {
    document.querySelectorAll('.etq-prev').forEach(c => {
      const f = c.querySelector('iframe'); if (!f) return;
      f.style.zoom = '';
      const z = Math.min(1, (c.clientWidth - 16) / f.offsetWidth);
      if (z < 1) f.style.zoom = z.toFixed(3);
    });
  }
  window.addEventListener('resize', () => ajustarPrevias());

  /* ───────── pré-visualização (toque longo / olho / botão direito) ───────── */
  // a prévia entra no histórico: o voltar do celular fecha só ela
  function removerPrevia() { const f = $('#prev'); if (f) f.remove(); document.body.classList.remove('com-prev'); }
  function fecharPrevia() {
    const f = $('#prev'); if (!f) return;
    const sai = () => { if (history.state && history.state.vpPrev) history.back(); else removerPrevia(); };
    const folha = f.querySelector('.prev');
    if (folha && !matchMedia('(prefers-reduced-motion: reduce)').matches) { f.classList.remove('aberta'); setTimeout(sai, 180); } else sai();
  }
  // a miniatura começa a ser pedida quando o dedo encosta, antes de a prévia abrir
  function pedirMiniatura(id) {
    if (!id || S.miniaturas.has(id)) return S.miniaturas.get(id);
    const p = VP_GRAPH.miniatura(id).then(url => { if (url) { const im = new Image(); im.src = url; } return url; });
    p.catch(() => S.miniaturas.delete(id));
    S.miniaturas.set(id, p);
    return p;
  }
  async function abrirPrevia(docId) {
    const d = doc(docId);
    if (!d) { toast('Sem prancha para pré-visualizar.'); return; }
    const jaAberta = !!$('#prev');
    removerPrevia();
    const f = document.createElement('div');
    f.className = 'fundo-prev'; f.id = 'prev';
    f.innerHTML = `<div class="prev" role="dialog" aria-modal="true" aria-label="Pré-visualização de ${esc(d.nome)}">
      <div class="prev-arrasta" id="prev-arrasta"><div class="puxador"></div>
        <div class="prev-cab"><span class="ic t-${d.tipo}">${SIGLA[d.tipo] || '·'}</span><div class="tx"><div class="nm">${esc(d.nome)}</div>
          <div class="sub">${esc(T[d.tipo].nome)} · <b class="${d.ultima ? 'ok' : ''}">${esc(d.revTxt)} ${d.ultima ? 'atual' : 'antiga'}</b> · ${esc(ondeDoc(d))} · ${esc(soData(d.data))}${d.tamanho ? ' · ' + esc(tamanho(d.tamanho)) : ''}</div></div>
          <button class="prev-x" data-fechar aria-label="Fechar">✕</button></div></div>
      <div class="prev-img" id="prev-img"><div class="giro" aria-label="carregando"></div></div>
      <div class="prev-zbar" id="prev-zbar" hidden><button class="olho" data-pz="-" aria-label="Diminuir">−</button><span id="pz-txt">100%</span><button class="olho" data-pz="+" aria-label="Aumentar">+</button><span class="dica">dois toques ou pinça: zoom · arraste para baixo: fechar</span></div>
      <div class="prev-pe"><button class="btn sec" data-abrir="${esc(d.webUrl)}">OneDrive</button><button class="btn principal" data-ver="${esc(d.id)}">Abrir a prancha inteira</button></div></div>`;
    document.body.appendChild(f);
    document.body.classList.add('com-prev');
    if (!jaAberta || !(history.state && history.state.vpPrev)) { try { history.pushState({ vpPrev: 1 }, ''); } catch (_) {} }
    requestAnimationFrame(() => requestAnimationFrame(() => f.classList.add('aberta')));
    arrastarParaFechar(f);
    const alvo = $('#prev-img');
    try {
      const url = await pedirMiniatura(docId);
      if (!$('#prev') || !alvo.isConnected) return;
      alvo.innerHTML = url ? `<img src="${esc(url)}" alt="Prévia de ${esc(d.nome)}" draggable="false">` : '<div class="msg">O OneDrive não gerou prévia para este arquivo.</div>';
      const img = alvo.querySelector('img');
      if (img) { if (img.complete) zoomPrevia(img); else img.addEventListener('load', () => zoomPrevia(img), { once: true }); }
    } catch (e) {
      if (!$('#prev') || !alvo.isConnected) return;
      alvo.innerHTML = `<div class="msg">${e instanceof VP_GRAPH.ErroLogin ? 'Entre com a conta Microsoft para ver a prévia.' : 'Prévia indisponível: ' + esc(e.message)}</div>`;
    }
  }
  // puxar a janela para baixo fecha (pelo puxador e pelo cabeçalho)
  function arrastarParaFechar(f) {
    const zona = f.querySelector('#prev-arrasta'), folha = f.querySelector('.prev');
    let y0 = null, dy = 0;
    zona.addEventListener('pointerdown', e => {
      if (e.target.closest('button')) return;
      y0 = e.clientY; dy = 0; folha.style.transition = 'none';
      try { zona.setPointerCapture(e.pointerId); } catch (_) {}
    });
    zona.addEventListener('pointermove', e => {
      if (y0 == null) return;
      dy = Math.max(0, e.clientY - y0);
      folha.style.transform = `translateY(${dy}px)`;
      f.style.backgroundColor = `rgba(15,22,38,${Math.max(0.1, 0.55 - dy / 600)})`;
    });
    const fim = () => {
      if (y0 == null) return;
      y0 = null; folha.style.transition = ''; f.style.backgroundColor = '';
      if (dy > 110) { folha.style.transform = 'translateY(105%)'; fecharPrevia(); } else folha.style.transform = '';
    };
    zona.addEventListener('pointerup', fim); zona.addEventListener('pointercancel', fim);
  }
  // zoom da pré-visualização: −/+, pinça, toque duplo, duplo clique e Ctrl+roda no PC
  const PZ = { z: 1, w0: 0, img: null };
  function zoomPrevia(img) {
    const caixa = $('#prev-img'); if (!caixa || !img.isConnected) return;
    PZ.img = img; PZ.z = 1; PZ.w0 = img.clientWidth;
    const bar = $('#prev-zbar'); if (bar) bar.hidden = false;
    let pinca = null, ultimo = 0;
    const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const local = (x, y) => { const r = caixa.getBoundingClientRect(); return { x: x - r.left, y: y - r.top }; };
    caixa.addEventListener('touchstart', e => {
      if (e.touches.length === 2) {
        pinca = { d0: dist(e.touches), z0: PZ.z, m: local((e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2) };
      } else if (e.touches.length === 1) {
        const agora = Date.now();
        if (agora - ultimo < 300) { e.preventDefault(); aplicarZoomPrevia(PZ.z > 1.2 ? 1 : 2.5, local(e.touches[0].clientX, e.touches[0].clientY)); ultimo = 0; return; }
        ultimo = agora;
      }
    }, { passive: false });
    caixa.addEventListener('touchmove', e => {
      if (!pinca || e.touches.length !== 2) return;
      e.preventDefault();
      aplicarZoomPrevia(pinca.z0 * dist(e.touches) / pinca.d0, pinca.m);
    }, { passive: false });
    caixa.addEventListener('touchend', e => { if (e.touches.length < 2) pinca = null; });
    caixa.addEventListener('dblclick', e => aplicarZoomPrevia(PZ.z > 1.2 ? 1 : 2.5, local(e.clientX, e.clientY)));
    caixa.addEventListener('wheel', e => { if (!e.ctrlKey) return; e.preventDefault(); aplicarZoomPrevia(PZ.z * (e.deltaY < 0 ? 1.15 : 1 / 1.15), local(e.clientX, e.clientY)); }, { passive: false });
  }
  function aplicarZoomPrevia(z, ancora) {
    const caixa = $('#prev-img'), img = PZ.img;
    if (!caixa || !img || !img.isConnected || !PZ.w0) return;
    z = Math.max(1, Math.min(6, z));
    const antes = PZ.z;
    const a = ancora || { x: caixa.clientWidth / 2, y: caixa.clientHeight / 2 };
    const cx = (caixa.scrollLeft + a.x) / antes, cy = (caixa.scrollTop + a.y) / antes;
    PZ.z = z;
    caixa.classList.toggle('zoom', z > 1.001);
    img.style.width = z > 1.001 ? Math.round(PZ.w0 * z) + 'px' : '';
    caixa.scrollLeft = cx * z - a.x; caixa.scrollTop = cy * z - a.y;
    const t = $('#pz-txt'); if (t) t.textContent = Math.round(z * 100) + '%';
  }
  function primeiroDocDaPeca(id) {
    const p = pecaPorId(id); if (!p) return null;
    const { pr } = contextoPeca(p);
    const d = ultimasPrimeiro(pr.docs)[0];
    return d ? d.id : null;
  }
  function alvoPrevia(el) { return el.dataset.doc || (el.dataset.prevpeca ? primeiroDocDaPeca(el.dataset.prevpeca) : null); }

  const LP = { timer: null, el: null, x: 0, y: 0, disparou: false };
  function cancelarLP() { clearTimeout(LP.timer); LP.timer = null; if (LP.el) LP.el.classList.remove('pressionando'); LP.el = null; }
  document.addEventListener('pointerdown', e => {
    const el = e.target.closest('[data-doc],[data-prevpeca]');
    if (!el || el.closest('#sugest') || (e.pointerType === 'mouse' && e.button !== 0)) return;
    cancelarLP(); LP.disparou = false; LP.el = el; LP.x = e.clientX; LP.y = e.clientY;
    el.classList.add('pressionando');
    if (S.cat && VP_AUTH.temSessao()) { const id = alvoPrevia(el); if (id) pedirMiniatura(id); }
    LP.timer = setTimeout(() => {
      LP.disparou = true; const alvo = alvoPrevia(el); cancelarLP();
      try { navigator.vibrate && navigator.vibrate(25); } catch (_) {}
      alvo ? abrirPrevia(alvo) : toast('Sem prancha ligada a esta peça.');
    }, 400);
  });
  document.addEventListener('pointermove', e => { if (LP.el && Math.hypot(e.clientX - LP.x, e.clientY - LP.y) > 10) cancelarLP(); });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(t => document.addEventListener(t, () => { if (LP.timer) cancelarLP(); }));
  window.addEventListener('scroll', () => { if (LP.timer) cancelarLP(); }, { passive: true });
  document.addEventListener('contextmenu', e => {
    const el = e.target.closest('[data-doc],[data-prevpeca]');
    if (!el) return;
    e.preventDefault();
    if (LP.disparou) return;                           // toque longo já abriu
    const alvo = alvoPrevia(el); alvo ? abrirPrevia(alvo) : toast('Sem prancha ligada a esta peça.');
    LP.disparou = true; setTimeout(() => { LP.disparou = false; }, 600);
  });

  /* ───────── cliques ───────── */
  function abrirUrl(url) {
    if (!url) { toast('Link do OneDrive indisponível. Atualize a lista.'); return; }
    window.open(url, '_blank', 'noopener');
  }
  document.addEventListener('click', async e => {
    if (LP.disparou) { e.preventDefault(); e.stopPropagation(); LP.disparou = false; return; }
    const t = e.target;
    if (t.closest('[data-fechar]') || t.id === 'prev') { fecharPrevia(); return; }
    const pz = t.closest('[data-pz]'); if (pz) { e.preventDefault(); aplicarZoomPrevia(pz.dataset.pz === '+' ? PZ.z * 1.5 : PZ.z / 1.5); return; }
    const fav = t.closest('[data-fav]'); if (fav) { e.preventDefault(); e.stopPropagation(); alternarFav(fav.dataset.fav); return; }
    const hist = t.closest('[data-hist]'); if (hist) { e.preventDefault(); e.stopPropagation(); const k = hist.dataset.hist; S.histAberto.has(k) ? S.histAberto.delete(k) : S.histAberto.add(k); render(); return; }
    const prev = t.closest('[data-prev]'); if (prev) { e.preventDefault(); e.stopPropagation(); abrirPrevia(prev.dataset.prev); return; }
    const eq = t.closest('[data-esq]'); if (eq && !t.closest('a[href]')) { e.preventDefault(); e.stopPropagation(); verEsquadria(eq.dataset.esq, +eq.dataset.pag, +eq.dataset.ate, eq.dataset.cod); return; }
    const ver = t.closest('[data-ver]'); if (ver) { e.preventDefault(); e.stopPropagation(); verDoc(ver.dataset.ver); return; }
    const ab = t.closest('[data-abrir]'); if (ab) { e.preventDefault(); e.stopPropagation(); abrirUrl(ab.dataset.abrir); return; }
    const fc = t.closest('[data-fcat]'); if (fc) { S.fmod.cat = fc.dataset.fcat; render(); return; }
    const ir = t.closest('[data-ir]'); if (ir) { location.hash = ir.dataset.ir; return; }
    const ma = t.closest('[data-mais]'); if (ma) { S.mais[ma.dataset.mais] = true; render(); return; }
    const aba = t.closest('[data-aba]'); if (aba) { SEL.aba = aba.dataset.aba; SEL.filtro = ''; history.replaceState(null, '', '#/etiquetas'); render(); return; }
    const ac = t.closest('[data-acao]'); if (!ac) return;
    const a = ac.dataset.acao;
    if (a === 'voltar') { history.length > 1 ? history.back() : (location.hash = '#/'); }
    else if (a === 'entrar') VP_AUTH.entrar(location.hash.startsWith('#/config') ? '#/' : location.hash);
    else if (a === 'sair') { VP_AUTH.sair(); toast('Saiu da conta neste aparelho.'); render(); }
    else if (a === 'atualizar') { atualizarProducao(); atualizarOneDrive(true); }
    else if (a === 'salvar-cid') { const v = ($('#cid') || {}).value || ''; if (!/^[0-9a-f-]{36}$/i.test(v.trim())) { toast('O ID tem o formato 00000000-0000-0000-0000-000000000000.'); return; } VP_AUTH.definirClientId(v); toast('Salvo. Agora toque em Entrar.'); render(); }
    else if (a === 'limpar') { if (confirm('Apagar a lista de arquivos, o cadastro, os favoritos, os PDFs guardados e o login deste aparelho?')) { ['vp_onedrive', 'vp_producao', 'vp_token', 'vp_favs', 'vp_recentes', 'vp_buscas', K_ESQ, K_AMB].forEach(LS.apagar); await VP_VISOR.limparCache(); location.reload(); } }
    else if (a === 'limpar-pdf') { await VP_VISOR.limparCache(); toast('PDFs guardados apagados.'); render(); }
    else if (a === 'ler-esq') { atualizarEsquadrias(); render(); }
    else if (a === 'reler-esq') { toast('Lendo os cadernos de esquadrias de novo…'); atualizarEsquadrias(true); }
    else if (a === 'reler-amb') { toast('Lendo o índice de ambientes de novo…'); atualizarAmbientes(true); }
    else if (a === 'etq-todos') { (SEL._visiveis || []).forEach(x => { if (SEL.aba === 'mod') SEL.mods.add(x); else if (x.serial) SEL.pecas.add(x.id_peca); }); render(); }
    else if (a === 'etq-nenhum') { SEL.aba === 'mod' ? SEL.mods.clear() : SEL.pecas.clear(); render(); }
    else if (a === 'etq-imprimir') {
      if (SEL.aba === 'mod') {
        if (!SEL.mods.size) { toast('Marque pelo menos um módulo.'); return; }
        VP_ETQ.imprimir([...SEL.mods].sort(ordemMod).map(c => VP_ETQ.htmlModulo(infoModulo(c))), 'Etiquetas de módulo');
      } else {
        const ps = [...SEL.pecas].map(pecaPorId).filter(p => p && p.serial);
        if (!ps.length) { toast('Marque pelo menos uma peça com OP.'); return; }
        VP_ETQ.imprimir(ps.map(VP_ETQ.htmlPeca), 'Etiquetas de peça');
      }
    }
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') fecharPrevia();
    if (e.key === 'Enter') {
      const q = e.target.closest && e.target.closest('[data-esq][role=link]'); if (q) { verEsquadria(q.dataset.esq, +q.dataset.pag, +q.dataset.ate, q.dataset.cod); return; }
      const el = e.target.closest && e.target.closest('[data-ver][role=link]'); if (el) verDoc(el.dataset.ver);
    }
  });
  // filtros: listas com seta mudam na hora; campos de texto esperam a pessoa parar de digitar
  function aplicarFiltro(el) {
    const [g, c] = el.dataset.f.split('.');
    S[g][c] = el.value;
    if (GUARDA[g]) LS.gravar(GUARDA[g], S[g]);
  }
  document.addEventListener('change', e => {
    if (e.target.matches('select[data-f]')) { aplicarFiltro(e.target); render(); return; }
    const m = e.target.closest('[data-selmod]'); if (m) { m.checked ? SEL.mods.add(m.dataset.selmod) : SEL.mods.delete(m.dataset.selmod); render(); return; }
    const p = e.target.closest('[data-selpeca]'); if (p) { p.checked ? SEL.pecas.add(p.dataset.selpeca) : SEL.pecas.delete(p.dataset.selpeca); render(); }
  });
  let tFiltro = null;
  document.addEventListener('input', e => {
    if (e.target.matches('input[data-f]')) { aplicarFiltro(e.target); clearTimeout(tFiltro); tFiltro = setTimeout(renderMantendoFoco, 220); return; }
    if (e.target.id === 'etq-filtro') { SEL.filtro = e.target.value; clearTimeout(tFiltro); tFiltro = setTimeout(renderMantendoFoco, 250); }
  });
  document.addEventListener('submit', e => {
    if (e.target.dataset.form === 'manual') { e.preventDefault(); const v = ($('#manual') || {}).value || ''; if (v.trim()) resolverLeitura(v.trim()); }
  });
  document.addEventListener('toggle', e => {
    const d = e.target; if (!d.dataset) return;
    if (d.dataset.esqraio) { d.open ? S.esqRaioAberto.add(d.dataset.esqraio) : S.esqRaioAberto.delete(d.dataset.esqraio); return; }
    if (!d.dataset.comp) return;
    d.open ? S.compAberto.add(d.dataset.comp) : S.compAberto.delete(d.dataset.comp);
  }, true);

  /* ───────── início ───────── */
  async function iniciar() {
    montarNav(); montarBusca();
    VP_VISOR.configurar({ revisoes: revisoesDe, aoAbrir: d => registrarRecente(d.id), onde: d => d.tipo === 'ESQ' ? ondeCaderno(d) : '' });
    const ret = await VP_AUTH.tratarRetorno();
    if (ret.erro) S.loginErro = ret.erro;
    aplicarOneDrive(LS.ler(K_OD));
    aplicarProducao(VP_PROD.doCache());
    window.addEventListener('hashchange', () => { removerPrevia(); fecharSugest(); render(); window.scrollTo(0, 0); });   // a janelinha não atravessa a troca de tela
    window.addEventListener('popstate', () => { if ($('#prev')) { removerPrevia(); return; } if (!VP_VISOR.aberto()) render(); });
    render();
    atualizarProducao();
    if (VP_AUTH.clientId() && !ret.erro) atualizarOneDrive(false);
    else if (!VP_AUTH.clientId()) { S.odErro = 'config'; render(); }
  }

  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  document.addEventListener('DOMContentLoaded', iniciar);

  // usado nos testes
  window.__VP = { S, render, resolverLeitura, abrirPrevia, verDoc };
})();
