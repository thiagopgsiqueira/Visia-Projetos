/* visor.js — abre o PDF dentro do app (PDF.js), sem passar pelo OneDrive.
   Baixa pelo Graph com o login do próprio usuário e guarda uma cópia neste aparelho (Cache Storage "vp-pdfs")
   para reabrir rápido e sem rede. Zoom: pinça, duplo toque, botões, Ctrl+roda no PC. Voltar do celular fecha.
   Também: troca de revisão, girar, tela cheia, informações com histórico e comparação lado a lado de duas revisões
   (zoom e rolagem andam juntos nos dois lados). */
const VP_VISOR = (() => {
  const CACHE = 'vp-pdfs';
  const MAX_PIXELS = 16e6;           // limite seguro de canvas no iPhone
  const ZOOM_MAX = 8;
  if (window.pdfjsLib) pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.js';

  let CFG = { revisoes: d => [d], aoAbrir: () => {} };
  let V = null;                      // visor aberto: { el, d, comp, paineis, info, cheia, sinc, historico }

  /* ── arquivo: cache do aparelho ou download ── */
  const chave = d => new URL('pdf-cache/' + encodeURIComponent(d.id) + '?m=' + encodeURIComponent(d.data || ''), location.href).href;
  async function bytesDo(d, progresso) {
    try {
      const c = await caches.open(CACHE);
      const r = await c.match(chave(d));
      if (r) return { buf: await r.arrayBuffer(), doCache: true };
    } catch (_) {}
    const buf = await VP_GRAPH.baixarArquivo(d.id, progresso);
    try {
      const c = await caches.open(CACHE);
      const prefixo = new URL('pdf-cache/' + encodeURIComponent(d.id) + '?', location.href).href;
      for (const req of await c.keys()) if (req.url.startsWith(prefixo)) await c.delete(req);   // versão velha do mesmo item
      await c.put(chave(d), new Response(buf.slice(0), { headers: { 'Content-Type': 'application/pdf' } }));
    } catch (_) {}
    return { buf, doCache: false };
  }
  async function tamanhoCache() {
    try {
      const c = await caches.open(CACHE); let n = 0, b = 0;
      for (const req of await c.keys()) { const r = await c.match(req); if (r) { n++; b += (await r.clone().arrayBuffer()).byteLength; } }
      return { n, b };
    } catch (_) { return { n: 0, b: 0 }; }
  }
  async function limparCache() { try { await caches.delete(CACHE); } catch (_) {} }

  /* ── um painel: um PDF com zoom, giro e gestos ── */
  class Painel {
    constructor(host, d, aoMudar, pagina, faixa) {
      this.d = d; this.host = host; this.aoMudar = aoMudar; this.paginaInicial = pagina || 0;
      this.faixa = faixa || null;        // [primeira, última]: só essas páginas (detalhe de uma esquadria)
      this.rot = 0; this.zoom = 1; this.fit = 1; this.pags = []; this.pdf = null; this.vivo = true; this.ouvintes = [];
      host.innerHTML = `<div class="vp-rot"></div><div class="visor-corpo"><div class="visor-pags"></div>
        <div class="visor-msg"><div class="giro"></div><div class="vp-prog">Abrindo…</div></div></div>`;
      this.corpo = host.querySelector('.visor-corpo'); this.pagsEl = host.querySelector('.visor-pags');
      this.rotulo(); this.gestos(); this.carregar();
    }
    rotulo(txt) { const r = this.host.querySelector('.vp-rot'); r.textContent = txt || ''; r.hidden = !txt; }
    async carregar() {
      const d = this.d, prog = this.host.querySelector('.vp-prog'), msg = this.host.querySelector('.visor-msg');
      let bytes;
      try { bytes = await bytesDo(d, f => { if (prog) prog.textContent = 'Baixando do OneDrive… ' + Math.round(f * 100) + '%'; }); }
      catch (e) {
        if (!this.vivo) return;
        const login = e instanceof VP_GRAPH.ErroLogin;
        msg.innerHTML = `<div>${login ? 'Entre com a conta Microsoft para abrir a prancha.' : 'Não consegui baixar: ' + esc(e.message)}</div>
          <div class="btns" style="justify-content:center;margin-top:10px">${login ? '<button class="btn" data-acao="entrar">Entrar</button>' : ''}<button class="btn sec" data-abrir="${esc(d.webUrl)}">Abrir no OneDrive</button></div>`;
        return;
      }
      if (!this.vivo) return;
      try {
        this.pdf = await pdfjsLib.getDocument({ data: new Uint8Array(bytes.buf), standardFontDataUrl: 'vendor/pdfjs/standard_fonts/', isEvalSupported: false }).promise;
      } catch (e) {
        msg.innerHTML = `<div>Arquivo PDF com problema: ${esc(e.message)}</div><button class="btn sec" data-abrir="${esc(d.webUrl)}" style="margin-top:10px">Abrir no OneDrive</button>`;
        return;
      }
      if (!this.vivo) { try { this.pdf.destroy(); } catch (_) {} return; }
      msg.remove();
      const ini = this.faixa ? Math.max(1, this.faixa[0]) : 1, fim = this.faixa ? Math.min(this.pdf.numPages, this.faixa[1]) : this.pdf.numPages;
      for (let i = ini; i <= fim; i++) {
        const pg = await this.pdf.getPage(i);
        if (!this.vivo) return;
        const wrap = document.createElement('div'); wrap.className = 'vpag'; wrap.dataset.i = this.pags.length + 1;
        const cv = document.createElement('canvas'); wrap.appendChild(cv); this.pagsEl.appendChild(wrap);
        this.pags.push({ pg, w: 0, h: 0, wrap, cv, escalaFeita: 0, tarefa: null });
      }
      this.obs = new IntersectionObserver(ents => ents.forEach(en => { if (en.isIntersecting) this.desenhar(this.pags[en.target.dataset.i - 1]); }), { root: this.corpo, rootMargin: '300px' });
      this.pags.forEach(p => this.obs.observe(p.wrap));
      this.medir(); this.aplicarZoom(1);
      if (this.paginaInicial > 1 && !this.faixa) this.irPara(this.paginaInicial);   // ex.: caderno inteiro a partir do detalhe
      this.corpo.addEventListener('scroll', () => this.mudou('scroll'), { passive: true });
      this.pronto = true; this.mudou('zoom');
    }
    medir() {
      this.pags.forEach(p => { const vp = p.pg.getViewport({ scale: 1, rotation: (p.pg.rotate + this.rot) % 360 }); p.w = vp.width; p.h = vp.height; p.escalaFeita = -1; });
      if (this.pags.length) this.fit = Math.max(0.05, (this.corpo.clientWidth - 16) / Math.max(...this.pags.map(p => p.w)));
    }
    aplicarZoom(z, ancora, silencioso) {
      if (!this.pags.length) return;
      const corpo = this.corpo, antes = this.zoom;
      z = Math.max(1, Math.min(ZOOM_MAX, z));
      const ax = ancora ? ancora.x : corpo.clientWidth / 2, ay = ancora ? ancora.y : corpo.clientHeight / 2;
      const cx = (corpo.scrollLeft + ax) / antes, cy = (corpo.scrollTop + ay) / antes;
      this.zoom = z;
      const e = this.fit * z;
      this.pags.forEach(p => { p.wrap.style.width = (p.w * e) + 'px'; p.wrap.style.height = (p.h * e) + 'px'; });
      // folha menor que a tela (prancha deitada no celular em pé): centraliza na altura
      const alturaTotal = this.pags.reduce((a, p) => a + p.h * e, 0) + 8 * (this.pags.length - 1);
      this.pagsEl.style.paddingTop = Math.max(8, Math.floor((corpo.clientHeight - alturaTotal) / 2)) + 'px';
      corpo.scrollLeft = cx * z - ax; corpo.scrollTop = cy * z - ay;
      clearTimeout(this.tRender); this.tRender = setTimeout(() => this.vivo && this.pags.forEach(p => { if (this.visivel(p)) this.desenhar(p); }), 120);
      if (!silencioso) this.mudou('zoom');
    }
    visivel(p) {
      const c = this.corpo.getBoundingClientRect(), r = p.wrap.getBoundingClientRect();
      return r.bottom > c.top - 300 && r.top < c.bottom + 300;
    }
    async desenhar(p) {
      if (!this.vivo || !p) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      let escala = this.fit * this.zoom * dpr;
      const px = p.w * p.h * escala * escala;
      if (px > MAX_PIXELS) escala *= Math.sqrt(MAX_PIXELS / px);
      if (Math.abs(p.escalaFeita - escala) < 0.01) return;
      if (p.tarefa) { try { p.tarefa.cancel(); } catch (_) {} }
      const vp = p.pg.getViewport({ scale: escala, rotation: (p.pg.rotate + this.rot) % 360 });
      const novo = document.createElement('canvas');
      novo.width = Math.floor(vp.width); novo.height = Math.floor(vp.height);
      p.tarefa = p.pg.render({ canvasContext: novo.getContext('2d', { alpha: false }), viewport: vp, background: '#fff' });
      const marca = p.tarefa;
      try { await marca.promise; } catch (_) { return; }          // cancelado por um zoom mais novo
      if (!this.vivo || !p.wrap.isConnected || p.tarefa !== marca) return;
      p.wrap.replaceChild(novo, p.cv); p.cv = novo; p.escalaFeita = escala; p.tarefa = null;
    }
    irPara(n) {
      const p = this.pags[n - 1]; if (!p) return;
      const c = this.corpo, r = p.wrap.getBoundingClientRect();
      const folga = Math.max(8, (c.clientHeight - r.height) / 2);      // folha deitada no celular em pé: centraliza a página pedida
      c.scrollTop = Math.max(0, r.top - c.getBoundingClientRect().top + c.scrollTop - folga);
      this.desenhar(p);
    }
    girar() { this.rot = (this.rot + 90) % 360; this.medir(); this.aplicarZoom(1); }
    ajustar() { this.medir(); this.aplicarZoom(1); }
    pagAtual() {
      const meio = this.corpo.getBoundingClientRect().top + this.corpo.clientHeight / 2;
      let atual = 1;
      this.pags.forEach((p, i) => { if (p.wrap.getBoundingClientRect().top <= meio) atual = i + 1; });
      return atual;
    }
    mudou(tipo) { if (this.aoMudar) this.aoMudar(this, tipo); }
    gestos() {
      const corpo = this.corpo;
      let pinca = null, ultimoToque = 0, arrasto = null;
      const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
      const local = (x, y) => { const r = corpo.getBoundingClientRect(); return { x: x - r.left, y: y - r.top }; };
      corpo.addEventListener('touchstart', e => {
        if (e.touches.length === 2) {
          const m = local((e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2);
          pinca = { d0: dist(e.touches), z0: this.zoom, m, f: 1 };
          this.pagsEl.style.transformOrigin = (corpo.scrollLeft + m.x) + 'px ' + (corpo.scrollTop + m.y) + 'px';
        } else if (e.touches.length === 1) {
          const agora = Date.now();
          if (agora - ultimoToque < 300) {                 // duplo toque
            e.preventDefault();
            this.aplicarZoom(this.zoom > 1.2 ? 1 : 3, local(e.touches[0].clientX, e.touches[0].clientY));
            ultimoToque = 0; return;
          }
          ultimoToque = agora;
        }
      }, { passive: false });
      corpo.addEventListener('touchmove', e => {
        if (!pinca || e.touches.length !== 2) return;
        e.preventDefault();
        pinca.f = Math.max(1 / pinca.z0, Math.min(ZOOM_MAX / pinca.z0, dist(e.touches) / pinca.d0));
        this.pagsEl.style.transform = 'scale(' + pinca.f + ')';
      }, { passive: false });
      const fimPinca = () => {
        if (!pinca) return;
        const p = pinca; pinca = null;
        this.pagsEl.style.transform = ''; this.pagsEl.style.transformOrigin = '';
        this.aplicarZoom(p.z0 * p.f, p.m);
      };
      corpo.addEventListener('touchend', e => { if (e.touches.length < 2) fimPinca(); });
      corpo.addEventListener('touchcancel', fimPinca);
      // PC: Ctrl+roda amplia; arrastar com o mouse move a folha; duplo clique alterna o zoom
      corpo.addEventListener('wheel', e => {
        if (!e.ctrlKey) return;
        e.preventDefault();
        this.aplicarZoom(this.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), local(e.clientX, e.clientY));
      }, { passive: false });
      corpo.addEventListener('dblclick', e => this.aplicarZoom(this.zoom > 1.2 ? 1 : 3, local(e.clientX, e.clientY)));
      corpo.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button === 0) { arrasto = { x: e.clientX, y: e.clientY, sl: corpo.scrollLeft, st: corpo.scrollTop }; corpo.classList.add('arrastando'); } });
      const mover = e => { if (arrasto) { corpo.scrollLeft = arrasto.sl - (e.clientX - arrasto.x); corpo.scrollTop = arrasto.st - (e.clientY - arrasto.y); } };
      const soltar = () => { arrasto = null; corpo.classList.remove('arrastando'); };
      window.addEventListener('pointermove', mover); window.addEventListener('pointerup', soltar);
      this.ouvintes.push(['pointermove', mover], ['pointerup', soltar]);
    }
    destruir() {
      this.vivo = false;
      try { this.obs && this.obs.disconnect(); } catch (_) {}
      this.pags.forEach(p => { try { p.tarefa && p.tarefa.cancel(); } catch (_) {} });
      try { this.pdf && this.pdf.destroy(); } catch (_) {}
      this.ouvintes.forEach(([t, f]) => window.removeEventListener(t, f));
      this.host.innerHTML = '';
    }
  }

  /* ── tela do visor ── */
  const T = () => VP_PARSER.TIPOS;
  const revs = d => { const l = CFG.revisoes(d) || [d]; return l.length ? l : [d]; };
  const rotRev = r => `${r.revTxt}${r.ultima ? ' (atual)' : ' (substituída)'}`;
  const ondeDe = d => (CFG.onde && CFG.onde(d)) || d.modulos.slice(0, 3).join(', ') + (d.modulos.length > 3 ? ` +${d.modulos.length - 3}` : '') || (d.raio ? 'Raio ' + d.raio : 'Geral');
  const ic = n => (ICONES[n] || '').replace('<svg', '<svg width="18" height="18" aria-hidden="true"');
  const ICO = {
    girar: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>',
    cheia: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"/></svg>',
    ajustar: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12h18M7 8l-4 4 4 4M17 8l4 4-4 4"/></svg>',
    comparar: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="7" height="16" rx="1"/><rect x="14" y="4" width="7" height="16" rx="1"/></svg>'
  };

  function montar() {
    const el = document.createElement('div');
    el.id = 'visor'; el.className = 'visor'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    el.innerHTML = `<div class="visor-topo" id="visor-topo"></div>
      <div class="visor-meio"><div class="visor-paineis" id="visor-paineis"><div class="vpainel" id="vpainel-0"></div></div>
        <aside class="visor-info" id="visor-info" hidden></aside></div>
      <div class="visor-pe" id="visor-pe"></div>
      <button class="vsair-cheia" data-vacao="cheia" hidden>Sair da tela cheia</button>`;
    document.body.appendChild(el);
    document.body.classList.add('com-visor');
    return el;
  }

  function desenharTopo() {
    if (V.faixa) return desenharTopoDetalhe();
    const d = V.d, lista = revs(d), comp = V.comp;
    const opc = (sel, excluir) => lista.filter(r => r.id !== excluir).map(r => `<option value="${esc(r.id)}" ${r.id === sel ? 'selected' : ''}>${esc(rotRev(r))} · ${esc(soData(r.data))}</option>`).join('');
    $v('#visor-topo').innerHTML = `
      <button class="vbtn" data-vacao="fechar" aria-label="Voltar">←</button>
      <div class="vtit"><div class="nm">${esc(d.nome)}</div><div class="sub">${V.rotulo ? '<b>' + esc(V.rotulo) + '</b> · ' : ''}${esc(T()[d.tipo].nome)} · ${esc(ondeDe(d))} · ${esc(soData(d.data))}</div></div>
      <div class="vferr">
        ${lista.length > 1 ? `<label class="vsel ${d.ultima ? 'atual' : 'velha'}"><span class="vsel-r">Revisão</span><select data-vsel="0" aria-label="Revisão">${opc(d.id)}</select></label>` : `<span class="vsel-fixo ${d.ultima ? 'atual' : 'velha'}">${esc(d.revTxt)}</span>`}
        ${comp ? `<label class="vsel comp"><span class="vsel-r">Comparar com</span><select data-vsel="1" aria-label="Comparar com a revisão">${opc(comp.id, d.id)}</select></label>` : ''}
        <span class="vgrupo vzoom"><button class="vbtn" data-vacao="menos" aria-label="Diminuir">−</button><span class="vz" id="vz">100%</span><button class="vbtn" data-vacao="mais" aria-label="Aumentar">+</button></span>
        <button class="vbtn" data-vacao="ajustar" aria-label="Ajustar à largura" title="Ajustar à largura">${ICO.ajustar}</button>
        <button class="vbtn" data-vacao="girar" aria-label="Girar" title="Girar">${ICO.girar}</button>
        ${lista.length > 1 ? `<button class="vbtn ${comp ? 'on' : ''}" data-vacao="comparar" aria-pressed="${!!comp}" aria-label="Comparar revisões" title="Comparar revisões">${ICO.comparar}</button>` : ''}
        <button class="vbtn" data-vacao="cheia" aria-label="Tela cheia" title="Tela cheia">${ICO.cheia}</button>
      </div>
      <button class="vbtn vinfo ${V.info ? 'on' : ''}" data-vacao="info" aria-pressed="${V.info}" aria-label="Informações do documento" title="Informações">i</button>
      <button class="vbtn vtxt" data-abrir="${esc(d.webUrl)}" aria-label="Abrir no OneDrive" title="Abrir no OneDrive">OneDrive</button>`;
    V.el.setAttribute('aria-label', 'Prancha ' + d.nome);
  }

  // detalhe de uma esquadria: só as páginas dela; revisão e comparação ficam no caderno inteiro
  function desenharTopoDetalhe() {
    const d = V.d, [a, b] = V.faixa;
    $v('#visor-topo').innerHTML = `
      <button class="vbtn" data-vacao="fechar" aria-label="Voltar">←</button>
      <div class="vtit"><div class="nm">${esc(V.titulo || d.nome)}</div><div class="sub">Só o detalhe · caderno de esquadrias ${esc(d.revTxt)}, ${a === b ? 'pág. ' + a : 'págs. ' + a + ' a ' + b}</div></div>
      <div class="vferr">
        <span class="vgrupo vzoom"><button class="vbtn" data-vacao="menos" aria-label="Diminuir">−</button><span class="vz" id="vz">100%</span><button class="vbtn" data-vacao="mais" aria-label="Aumentar">+</button></span>
        <button class="vbtn" data-vacao="ajustar" aria-label="Ajustar à largura" title="Ajustar à largura">${ICO.ajustar}</button>
        <button class="vbtn" data-vacao="girar" aria-label="Girar" title="Girar">${ICO.girar}</button>
        <button class="vbtn" data-vacao="cheia" aria-label="Tela cheia" title="Tela cheia">${ICO.cheia}</button>
      </div>
      <button class="vbtn vtxt" data-vacao="inteiro" title="Abrir o caderno inteiro nesta página">Caderno inteiro</button>`;
    V.el.setAttribute('aria-label', 'Detalhe ' + (V.titulo || d.nome));
  }

  function desenharInfo() {
    const box = $v('#visor-info'); if (!box) return;
    box.hidden = !V.info;
    if (!V.info) return;
    const d = V.d, lista = revs(d);
    const linha = (r, v) => v ? `<span class="ri-r">${r}</span><span>${esc(v)}</span>` : '';
    box.innerHTML = `<div class="ri-cab"><b>Documento</b><button class="vfechar-info" data-vacao="info" aria-label="Fechar informações">✕</button></div>
      <div class="ri-nome">${esc(d.nome)}</div>
      <div class="ri-grade">${linha('Tipo', T()[d.tipo].nome)}${linha('Módulos', d.modulos.join(', '))}${linha('Raio', d.raio ? d.raio + (d.raioNome ? ' · ' + d.raioNome : '') : '')}
        ${linha('Revisão', d.revTxt + (d.ultima ? ' (atual)' : ' (substituída)'))}${linha('Modificado', dataHora(d.data))}${linha('Tamanho', tamanho(d.tamanho))}${linha('Pasta', d.pasta)}</div>
      <div class="ri-tit">Histórico de revisões</div>
      ${lista.map(r => `<div class="ri-rev ${r.id === d.id ? 'eu' : ''}"><button class="ri-ver" data-vrev="${esc(r.id)}"><b>${esc(r.revTxt)}</b><span>${esc(dataHora(r.data))}</span><span class="st ${r.ultima ? 'ok' : ''}">${r.ultima ? 'Atual' : 'Substituída'}</span></button>
        ${r.id !== d.id ? `<button class="ri-comp" data-vcomp="${esc(r.id)}">Comparar</button>` : ''}</div>`).join('')}
      ${lista.length < 2 ? '<div class="ri-vazio">Só existe esta revisão na pasta do OneDrive.</div>' : ''}`;
  }

  function atualizarPe() {
    if (!V) return;
    const pe = $v('#visor-pe'), p = V.paineis[0]; if (!pe || !p) return;
    const z = Math.round(p.zoom * 100) + '%';
    const vz = $v('#vz'); if (vz) vz.textContent = z;
    pe.textContent = V.faixa ? `Detalhe: página ${p.pagAtual()} de ${p.pags.length} · pág. ${V.faixa[0] + p.pagAtual() - 1} do caderno · ${z}`
      : (p.pags.length > 1 ? `Página ${p.pagAtual()} de ${p.pags.length} · ` : '') + z + (V.comp ? ' · comparando, zoom e rolagem juntos' : '');
  }

  // comparação: o que acontece num lado acontece no outro (zoom e posição proporcional)
  function aoMudar(painel, tipo) {
    if (!V) return;
    if (V.comp && V.sinc && !V.sincronizando && V.paineis.length === 2) {
      const outro = V.paineis[0] === painel ? V.paineis[1] : V.paineis[0];
      if (outro && outro.pronto && painel.pronto) {
        V.sincronizando = true;
        if (tipo === 'zoom' && Math.abs(outro.zoom - painel.zoom) > 0.001) outro.aplicarZoom(painel.zoom, null, true);
        const a = painel.corpo, b = outro.corpo;
        const fx = a.scrollWidth > a.clientWidth ? a.scrollLeft / (a.scrollWidth - a.clientWidth) : 0;
        const fy = a.scrollHeight > a.clientHeight ? a.scrollTop / (a.scrollHeight - a.clientHeight) : 0;
        b.scrollLeft = fx * (b.scrollWidth - b.clientWidth); b.scrollTop = fy * (b.scrollHeight - b.clientHeight);
        requestAnimationFrame(() => { if (V) V.sincronizando = false; });
      }
    }
    atualizarPe();
  }

  function abrirPainel(i, d) {
    if (V.paineis[i]) V.paineis[i].destruir();
    const host = $v('#vpainel-' + i);
    const pag = i === 0 && V.pagina && d.id === V.paginaDe ? V.pagina : 0;
    const faixa = i === 0 && V.faixa && d.id === V.paginaDe ? V.faixa : null;
    V.paineis[i] = new Painel(host, d, aoMudar, pag, faixa);
    if (V.comp) V.paineis[i].rotulo(rotRev(d) + ' · ' + soData(d.data));
  }

  function trocarRevisao(id) {
    const r = revs(V.d).find(x => x.id === id) || (V.comp && revs(V.comp).find(x => x.id === id));
    if (!r) return;
    if (V.comp && r.id === V.comp.id) { V.comp = V.d; }     // escolheu a que estava do outro lado: inverte
    V.d = r; CFG.aoAbrir(r);
    desenharTopo(); desenharInfo(); abrirPainel(0, r);
    if (V.comp) { abrirPainel(1, V.comp); }
  }

  function comparar(id) {
    const lista = revs(V.d);
    let alvo = id ? lista.find(r => r.id === id) : null;
    if (!alvo) { const i = lista.indexOf(lista.find(r => r.id === V.d.id)); alvo = lista[i + 1] || lista.find(r => r.id !== V.d.id); }
    if (!alvo || alvo.id === V.d.id) return;
    V.comp = alvo;
    const box = $v('#visor-paineis');
    if (!$v('#vpainel-1')) { const h = document.createElement('div'); h.className = 'vpainel'; h.id = 'vpainel-1'; box.appendChild(h); }
    box.classList.add('dois');
    desenharTopo();
    V.paineis[0].rotulo(rotRev(V.d) + ' · ' + soData(V.d.data));
    setTimeout(() => { if (!V) return; V.paineis[0].ajustar(); abrirPainel(1, alvo); }, 30);
  }
  function pararComparar() {
    if (!V.comp) return;
    V.comp = null;
    if (V.paineis[1]) { V.paineis[1].destruir(); V.paineis.length = 1; }
    const h = $v('#vpainel-1'); if (h) h.remove();
    $v('#visor-paineis').classList.remove('dois');
    V.paineis[0].rotulo('');
    desenharTopo();
    setTimeout(() => V && V.paineis[0].ajustar(), 30);
  }

  function telaCheia(ligar) {
    V.cheia = ligar;
    V.el.classList.toggle('cheia', ligar);
    V.el.querySelector('.vsair-cheia').hidden = !ligar;
    try {
      if (ligar && document.documentElement.requestFullscreen && !document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
      if (!ligar && document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    } catch (_) {}
    setTimeout(() => V && V.paineis.forEach(p => p.ajustar()), 120);
  }

  function abrir(d, op) {
    if (!d) return;
    if (V) fechar(true);
    if (!window.pdfjsLib) { toast('Visualizador indisponível. Abrindo no OneDrive.'); window.open(d.webUrl, '_blank', 'noopener'); return; }
    const el = montar();
    V = { el, d, comp: null, paineis: [], info: false, cheia: false, sinc: true, historico: false,
      pagina: op && op.pagina ? +op.pagina : 0, paginaDe: d.id, rotulo: (op && op.rotulo) || '',
      faixa: op && op.faixa && op.faixa[0] ? [+op.faixa[0], +(op.faixa[1] || op.faixa[0])] : null, titulo: (op && op.titulo) || '' };
    try {   // vindo da prévia, o visor ocupa o lugar dela no histórico
      if (op && op.substituir && history.state && history.state.vpPrev) history.replaceState({ vpVisor: 1 }, '');
      else history.pushState({ vpVisor: 1 }, '');
      V.historico = true;
    } catch (_) {}
    CFG.aoAbrir(d);
    desenharTopo(); desenharInfo(); abrirPainel(0, d);
  }

  function fechar(semHistorico) {
    if (!V) return;
    const v = V; V = null;
    v.paineis.forEach(p => p.destruir());
    if (v.cheia && document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    v.el.remove(); document.body.classList.remove('com-visor');
    if (!semHistorico && v.historico && history.state && history.state.vpVisor) history.back();
  }

  const $v = s => V && V.el.querySelector(s);
  const soData = dataCurta;

  // botões do visor
  document.addEventListener('click', ev => {
    if (!V) return;
    const a = ev.target.closest('[data-vacao]');
    if (a) {
      ev.stopPropagation();
      const p = V.paineis[0], acao = a.dataset.vacao;
      if (acao === 'fechar') fechar();
      else if (acao === 'mais' || acao === 'menos') p.aplicarZoom(acao === 'mais' ? p.zoom * 1.5 : p.zoom / 1.5);
      else if (acao === 'ajustar') V.paineis.forEach(x => x.ajustar());
      else if (acao === 'girar') { V.paineis.forEach(x => x.girar()); }
      else if (acao === 'comparar') V.comp ? pararComparar() : comparar();
      else if (acao === 'cheia') telaCheia(!V.cheia);
      else if (acao === 'inteiro') {                      // do detalhe para o caderno inteiro, na mesma página
        V.pagina = V.faixa[0] + (p.pronto ? p.pagAtual() - 1 : 0); V.faixa = null;
        desenharTopo(); desenharInfo(); abrirPainel(0, V.d);
      }
      else if (acao === 'info') { V.info = !V.info; desenharTopo(); desenharInfo(); setTimeout(() => V && V.paineis.forEach(x => x.ajustar()), 30); }
      atualizarPe();
      return;
    }
    const r = ev.target.closest('[data-vrev]'); if (r) { ev.stopPropagation(); trocarRevisao(r.dataset.vrev); return; }
    const c = ev.target.closest('[data-vcomp]'); if (c) { ev.stopPropagation(); if (V.comp) pararComparar(); comparar(c.dataset.vcomp); return; }
  }, true);
  document.addEventListener('change', ev => {
    if (!V) return;
    const s = ev.target.closest('[data-vsel]'); if (!s) return;
    if (s.dataset.vsel === '1') { const alvo = revs(V.d).find(x => x.id === s.value); if (alvo) { V.comp = alvo; abrirPainel(1, alvo); desenharTopo(); } }
    else trocarRevisao(s.value);
  });
  // voltar do celular/navegador fecha o visor
  window.addEventListener('popstate', () => { if (V) fechar(true); });
  document.addEventListener('keydown', ev => { if (!V) return; if (ev.key === 'Escape') { V.cheia ? telaCheia(false) : fechar(); } });
  document.addEventListener('fullscreenchange', () => { if (V && V.cheia && !document.fullscreenElement) telaCheia(false); });
  window.addEventListener('resize', () => { clearTimeout(window.__vpRz); window.__vpRz = setTimeout(() => V && V.paineis.forEach(p => { p.medir(); p.aplicarZoom(p.zoom, null, true); }), 150); });
  // iPhone: impede o zoom da página inteira enquanto o visor está aberto
  document.addEventListener('gesturestart', e => { if (V) e.preventDefault(); });

  function configurar(c) { CFG = Object.assign(CFG, c || {}); }

  // bytes do PDF (cache do aparelho ou download), usados também na leitura do caderno de esquadrias
  return { abrir, fechar, aberto: () => !!V, tamanhoCache, limparCache, configurar, bytes: bytesDo };
})();
