/* visor.js — abre o PDF dentro do app (PDF.js), sem passar pelo OneDrive.
   Baixa pelo Graph com o login do próprio usuário, guarda uma cópia neste aparelho (Cache Storage "vp-pdfs")
   para reabrir rápido e sem rede. Zoom: pinça, duplo toque, botões, Ctrl+roda no PC. Voltar do celular fecha. */
const VP_VISOR = (() => {
  const CACHE = 'vp-pdfs';
  const MAX_PIXELS = 16e6;           // limite seguro de canvas no iPhone
  const ZOOM_MAX = 8;
  if (window.pdfjsLib) pdfjsLib.GlobalWorkerOptions.workerSrc = 'vendor/pdfjs/pdf.worker.min.js';

  let E = null;                      // estado do visor aberto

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
      for (const req of await c.keys()) if (req.url.startsWith(prefixo)) await c.delete(req);   // revisão velha do mesmo item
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

  /* ── tela ── */
  function montar(d) {
    const el = document.createElement('div');
    el.id = 'visor'; el.className = 'visor'; el.setAttribute('role', 'dialog'); el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', 'Prancha ' + d.nome);
    el.innerHTML = `<div class="visor-topo">
        <button class="vbtn" data-vfechar aria-label="Voltar">←</button>
        <div class="vtit"><div class="nm">${esc(d.nome)}</div><div class="sub">${esc(VP_PARSER.TIPOS[d.tipo].nome)} · ${esc(d.revTxt)}${d.ultima ? '' : ' (antiga)'} · ${esc(d.modulos.slice(0, 3).join(', ') || (d.raio ? 'Raio ' + d.raio : ''))}</div></div>
        <button class="vbtn" data-vzoom="-" aria-label="Diminuir">−</button>
        <button class="vbtn" data-vzoom="fit" aria-label="Ajustar à tela">⤢</button>
        <button class="vbtn" data-vzoom="+" aria-label="Aumentar">+</button>
        <button class="vbtn vtxt" data-abrir="${esc(d.webUrl)}" aria-label="Abrir no OneDrive" title="Abrir no OneDrive">OneDrive</button>
      </div>
      <div class="visor-corpo" id="visor-corpo"><div class="visor-pags" id="visor-pags"></div>
        <div class="visor-msg" id="visor-msg"><div class="giro"></div><div id="visor-prog">Abrindo…</div></div></div>
      <div class="visor-pe" id="visor-pe"></div>`;
    document.body.appendChild(el);
    document.body.classList.add('com-visor');
    return el;
  }

  async function abrir(d) {
    if (!d) return;
    if (E) fechar(true);
    if (!window.pdfjsLib) { toast('Visualizador indisponível. Abrindo no OneDrive.'); window.open(d.webUrl, '_blank', 'noopener'); return; }
    const el = montar(d);
    E = { d, el, pdf: null, zoom: 1, fit: 1, pags: [], gera: 0, obs: null, historico: false };
    try { history.pushState({ vpVisor: 1 }, ''); E.historico = true; } catch (_) {}
    ligarGestos();
    const prog = document.getElementById('visor-prog');
    let bytes;
    try {
      bytes = await bytesDo(d, f => { if (prog) prog.textContent = 'Baixando do OneDrive… ' + Math.round(f * 100) + '%'; });
    } catch (e) {
      if (!E || E.d !== d) return;
      const login = e instanceof VP_GRAPH.ErroLogin;
      document.getElementById('visor-msg').innerHTML = `<div>${login ? 'Entre com a conta Microsoft para abrir a prancha.' : 'Não consegui baixar: ' + esc(e.message)}</div>
        <div class="btns" style="justify-content:center;margin-top:10px">${login ? '<button class="btn" data-acao="entrar">Entrar</button>' : ''}<button class="btn sec" data-abrir="${esc(d.webUrl)}">Abrir no OneDrive</button></div>`;
      return;
    }
    if (!E || E.d !== d) return;
    try {
      E.pdf = await pdfjsLib.getDocument({ data: new Uint8Array(bytes.buf), standardFontDataUrl: 'vendor/pdfjs/standard_fonts/', isEvalSupported: false }).promise;
    } catch (e) {
      document.getElementById('visor-msg').innerHTML = `<div>Arquivo PDF com problema: ${esc(e.message)}</div><button class="btn sec" data-abrir="${esc(d.webUrl)}" style="margin-top:10px">Abrir no OneDrive</button>`;
      return;
    }
    if (!E || E.d !== d) { try { E && E.pdf && E.pdf.destroy(); } catch (_) {} return; }
    document.getElementById('visor-msg').remove();
    await prepararPaginas();
  }

  async function prepararPaginas() {
    const pagsEl = document.getElementById('visor-pags');
    const corpo = document.getElementById('visor-corpo');
    E.pags = [];
    for (let i = 1; i <= E.pdf.numPages; i++) {
      const pg = await E.pdf.getPage(i);
      const vp = pg.getViewport({ scale: 1 });
      const wrap = document.createElement('div'); wrap.className = 'vpag'; wrap.dataset.i = i;
      const cv = document.createElement('canvas'); wrap.appendChild(cv); pagsEl.appendChild(wrap);
      E.pags.push({ pg, w: vp.width, h: vp.height, wrap, cv, escalaFeita: 0, tarefa: null });
    }
    const larguraMax = Math.max(...E.pags.map(p => p.w));
    E.fit = (corpo.clientWidth - 16) / larguraMax;
    // folha deitada num celular em pé: ajusta pela largura, o usuário amplia com a pinça
    E.obs = new IntersectionObserver(ents => ents.forEach(en => { if (en.isIntersecting) desenhar(E.pags[en.target.dataset.i - 1]); }), { root: corpo, rootMargin: '300px' });
    E.pags.forEach(p => E.obs.observe(p.wrap));
    aplicarZoom(1);
    corpo.addEventListener('scroll', atualizarPe, { passive: true });
    atualizarPe();
  }

  function aplicarZoom(z, ancora) {
    if (!E || !E.pags.length) return;
    const corpo = document.getElementById('visor-corpo');
    const antes = E.zoom;
    z = Math.max(1, Math.min(ZOOM_MAX, z));
    // ponto do conteúdo que deve ficar parado (centro da pinça ou do toque)
    const ax = ancora ? ancora.x : corpo.clientWidth / 2, ay = ancora ? ancora.y : corpo.clientHeight / 2;
    const cx = (corpo.scrollLeft + ax) / antes, cy = (corpo.scrollTop + ay) / antes;
    E.zoom = z;
    const esc_ = E.fit * z;
    E.pags.forEach(p => { p.wrap.style.width = (p.w * esc_) + 'px'; p.wrap.style.height = (p.h * esc_) + 'px'; });
    // folha menor que a tela (prancha deitada no celular em pé): centraliza na altura
    const pagsEl = document.getElementById('visor-pags');
    const alturaTotal = E.pags.reduce((a, p) => a + p.h * esc_, 0) + 8 * (E.pags.length - 1);
    pagsEl.style.paddingTop = Math.max(8, Math.floor((corpo.clientHeight - alturaTotal) / 2)) + 'px';
    corpo.scrollLeft = cx * z - ax; corpo.scrollTop = cy * z - ay;
    E.gera++;
    clearTimeout(E.tRender); E.tRender = setTimeout(() => E && E.pags.forEach(p => { if (visivel(p)) desenhar(p); }), 120);
  }
  function visivel(p) {
    const c = document.getElementById('visor-corpo').getBoundingClientRect(), r = p.wrap.getBoundingClientRect();
    return r.bottom > c.top - 300 && r.top < c.bottom + 300;
  }

  async function desenhar(p) {
    if (!E || !p) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 3);
    let escala = E.fit * E.zoom * dpr;
    const px = p.w * p.h * escala * escala;
    if (px > MAX_PIXELS) escala *= Math.sqrt(MAX_PIXELS / px);
    if (Math.abs(p.escalaFeita - escala) < 0.01) return;
    if (p.tarefa) { try { p.tarefa.cancel(); } catch (_) {} }
    const vp = p.pg.getViewport({ scale: escala });
    const novo = document.createElement('canvas');
    novo.width = Math.floor(vp.width); novo.height = Math.floor(vp.height);
    p.tarefa = p.pg.render({ canvasContext: novo.getContext('2d', { alpha: false }), viewport: vp, background: '#fff' });
    try { await p.tarefa.promise; } catch (_) { return; }          // cancelado por um zoom mais novo
    if (!E || !p.wrap.isConnected) return;
    p.wrap.replaceChild(novo, p.cv); p.cv = novo; p.escalaFeita = escala; p.tarefa = null;
  }

  function atualizarPe() {
    if (!E) return;
    const pe = document.getElementById('visor-pe'); if (!pe) return;
    const corpo = document.getElementById('visor-corpo');
    const meio = corpo.getBoundingClientRect().top + corpo.clientHeight / 2;
    let atual = 1;
    E.pags.forEach((p, i) => { const r = p.wrap.getBoundingClientRect(); if (r.top <= meio) atual = i + 1; });
    pe.textContent = (E.pags.length > 1 ? `Página ${atual} de ${E.pags.length} · ` : '') + Math.round(E.zoom * 100) + '%';
  }

  /* ── gestos ── */
  function ligarGestos() {
    const corpo = document.getElementById('visor-corpo');
    const pags = document.getElementById('visor-pags');
    let pinca = null, ultimoToque = 0, arrasto = null;
    const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
    const local = (x, y) => { const r = corpo.getBoundingClientRect(); return { x: x - r.left, y: y - r.top }; };

    corpo.addEventListener('touchstart', e => {
      if (e.touches.length === 2) {
        const m = local((e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2);
        pinca = { d0: dist(e.touches), z0: E.zoom, m, f: 1 };
        pags.style.transformOrigin = (corpo.scrollLeft + m.x) + 'px ' + (corpo.scrollTop + m.y) + 'px';
      } else if (e.touches.length === 1) {
        const agora = Date.now();
        if (agora - ultimoToque < 300) {                 // duplo toque
          e.preventDefault();
          const a = local(e.touches[0].clientX, e.touches[0].clientY);
          aplicarZoom(E.zoom > 1.2 ? 1 : 3, a); atualizarPe();
          ultimoToque = 0; return;
        }
        ultimoToque = agora;
      }
    }, { passive: false });
    corpo.addEventListener('touchmove', e => {
      if (!pinca || e.touches.length !== 2) return;
      e.preventDefault();
      pinca.f = Math.max(1 / pinca.z0, Math.min(ZOOM_MAX / pinca.z0, dist(e.touches) / pinca.d0));
      pags.style.transform = 'scale(' + pinca.f + ')';
    }, { passive: false });
    const fimPinca = () => {
      if (!pinca) return;
      const p = pinca; pinca = null;
      pags.style.transform = ''; pags.style.transformOrigin = '';
      aplicarZoom(p.z0 * p.f, p.m); atualizarPe();
    };
    corpo.addEventListener('touchend', e => { if (e.touches.length < 2) fimPinca(); });
    corpo.addEventListener('touchcancel', fimPinca);
    // PC: Ctrl+roda amplia; arrastar com o mouse move a folha; duplo clique alterna o zoom
    corpo.addEventListener('wheel', e => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      aplicarZoom(E.zoom * (e.deltaY < 0 ? 1.15 : 1 / 1.15), local(e.clientX, e.clientY)); atualizarPe();
    }, { passive: false });
    corpo.addEventListener('dblclick', e => { aplicarZoom(E.zoom > 1.2 ? 1 : 3, local(e.clientX, e.clientY)); atualizarPe(); });
    corpo.addEventListener('pointerdown', e => { if (e.pointerType === 'mouse' && e.button === 0) { arrasto = { x: e.clientX, y: e.clientY, sl: corpo.scrollLeft, st: corpo.scrollTop }; corpo.classList.add('arrastando'); } });
    window.addEventListener('pointermove', E.mover = e => { if (arrasto) { corpo.scrollLeft = arrasto.sl - (e.clientX - arrasto.x); corpo.scrollTop = arrasto.st - (e.clientY - arrasto.y); } });
    window.addEventListener('pointerup', E.soltar = () => { arrasto = null; corpo.classList.remove('arrastando'); });
    // iPhone: impede o zoom da página inteira enquanto o visor está aberto
    document.addEventListener('gesturestart', E.gesto = e => e.preventDefault());
    window.addEventListener('resize', E.redimensionar = () => {
      if (!E || !E.pags.length) return;
      E.fit = (corpo.clientWidth - 16) / Math.max(...E.pags.map(p => p.w)); aplicarZoom(E.zoom);
    });
  }

  function fechar(semHistorico) {
    if (!E) return;
    const e = E; E = null;
    try { e.obs && e.obs.disconnect(); } catch (_) {}
    e.pags.forEach(p => { try { p.tarefa && p.tarefa.cancel(); } catch (_) {} });
    try { e.pdf && e.pdf.destroy(); } catch (_) {}
    window.removeEventListener('pointermove', e.mover); window.removeEventListener('pointerup', e.soltar);
    window.removeEventListener('resize', e.redimensionar); document.removeEventListener('gesturestart', e.gesto);
    e.el.remove(); document.body.classList.remove('com-visor');
    if (!semHistorico && e.historico && history.state && history.state.vpVisor) history.back();
  }

  // botões do visor
  document.addEventListener('click', ev => {
    if (!E) return;
    const z = ev.target.closest('[data-vzoom]');
    if (z) { ev.stopPropagation(); const v = z.dataset.vzoom; aplicarZoom(v === 'fit' ? 1 : v === '+' ? E.zoom * 1.5 : E.zoom / 1.5); atualizarPe(); return; }
    if (ev.target.closest('[data-vfechar]')) { ev.stopPropagation(); fechar(); }
  }, true);
  // voltar do celular/navegador fecha o visor
  window.addEventListener('popstate', () => { if (E) fechar(true); });
  document.addEventListener('keydown', ev => { if (E && ev.key === 'Escape') fechar(); });

  return { abrir, fechar, aberto: () => !!E, tamanhoCache, limparCache };
})();
