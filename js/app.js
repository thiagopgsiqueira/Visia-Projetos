/* app.js — telas, rotas, busca e pré-visualização no toque longo */
(() => {
  const C = window.VP_CONFIG, P = VP_PARSER, T = P.TIPOS;
  const K_OD = 'vp_onedrive';
  const S = {
    cat: null, odEm: null, raiz: null, odErro: null, carregandoOD: false, progresso: 0,
    prodBruto: null, prod: null, prodErro: null, carregandoProd: false,
    raio: LS.ler('vp_f_raio', ''), tipo: LS.ler('vp_f_tipo', ''), antigas: new Set(), mais: {},
    loginErro: null, miniaturas: new Map()
  };
  const $ = s => document.querySelector(s);
  const app = () => $('#app');

  /* ───────── dados ───────── */
  function aplicarOneDrive(d) {
    if (!d || !Array.isArray(d.arquivos)) return;
    S.cat = P.montarCatalogo(d.arquivos);
    S.odEm = d.em; S.raiz = d.raiz;
  }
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
  function modulosConhecidos() {
    const set = new Set();
    if (S.cat) S.cat.modulos.forEach((_, k) => set.add(k));
    if (S.prod) S.prod.porModulo.forEach((_, k) => set.add(k));
    return [...set].sort(ordemMod);
  }
  function infoModulo(cod) {
    const m = S.cat && S.cat.modulos.get(cod);
    let raio = m ? m.raio : '', raioNome = m ? m.raioNome : '';
    if (!raio && S.cat && S.cat.prefixoRaio[cod.slice(0, 2)]) {
      raio = S.cat.prefixoRaio[cod.slice(0, 2)];
      raioNome = (S.cat.raios.get(raio) || {}).nome || '';
    }
    const produtos = S.prod && S.prod.porModulo.get(cod) ? [...S.prod.porModulo.get(cod).values()] : [];
    const nPecas = produtos.reduce((a, p) => a + p.pecas.length, 0);
    return { codigo: cod, raio, raioNome, m, produtos, nPecas, docs: m ? m.docs.map(doc).filter(Boolean) : [] };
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

  /* ───────── pedaços de HTML ───────── */
  const SIGLA = { ARQ: 'ARQ', PAINEL_CAD: 'CAD', PAINEL_V: 'V', PISO_INF: 'P.I', PISO_SUP: 'P.S', PISO_TAB: 'TAB', TETO_GRC: 'GRC',
    TETO_PLACA: 'PLC', TETO_EST: 'EST', TETO_TELHA: 'TEL', TETO_TAB: 'TAB', ELE: 'ELE', HID: 'HID', CAB: 'CAB', CADERNO: 'CDN', OUTRO: '·' };

  function itemDoc(d, extraSub) {
    const mods = d.modulos.length ? d.modulos.slice(0, 4).join(', ') + (d.modulos.length > 4 ? ` +${d.modulos.length - 4}` : '') : (d.raio ? 'Raio ' + d.raio : 'Geral');
    return `<div class="item ${d.ultima ? '' : 'antiga'}" role="link" tabindex="0" data-doc="${esc(d.id)}" data-abrir="${esc(d.webUrl)}">
      <div class="ic">${SIGLA[d.tipo] || '·'}</div>
      <div class="tx"><div class="nm">${esc(d.nome)}</div>
        <div class="sub">${esc(T[d.tipo].nome)} · ${esc(mods)}${d.data ? ' · ' + esc(dataHora(d.data).split(' ')[0]) : ''}${extraSub ? ' · ' + extraSub : ''}</div></div>
      <div class="acao"><span class="rev ${d.ultima ? '' : 'antiga'}">${esc(d.revTxt)}${d.ultima ? '' : ' antiga'}</span>
        <button class="olho" data-prev="${esc(d.id)}" aria-label="Pré-visualizar">${ICONES.olho}</button></div></div>`;
  }

  function listaDocs(docs, chave, limite = 60) {
    const ult = docs.filter(d => d.ultima), ant = docs.filter(d => !d.ultima);
    const abertas = S.antigas.has(chave);
    const mostrar = (S.mais[chave] ? ult : ult.slice(0, limite));
    let h = '<div class="lista">' + mostrar.map(d => itemDoc(d)).join('') + '</div>';
    if (ult.length > mostrar.length) h += `<button class="mostrar" data-mais="${esc(chave)}">Mostrar mais ${ult.length - mostrar.length}</button>`;
    if (ant.length) {
      h += `<button class="mostrar" data-antigas="${esc(chave)}">${abertas ? 'Esconder' : 'Mostrar'} ${ant.length} revisão(ões) antiga(s)</button>`;
      if (abertas) h += '<div class="lista">' + ant.map(d => itemDoc(d)).join('') + '</div>';
    }
    return h;
  }

  function porTipo(docs, chaveBase) {
    const grupos = {};
    docs.forEach(d => { (grupos[d.tipo] = grupos[d.tipo] || []).push(d); });
    return Object.keys(grupos).sort((a, b) => T[a].ordem - T[b].ordem)
      .map(t => `<h3>${esc(T[t].nome)} <span class="n">(${grupos[t].filter(d => d.ultima).length})</span></h3>${listaDocs(grupos[t], chaveBase + ':' + t)}`).join('');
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
    const botoes = docs.slice(0, 6).map(d => `<span class="mini-pr" role="link" tabindex="0" data-doc="${esc(d.id)}" data-abrir="${esc(d.webUrl)}"><b>${esc(d.revTxt)}</b> ${esc(T[d.tipo].nome)}${pr.como === 'painel' && docs.length > 1 ? ' · ' + esc(d.nome.slice(0, 18)) : ''}</span>`).join('');
    return `<div class="item${realce ? ' pressionando' : ''}" id="peca-${esc(P.norm(p.id_peca))}" data-ir="#/p/${encodeURIComponent(p.id_peca)}" data-prevpeca="${esc(p.id_peca)}">
      <div class="ic">${esc(base.slice(0, 3))}</div>
      <div class="tx"><div class="nm">${esc(p.nome_peca || base)}</div>
        <div class="sub">${esc(base)}${p.serial ? ' · OP ' + esc(p.serial) : ''} ${statusTxt(p)}${p._semCadastro ? ' <span class="tag alerta">sem cadastro da peça</span>' : ''}</div>
        <div class="pecas-pr">${botoes || (S.cat ? '<span class="sub">sem prancha ligada</span>' : '')}</div></div></div>`;
  }

  /* ───────── telas ───────── */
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

  function statusHtml() {
    const od = S.carregandoOD ? `OneDrive: lendo… ${S.progresso || ''}` :
      S.cat ? `OneDrive ${dataHora(S.odEm)} · ${S.cat.docs.length} pranchas · ${S.cat.modulos.size} módulos` : 'OneDrive: não carregado';
    const pr = S.carregandoProd ? 'Cadastro: lendo…' : S.prod ? `Cadastro: ${S.prod.total} peças` : 'Cadastro: não carregado';
    return `<span>${esc(od)}</span><span>·</span><span>${esc(pr)}</span><button data-acao="atualizar" aria-label="Atualizar">Atualizar</button>`;
  }
  function renderStatus() { const s = $('#status'); if (s) s.innerHTML = statusHtml(); }

  function chipsFiltro() {
    const raios = S.cat ? [...S.cat.raios.values()].sort((a, b) => a.raio.localeCompare(b.raio)) : [];
    const tipos = S.cat ? [...new Set(S.cat.docs.map(d => d.tipo))].sort((a, b) => T[a].ordem - T[b].ordem) : [];
    if (!raios.length) return '';
    return `<div class="chips" role="group" aria-label="Raio">
        <button class="chip ${!S.raio ? 'on' : ''}" data-raio="">Todos os raios</button>
        ${raios.map(r => `<button class="chip ${S.raio === r.raio ? 'on' : ''}" data-raio="${r.raio}">Raio ${r.raio} · ${esc(r.nome)}</button>`).join('')}
      </div>
      <div class="chips" role="group" aria-label="Tipo">
        <button class="chip ${!S.tipo ? 'on' : ''}" data-tipo="">Todos os tipos</button>
        ${tipos.map(t => `<button class="chip ${S.tipo === t ? 'on' : ''}" data-tipo="${t}">${esc(T[t].nome)}</button>`).join('')}
      </div>`;
  }

  function telaInicio() {
    let h = avisos() + chipsFiltro();
    const raioOk = r => !S.raio || r === S.raio;
    if (S.tipo && S.cat) {
      const docs = S.cat.docs.filter(d => d.tipo === S.tipo && raioOk(d.raio));
      h += `<div class="bloco"><h2>${esc(T[S.tipo].nome)} <span class="n">${docs.filter(d => d.ultima).length}</span></h2>${listaDocs(docs, 'tipo:' + S.tipo + S.raio, 80)}</div>`;
      return h;
    }
    const mods = modulosConhecidos();
    const porRaio = new Map();
    mods.forEach(c => { const i = infoModulo(c); const r = i.raio || '—'; if (!raioOk(i.raio)) return; if (!porRaio.has(r)) porRaio.set(r, { nome: i.raioNome, lista: [] }); porRaio.get(r).lista.push(i); });
    [...porRaio.keys()].sort().forEach(r => {
      const g = porRaio.get(r);
      const doRaio = S.cat && S.cat.raios.get(r) ? S.cat.raios.get(r).docs.map(doc) : [];
      h += `<div class="bloco"><h2>${r === '—' ? 'Sem raio identificado' : 'Raio ' + esc(r) + ' · ' + esc(g.nome || '')} <span class="n">${g.lista.length} módulos</span></h2>
        <div class="grade-mod">${g.lista.map(i => `<a class="mod" href="#/m/${encodeURIComponent(i.codigo)}">${esc(i.codigo)}<small>${i.docs.filter(d => d.ultima).length} pr · ${i.nPecas} pç</small></a>`).join('')}</div>
        ${doRaio.length ? `<h3>Documentos do raio</h3>${listaDocs(doRaio, 'raio:' + r, 6)}` : ''}</div>`;
    });
    if (S.cat && S.cat.geral.length && !S.raio) h += `<div class="bloco"><h2>Geral <span class="n">${S.cat.geral.length}</span></h2>${listaDocs(S.cat.geral.map(doc), 'geral', 10)}</div>`;
    if (!mods.length && !S.carregandoOD && !S.carregandoProd) h += '<div class="vazio">Nada carregado ainda.</div>';
    return h;
  }

  function telaBusca(q) {
    const k = chaveBusca(q);
    if (!k) return telaInicio();
    let h = avisos() + chipsFiltro();
    const raioOk = r => !S.raio || r === S.raio;
    // atalho: OP lida/digitada
    const pOP = S.prod && S.prod.porSerial.get(String(q).trim().toUpperCase());
    if (pOP) h += `<div class="bloco"><h2>OP ${esc(q)}</h2><div class="lista">${itemPeca(pOP)}</div></div>`;
    const mods = modulosConhecidos().filter(c => chaveBusca(c).includes(k) && raioOk(infoModulo(c).raio));
    if (mods.length) h += `<div class="bloco"><h2>Módulos <span class="n">${mods.length}</span></h2><div class="grade-mod">${mods.slice(0, 60).map(c => { const i = infoModulo(c); return `<a class="mod" href="#/m/${encodeURIComponent(c)}">${esc(c)}<small>${i.docs.filter(d => d.ultima).length} pr · ${i.nPecas} pç</small></a>`; }).join('')}</div></div>`;
    if (S.prod) {
      const pecas = [...S.prod.porId.values()].filter(p => [p.id_peca, p.nome_peca, p.serial].some(v => chaveBusca(v).includes(k)));
      if (pecas.length) {
        const lim = S.mais.buscaPecas ? pecas.length : 30;
        h += `<div class="bloco"><h2>Peças do cadastro <span class="n">${pecas.length}</span></h2><div class="lista">${pecas.slice(0, lim).map(p => itemPeca(p)).join('')}</div>${pecas.length > lim ? `<button class="mostrar" data-mais="buscaPecas">Mostrar mais ${pecas.length - lim}</button>` : ''}</div>`;
      }
    }
    if (S.cat) {
      const docs = S.cat.docs.filter(d => (!S.tipo || d.tipo === S.tipo) && raioOk(d.raio) &&
        (chaveBusca(d.nome).includes(k) || d.paineis.some(x => chaveBusca(x).includes(k)) || d.modulos.some(x => chaveBusca(x).includes(k))));
      if (docs.length) h += `<div class="bloco"><h2>Pranchas <span class="n">${docs.filter(d => d.ultima).length}</span></h2>${listaDocs(docs, 'busca:' + k, 40)}</div>`;
    }
    if (h === avisos() + chipsFiltro()) h += `<div class="vazio">Nada encontrado para “${esc(q)}”.</div>`;
    return h;
  }

  function telaModulo(cod, realcePeca) {
    cod = P.normModulo(cod) || cod;
    const i = infoModulo(cod);
    let h = `<div class="cab"><button class="voltar" data-acao="voltar" aria-label="Voltar">←</button><div><h1>Módulo ${esc(cod)}</h1>
      <div class="sub">${i.raio ? 'Raio ' + esc(i.raio) + (i.raioNome ? ' · ' + esc(i.raioNome) : '') : ''}</div></div></div>`;
    h += avisos();
    const irmaos = i.m ? [...i.m.irmaos].sort(ordemMod) : [];
    const diverge = i.docs.filter(d => d.pastaDiverge);
    h += `<div class="btns" style="margin-bottom:12px">
      <a class="btn sec" href="#/etiquetas?m=${encodeURIComponent(cod)}">${ICONES.etiqueta.replace('<svg', '<svg width="18" height="18"')} Etiqueta do módulo</a>
      ${irmaos.map(x => `<a class="btn sec" href="#/m/${encodeURIComponent(x)}">Mesma parede: ${esc(x)}</a>`).join('')}</div>`;
    if (diverge.length) h += `<div class="aviso">${diverge.length} prancha(s) deste módulo estão numa pasta com outro código (pasta ≠ nome do arquivo). Conferir com o projetista.</div>`;

    // peça lida no leitor
    const pLida = realcePeca && pecaPorId(realcePeca);
    if (pLida) h += `<div class="bloco"><h2>Peça lida</h2><div class="lista">${itemPeca(pLida, true)}</div></div>`;

    // componentes (cadastro) e pranchas lado a lado no PC
    h += '<div class="duas">';
    h += `<div class="bloco"><h2>Componentes do módulo <span class="n">${i.nPecas} peça(s) no cadastro</span></h2>`;
    if (!S.prod) h += `<div class="vazio">${S.carregandoProd ? 'Lendo o cadastro…' : 'Cadastro de peças indisponível.'}</div>`;
    else if (!i.produtos.length) h += '<div class="vazio">Nenhum produto deste módulo no cadastro.</div>';
    else i.produtos.forEach(pr => {
      h += `<h3>${esc(pr.id_produto)}${pr.nome_produto ? ' · ' + esc(pr.nome_produto) : ''}${pr.data_programada ? ' · programado ' + esc(pr.data_programada) : ''}</h3>
        <div class="lista">${pr.pecas.map(p => itemPeca(p, realcePeca && P.norm(p.id_peca) === P.norm(realcePeca))).join('')}</div>`;
    });
    h += '</div>';

    // pranchas
    h += `<div class="bloco"><h2>Pranchas do módulo <span class="n">${i.docs.filter(d => d.ultima).length}</span></h2>`;
    h += S.cat ? (i.docs.length ? porTipo(i.docs, 'mod:' + cod) : '<div class="vazio">Nenhuma prancha com este código no nome.</div>')
      : `<div class="vazio">${S.carregandoOD ? 'Lendo o OneDrive…' : 'Entre com a conta Microsoft para ver as pranchas.'}</div>`;
    h += '</div></div>';
    const doRaio = S.cat && i.raio && S.cat.raios.get(i.raio) ? S.cat.raios.get(i.raio).docs.map(doc) : [];
    if (doRaio.length) h += `<div class="bloco"><h2>Documentos do raio ${esc(i.raio)} <span class="n">${doRaio.filter(d => d.ultima).length}</span></h2>${porTipo(doRaio, 'mraio:' + i.raio)}</div>`;
    return h;
  }

  function telaPeca(id) {
    const p = pecaPorId(id);
    let h = `<div class="cab"><button class="voltar" data-acao="voltar" aria-label="Voltar">←</button><div><h1>${esc(p ? (p.nome_peca || id) : id)}</h1><div class="sub">${esc(id)}</div></div></div>`;
    h += avisos();
    if (!p) return h + `<div class="vazio">${S.carregandoProd ? 'Lendo o cadastro…' : 'Peça não encontrada no cadastro.'}</div>`;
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
    h += !S.cat ? '<div class="vazio">Entre com a conta Microsoft para ver as pranchas.</div>'
      : pr.docs.length ? listaDocs(ultimasPrimeiro(pr.docs), 'peca:' + id) : '<div class="vazio">Nenhuma prancha ligada a esta peça pelo nome do arquivo. Veja as pranchas do módulo.</div>';
    return h + '</div>';
  }

  function telaLeitor() {
    return `<div class="cab"><button class="voltar" data-acao="voltar" aria-label="Voltar">←</button><div><h1>Ler etiqueta</h1><div class="sub">Código de barras da peça (OP), etiqueta de módulo ou QR</div></div></div>
      ${avisos()}<div class="bloco"><div id="reader"></div>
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
    let h = `<div class="cab"><button class="voltar" data-acao="voltar" aria-label="Voltar">←</button><div><h1>Etiquetas</h1><div class="sub">100 × 50 mm · mesma impressora do app de produção</div></div></div>`;
    h += `<div class="chips"><button class="chip ${SEL.aba === 'mod' ? 'on' : ''}" data-aba="mod">Módulos</button><button class="chip ${SEL.aba === 'peca' ? 'on' : ''}" data-aba="peca">Peças (igual ao app de produção)</button></div>`;
    h += `<div class="bloco"><label class="campo"><span>Filtrar</span><input id="etq-filtro" value="${esc(SEL.filtro)}" placeholder="${SEL.aba === 'mod' ? 'ex.: MI-1, CL-1-1' : 'módulo, nome, ID ou OP'}"></label>`;
    let lista = [];
    const k = chaveBusca(SEL.filtro);
    if (SEL.aba === 'mod') {
      lista = modulosConhecidos().filter(c => !k || chaveBusca(c).includes(k));
      h += `<div class="btns"><button class="btn sec" data-acao="etq-todos">Marcar ${lista.length} visíveis</button><button class="btn sec" data-acao="etq-nenhum">Desmarcar</button>
        <button class="btn" data-acao="etq-imprimir">${ICONES.etiqueta.replace('<svg', '<svg width="18" height="18"')} Imprimir ${SEL.mods.size}</button></div>`;
      const primeiro = [...SEL.mods][0];
      if (primeiro) h += `<h3>Prévia</h3><div class="etq-prev">${VP_ETQ.previa(VP_ETQ.htmlModulo(infoModulo(primeiro)))}</div>`;
      h += `<div class="lista sel-lista" style="margin-top:8px">${lista.slice(0, 300).map(c => { const i = infoModulo(c); return `<label class="item"><input type="checkbox" data-selmod="${esc(c)}" ${SEL.mods.has(c) ? 'checked' : ''}><div class="tx"><div class="nm">${esc(c)}</div><div class="sub">${i.raio ? 'Raio ' + esc(i.raio) : ''} · ${i.nPecas} peça(s)</div></div></label>`; }).join('')}</div>`;
    } else {
      const todas = S.prod ? [...S.prod.porId.values()] : [];
      lista = todas.filter(p => !k || [p.id_peca, p.nome_peca, p.serial, p.produto].some(v => chaveBusca(v).includes(k)));
      if (!S.prod) h += '<div class="vazio">Cadastro de peças ainda não carregou.</div>';
      h += `<div class="btns"><button class="btn sec" data-acao="etq-todos">Marcar visíveis com OP</button><button class="btn sec" data-acao="etq-nenhum">Desmarcar</button>
        <button class="btn" data-acao="etq-imprimir">${ICONES.etiqueta.replace('<svg', '<svg width="18" height="18"')} Imprimir ${SEL.pecas.size}</button></div>`;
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
    return `<div class="cab"><button class="voltar" data-acao="voltar" aria-label="Voltar">←</button><div><h1>Conta e atualização</h1><div class="sub">Versão ${esc(C.VERSAO)}</div></div></div>
      ${avisos()}
      <div class="bloco"><h2>Conta Microsoft</h2>
        <div class="sub">${VP_AUTH.temSessao() ? 'Conectado neste aparelho.' : 'Não conectado neste aparelho.'}</div>
        <div class="btns" style="margin-top:8px">${VP_AUTH.temSessao() ? '<button class="btn sec" data-acao="sair">Sair</button>' : `<button class="btn" data-acao="entrar" ${cid ? '' : 'disabled'}>Entrar</button>`}
          <button class="btn sec" data-acao="atualizar">${ICONES.atualizar.replace('<svg', '<svg width="18" height="18"')} Atualizar agora</button></div>
        <div class="sub" style="margin-top:8px">Pasta lida: <code>${esc(C.PASTA)}</code></div></div>
      <div class="bloco"><h2>Login Microsoft (uma vez)</h2>
        ${C.CLIENT_ID ? `<div class="sub">Client ID configurado no app.</div>` : `<label class="campo"><span>ID do aplicativo (cliente)</span><input id="cid" value="${esc(cid)}" placeholder="00000000-0000-0000-0000-000000000000"></label><button class="btn" data-acao="salvar-cid">Salvar neste aparelho</button>`}
        <ol class="passos">
          <li>Criar a conta gratuita do Azure com a conta Microsoft pessoal (cria o "Diretório padrão").</li>
          <li>Entra ID → Registros de aplicativo → Novo registro. Nome: <code>Visia-Projetos</code>. Tipos de conta: <b>Somente contas pessoais da Microsoft</b>.</li>
          <li>URI de redirecionamento: plataforma <b>Aplicativo de página única (SPA)</b>, endereço <code>${esc(VP_AUTH.redirectUri())}</code></li>
          <li>Copiar o <b>ID do aplicativo (cliente)</b> e colar aqui.</li>
        </ol></div>
      <div class="bloco"><h2>Dados neste aparelho</h2><div class="sub">A lista de arquivos e o cadastro ficam guardados aqui para abrir rápido. Nada vai para o GitHub.</div>
        <div class="btns" style="margin-top:8px"><button class="btn sec" data-acao="limpar">Apagar dados deste aparelho</button></div></div>`;
  }

  /* ───────── roteamento ───────── */
  function rota() {
    const h = location.hash || '#/';
    const [caminho, qs] = h.slice(1).split('?');
    return { partes: caminho.split('/').filter(Boolean).map(decodeURIComponent), params: new URLSearchParams(qs || '') };
  }

  let telaAtual = '';
  function render() {
    fecharPrevia();                                   // a janelinha não atravessa a troca de tela
    const { partes, params } = rota();
    const tela = partes[0] || 'inicio';
    if (telaAtual === 'ler' && tela !== 'ler') VP_LEITOR.parar();
    const busca = $('#q');
    let h;
    try {
      if (tela !== 'busca' && busca && document.activeElement !== busca) busca.value = '';
      if (tela === 'm') h = telaModulo(partes[1] || '', params.get('peca'));
      else if (tela === 'p') h = telaPeca(partes.slice(1).join('/'));
      else if (tela === 'busca') { if (busca && document.activeElement !== busca) busca.value = params.get('q') || ''; h = telaBusca(params.get('q') || ''); }
      else if (tela === 'ler') h = telaLeitor();
      else if (tela === 'etiquetas') h = telaEtiquetas(params);
      else if (tela === 'config') h = telaConfig();
      else { if (busca && document.activeElement !== busca) busca.value = ''; h = telaInicio(); }
    } catch (e) { console.error(e); h = `<div class="aviso erro">Erro ao montar a tela: ${esc(e.message)}</div>`; }
    if (tela === 'ler' && telaAtual === 'ler' && $('#reader')) { renderStatus(); return; }   // não reinicia a câmera
    app().innerHTML = `<div class="status" id="status">${statusHtml()}</div>` + h;
    ajustarPrevias();
    if (tela === 'ler') VP_LEITOR.iniciar('reader', resolverLeitura).catch(e => toast('Câmera: ' + (e && e.message ? e.message : e)));
    if (tela === 'm' && params.get('peca')) { const el = document.getElementById('peca-' + P.norm(params.get('peca'))); el && el.scrollIntoView({ block: 'center' }); }
    telaAtual = tela;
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
  function fecharPrevia() { const f = $('#prev'); if (f) f.remove(); }
  async function abrirPrevia(docId) {
    const d = doc(docId);
    if (!d) { toast('Sem prancha para pré-visualizar.'); return; }
    fecharPrevia();
    const f = document.createElement('div');
    f.className = 'fundo-prev'; f.id = 'prev';
    f.innerHTML = `<div class="prev" role="dialog" aria-modal="true" aria-label="Pré-visualização">
      <div class="puxador"></div>
      <div class="prev-cab"><div class="tx"><div class="nm">${esc(d.nome)}</div>
        <div class="sub">${esc(T[d.tipo].nome)} · ${esc(d.revTxt)}${d.ultima ? ' (última)' : ' (antiga)'} · ${esc(d.modulos.join(', ') || (d.raio ? 'Raio ' + d.raio : 'Geral'))} · ${esc(dataHora(d.data))} · ${esc(tamanho(d.tamanho))}</div></div>
        <button class="olho" data-fechar aria-label="Fechar">✕</button></div>
      <div class="prev-img" id="prev-img"><div class="giro" aria-label="carregando"></div></div>
      <div class="prev-pe"><button class="btn sec" data-fechar>Fechar</button>${d.pastaUrl ? `<button class="btn sec" data-abrir="${esc(d.pastaUrl)}">Pasta</button>` : ''}<button class="btn" data-abrir="${esc(d.webUrl)}">Abrir</button></div></div>`;
    document.body.appendChild(f);
    const alvo = $('#prev-img');
    try {
      let url = S.miniaturas.get(docId);
      if (!url) { url = await VP_GRAPH.miniatura(docId); if (url) S.miniaturas.set(docId, url); }
      if (!$('#prev')) return;
      alvo.innerHTML = url ? `<img src="${esc(url)}" alt="Prévia de ${esc(d.nome)}">` : '<div class="msg">O OneDrive não gerou prévia para este arquivo.</div>';
    } catch (e) {
      if (!$('#prev')) return;
      alvo.innerHTML = `<div class="msg">${e instanceof VP_GRAPH.ErroLogin ? 'Entre com a conta Microsoft para ver a prévia.' : 'Prévia indisponível: ' + esc(e.message)}</div>`;
    }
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
    if (!el || (e.pointerType === 'mouse' && e.button !== 0)) return;
    cancelarLP(); LP.disparou = false; LP.el = el; LP.x = e.clientX; LP.y = e.clientY;
    el.classList.add('pressionando');
    LP.timer = setTimeout(() => {
      LP.disparou = true; const alvo = alvoPrevia(el); cancelarLP();
      try { navigator.vibrate && navigator.vibrate(25); } catch (_) {}
      alvo ? abrirPrevia(alvo) : toast('Sem prancha ligada a esta peça.');
    }, 480);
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
    const prev = t.closest('[data-prev]'); if (prev) { e.preventDefault(); e.stopPropagation(); abrirPrevia(prev.dataset.prev); return; }
    const ab = t.closest('[data-abrir]'); if (ab) { e.preventDefault(); e.stopPropagation(); abrirUrl(ab.dataset.abrir); return; }
    const ir = t.closest('[data-ir]'); if (ir) { location.hash = ir.dataset.ir; return; }
    const ch = t.closest('[data-raio]'); if (ch) { S.raio = ch.dataset.raio; LS.gravar('vp_f_raio', S.raio); render(); return; }
    const tp = t.closest('[data-tipo]'); if (tp) { S.tipo = tp.dataset.tipo; LS.gravar('vp_f_tipo', S.tipo); render(); return; }
    const an = t.closest('[data-antigas]'); if (an) { const k = an.dataset.antigas; S.antigas.has(k) ? S.antigas.delete(k) : S.antigas.add(k); render(); return; }
    const ma = t.closest('[data-mais]'); if (ma) { S.mais[ma.dataset.mais] = true; render(); return; }
    const aba = t.closest('[data-aba]'); if (aba) { SEL.aba = aba.dataset.aba; SEL.filtro = ''; history.replaceState(null, '', '#/etiquetas'); render(); return; }
    const ac = t.closest('[data-acao]'); if (!ac) return;
    const a = ac.dataset.acao;
    if (a === 'voltar') { history.length > 1 ? history.back() : (location.hash = '#/'); }
    else if (a === 'entrar') VP_AUTH.entrar(location.hash.startsWith('#/config') ? '#/' : location.hash);
    else if (a === 'sair') { VP_AUTH.sair(); toast('Saiu da conta neste aparelho.'); render(); }
    else if (a === 'atualizar') { atualizarProducao(); atualizarOneDrive(true); }
    else if (a === 'salvar-cid') { const v = ($('#cid') || {}).value || ''; if (!/^[0-9a-f-]{36}$/i.test(v.trim())) { toast('O ID tem o formato 00000000-0000-0000-0000-000000000000.'); return; } VP_AUTH.definirClientId(v); toast('Salvo. Agora toque em Entrar.'); render(); }
    else if (a === 'limpar') { if (confirm('Apagar a lista de arquivos, o cadastro guardado e o login deste aparelho?')) { ['vp_onedrive', 'vp_producao', 'vp_token'].forEach(LS.apagar); location.reload(); } }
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
    if (e.key === 'Enter') { const el = e.target.closest && e.target.closest('[data-abrir][role=link]'); if (el) abrirUrl(el.dataset.abrir); }
  });
  document.addEventListener('change', e => {
    const m = e.target.closest('[data-selmod]'); if (m) { m.checked ? SEL.mods.add(m.dataset.selmod) : SEL.mods.delete(m.dataset.selmod); render(); return; }
    const p = e.target.closest('[data-selpeca]'); if (p) { p.checked ? SEL.pecas.add(p.dataset.selpeca) : SEL.pecas.delete(p.dataset.selpeca); render(); }
  });
  let tFiltro = null;
  document.addEventListener('input', e => {
    if (e.target.id === 'etq-filtro') { SEL.filtro = e.target.value; clearTimeout(tFiltro); tFiltro = setTimeout(() => { const pos = e.target.selectionStart; render(); const n = $('#etq-filtro'); if (n) { n.focus(); n.setSelectionRange(pos, pos); } }, 250); }
  });
  document.addEventListener('submit', e => {
    if (e.target.dataset.form === 'manual') { e.preventDefault(); const v = ($('#manual') || {}).value || ''; if (v.trim()) resolverLeitura(v.trim()); }
  });

  /* ───────── início ───────── */
  function montarTopo() {
    $('#btn-ler').innerHTML = ICONES.camera; $('#btn-etq').innerHTML = ICONES.etiqueta; $('#btn-conta').innerHTML = ICONES.config;
    const q = $('#q');
    let t = null;
    q.addEventListener('input', () => {
      clearTimeout(t);
      t = setTimeout(() => {
        const v = q.value.trim();
        const alvo = v ? '#/busca?q=' + encodeURIComponent(v) : '#/';
        if (location.hash.startsWith('#/busca') || !v) history.replaceState(null, '', alvo); else history.pushState(null, '', alvo);
        render();
      }, 180);
    });
    q.addEventListener('keydown', e => { if (e.key === 'Enter') { q.blur(); } });
    $('#limpar').addEventListener('click', () => { q.value = ''; location.hash = '#/'; q.focus(); });
  }

  async function iniciar() {
    montarTopo();
    const ret = await VP_AUTH.tratarRetorno();
    if (ret.erro) S.loginErro = ret.erro;
    aplicarOneDrive(LS.ler(K_OD));
    aplicarProducao(VP_PROD.doCache());
    window.addEventListener('hashchange', render);
    window.addEventListener('popstate', render);
    render();
    atualizarProducao();
    if (VP_AUTH.clientId() && !ret.erro) atualizarOneDrive(false);
    else if (!VP_AUTH.clientId()) { S.odErro = 'config'; render(); }
  }

  if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
  document.addEventListener('DOMContentLoaded', iniciar);

  // usado nos testes
  window.__VP = { S, render, resolverLeitura, abrirPrevia };
})();
