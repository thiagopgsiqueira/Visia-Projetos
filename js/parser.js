/* parser.js — classifica os PDFs da pasta só pelo nome do arquivo e das pastas.
   Funciona no navegador (window.VP_PARSER) e no Node (module.exports) para os testes. */
(function (raiz) {
  'use strict';

  // ordem na tela do módulo: o que mais se usa primeiro (Arquitetônico 3D, Hidrossanitário, Elétrico)
  const TIPOS = {
    ARQ:        { nome: 'Arquitetônico (3D)',  ordem: 1 },
    HID:        { nome: 'Hidrossanitário',     ordem: 2 },
    ELE:        { nome: 'Elétrico',            ordem: 3 },
    ESQ:        { nome: 'Esquadrias (caderno)', ordem: 3.5 },
    PAINEL_CAD: { nome: 'Painel CAD (parede)', ordem: 4 },
    PAINEL_V:   { nome: 'Painel V',            ordem: 5 },
    PISO_INF:   { nome: 'Piso inferior',       ordem: 6 },
    PISO_SUP:   { nome: 'Piso superior',       ordem: 7 },
    PISO_TAB:   { nome: 'Piso · tabela',       ordem: 8 },
    TETO_GRC:   { nome: 'Teto GRC',            ordem: 9 },
    TETO_PLACA: { nome: 'Teto placa cimentícia', ordem: 10 },
    TETO_EST:   { nome: 'Teto estrutura',      ordem: 11 },
    TETO_TELHA: { nome: 'Teto telha',          ordem: 12 },
    TETO_TAB:   { nome: 'Teto · tabela',       ordem: 13 },
    CAB:        { nome: 'Cabeamento',          ordem: 14 },
    CADERNO:    { nome: 'Caderno',             ordem: 15 },
    OUTRO:      { nome: 'Outro',               ordem: 16 }
  };

  // pastas que nunca entram no app
  function pastaIgnorada(seg) {
    const s = semAcento(seg).toUpperCase().trim();
    return s.startsWith('_') || s === 'CLAUDE OUTPUTS' || s.startsWith('#OBSOLETO');
  }

  function semAcento(t) {
    return String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '');
  }
  // forma de comparação: maiúsculas, sem acento, sem espaço em volta do hífen
  function norm(t) {
    return semAcento(t).toUpperCase().replace(/\s*-\s*/g, '-').replace(/\s+/g, ' ').trim();
  }

  // módulo: MI-1-05, "MI -1-23", lista "MI-1-05-06-07-08" (expande)
  const RX_MOD = /(?<![A-Z])(MI|CL|CI|GC)\s*-\s*(\d)\s*-\s*(\d{2})((?:-\d{2}(?![\d]))*)/g;
  function modulosEm(texto) {
    const s = semAcento(texto).toUpperCase();
    const out = [];
    let m;
    RX_MOD.lastIndex = 0;
    while ((m = RX_MOD.exec(s))) {
      const [, p, pav, n, extra] = m;
      out.push(p + '-' + pav + '-' + n);
      (extra || '').split('-').filter(Boolean).forEach(e => out.push(p + '-' + pav + '-' + e));
    }
    return out;
  }
  function ehModulo(t) { return /^(MI|CL|CI|GC)-\d-\d{2}$/.test(norm(t)); }
  function normModulo(t) {
    const m = modulosEm(t);
    return m.length ? m[0] : null;
  }

  // painel: E-A01-MI04, EA-B03-CI01 (vira E-B03-CI01), IA-B26-CI01 (vira I-B26-CI01)
  const RX_PAINEL = /(?<![A-Z0-9])([EI])A?-([A-Z]\d{2})-(MI|CL|CI|GC)(\d{2})(?!\d)/g;
  function paineisEm(texto) {
    const s = semAcento(texto).toUpperCase().replace(/\s+/g, '');
    const out = new Set();
    let m;
    RX_PAINEL.lastIndex = 0;
    while ((m = RX_PAINEL.exec(s))) out.add(m[1] + '-' + m[2] + '-' + m[3] + m[4]);
    return [...out];
  }
  function normPainel(t) { const p = paineisEm(t); return p.length ? p[0] : null; }

  // revisão: _R03.pdf → 3 (padrão Autodoc); _03.pdf → 3 (fora do padrão); sem → -1
  function revisaoDe(nome) {
    let m = nome.match(/[_\s-]R(\d{1,2})\.pdf$/i);
    if (m) return { rev: +m[1], txt: 'R' + m[1].padStart(2, '0'), padrao: true };
    m = nome.match(/_(\d{2})\.pdf$/i);
    if (m) return { rev: +m[1], txt: 'R' + m[1], padrao: false };
    return { rev: -1, txt: '—', padrao: false };
  }

  // código para agrupar revisões: pasta + nome sem nº de ordem, sem revisão, sem extensão
  function codigoDe(pasta, nome) {
    let b = nome.replace(/\.pdf$/i, '')
      .replace(/[_\s-]R\d{1,2}$/i, '')
      .replace(/_\d{2}$/, '')
      .replace(/^\d{1,3}(?:-\d{1,3})?\s*[-_]\s*/, '');
    return norm(pasta) + '|' + norm(b).replace(/[_ ]+/g, ' ');
  }

  function tipoDe(segs, nome) {
    const s = segs.map(x => norm(x));
    const d = (s[0] || '').slice(0, 3);
    const tem = t => s.some(x => x.includes(t));
    if (/^BOOK DE ESQUADRIA/.test(s[0] || '')) return 'ESQ';         // caderno de esquadrias (pasta extra do config)
    if (d === 'ARQ') return 'ARQ';
    if (d === 'ELE') return 'ELE';
    if (d === 'HID') return 'HID';
    if (d === 'CAB') return 'CAB';
    if (d === 'CAD') return 'CADERNO';
    if (d === 'EST') {
      const sub = s.slice(1);                         // pastas abaixo de "EST - ESTRUTURAL"
      const temSub = t => sub.some(x => x.includes(t));
      const n = norm(nome).replace(/[_.]/g, ' ');
      const palavra = t => new RegExp('(^|[^A-Z])' + t + '([^A-Z]|$)').test(n);
      if (/TABELA/.test(n.replace(/\s/g, ''))) return temSub('TETOS') ? 'TETO_TAB' : 'PISO_TAB';
      if (temSub('PAREDE CAD')) return 'PAINEL_CAD';
      if (temSub('PAINEL V')) return 'PAINEL_V';
      if (temSub('PISOS')) {
        if (temSub('INFERIOR')) return 'PISO_INF';
        if (temSub('SUPERIOR')) return 'PISO_SUP';
        if (palavra('INF')) return 'PISO_INF';
        if (palavra('SUP')) return 'PISO_SUP';
        return 'PISO_TAB';
      }
      if (temSub('TETOS')) {
        if (temSub('GRC')) return 'TETO_GRC';
        if (temSub('PLACA')) return 'TETO_PLACA';
        if (temSub('ESTRUTURA')) return 'TETO_EST';
        if (temSub('TELHA')) return 'TETO_TELHA';
        // sem subpasta: decide pelo nome (… GRC_R00, … TE_R00, … EST_R00)
        if (palavra('GRC') || /TETOGRC/.test(n.replace(/\s/g, ''))) return 'TETO_GRC';
        if (palavra('TELHA') || /TETOTELHA/.test(n.replace(/\s/g, ''))) return 'TETO_TELHA';
        if (palavra('TE')) return 'TETO_PLACA';
        if (palavra('EST') || /TETOEST/.test(n.replace(/\s/g, ''))) return 'TETO_EST';
        return 'TETO_TAB';
      }
    }
    return 'OUTRO';
  }

  function raioDe(segs) {
    for (const x of segs) {
      const m = semAcento(x).toUpperCase().match(/^RAIO\s*(\d{1,2})\s*-\s*(.+)$/);
      if (m) return { raio: m[1].padStart(2, '0'), raioNome: x.replace(/^RAIO\s*\d{1,2}\s*-\s*/i, '').trim() };
    }
    return { raio: '', raioNome: '' };
  }

  /* item: { id, name, path ("EST - ESTRUTURAL/PAREDE CAD/..."), webUrl, size, lastModified }
     path é o caminho da PASTA do arquivo, relativo à pasta raiz do projeto. */
  function classificar(item) {
    const nome = item.name;
    if (!/\.pdf$/i.test(nome)) return null;
    const segs = String(item.path || '').split('/').filter(Boolean);
    if (segs.some(pastaIgnorada)) return null;
    const { raio, raioNome } = raioDe(segs);
    const modPastas = [];
    const gruposPasta = [];
    segs.forEach(seg => {
      const ms = modulosEm(seg);
      modPastas.push(...ms);
      if (ms.length > 1) gruposPasta.push([...new Set(ms)]);
    });
    const modArq = modulosEm(nome);
    const modulos = [...new Set([...modPastas, ...modArq])].sort();
    const r = revisaoDe(nome);
    return {
      id: item.id,
      nome,
      pasta: segs.join('/'),
      tipo: tipoDe(segs, nome),
      raio, raioNome,
      modulos,
      gruposPasta,                                   // ex.: [["MI-1-02","MI-1-34"]]
      pastaDiverge: modPastas.length > 0 && modArq.length > 0 && !modArq.some(m => modPastas.includes(m)),
      paineis: paineisEm(nome),
      rev: r.rev, revTxt: r.txt, revPadrao: r.padrao,
      codigo: codigoDe(segs.join('/'), nome),
      webUrl: item.webUrl || '',
      pastaUrl: item.pastaUrl || '',
      tamanho: item.size || 0,
      data: item.lastModified || '',
      ultima: true
    };
  }

  // marca a última revisão de cada código
  function marcarUltimas(docs) {
    const grupos = new Map();
    docs.forEach(d => { if (!grupos.has(d.codigo)) grupos.set(d.codigo, []); grupos.get(d.codigo).push(d); });
    grupos.forEach(g => {
      if (g.length < 2) return;
      const max = Math.max(...g.map(d => d.rev));
      const temPadrao = g.some(d => d.rev === max && d.revPadrao);
      g.forEach(d => {
        d.ultima = d.rev === max && (d.revPadrao || !temPadrao);
        d.substituidoPor = d.ultima ? null : (g.find(x => x.rev === max && (x.revPadrao || !temPadrao)) || {}).id || null;
      });
    });
    return docs;
  }

  function montarCatalogo(itens) {
    const docs = marcarUltimas(itens.map(classificar).filter(Boolean));
    const modulos = new Map();
    const raios = new Map();
    const geral = [];
    const prefixoRaio = {};
    const garanteMod = c => {
      if (!modulos.has(c)) modulos.set(c, { codigo: c, prefixo: c.slice(0, 2), pav: c.split('-')[1], docs: [], irmaos: new Set(), raio: '', raioNome: '' });
      return modulos.get(c);
    };
    docs.forEach(d => {
      if (d.raio) {
        if (!raios.has(d.raio)) raios.set(d.raio, { raio: d.raio, nome: d.raioNome, docs: [], modulos: new Set() });
      }
      if (d.modulos.length) {
        d.modulos.forEach(c => {
          const m = garanteMod(c);
          m.docs.push(d.id);
          if (d.raio) { m.raio = m.raio || d.raio; m.raioNome = m.raioNome || d.raioNome; prefixoRaio[c.slice(0, 2)] = d.raio; }
        });
        d.gruposPasta.forEach(gr => gr.forEach(a => gr.forEach(b => { if (a !== b) garanteMod(a).irmaos.add(b); })));
      } else if (d.raio) {
        raios.get(d.raio).docs.push(d.id);
      } else {
        geral.push(d.id);
      }
    });
    modulos.forEach(m => {
      if (!m.raio && prefixoRaio[m.prefixo]) m.raio = prefixoRaio[m.prefixo];
      if (m.raio && raios.has(m.raio)) { raios.get(m.raio).modulos.add(m.codigo); m.raioNome = m.raioNome || raios.get(m.raio).nome; }
    });
    const porId = new Map(docs.map(d => [d.id, d]));
    return { docs, porId, modulos, raios, geral, prefixoRaio };
  }

  /* ---- peças do cadastro ---- */
  // base do ID da peça sem o sufixo do produto (ex.: EST-PISO-P-CI-2-08-P1 → EST-PISO-P)
  function basePeca(idPeca, idProduto) {
    let id = norm(idPeca);
    if (idProduto) {
      const suf = '-' + norm(idProduto).replace(/\s+/g, '');
      if (id.endsWith(suf)) return id.slice(0, -suf.length);
    }
    const m = id.match(/^(.*?)-(MI|CL|CI|GC)-\d-\d{2}(?:-P\d+)?$/);
    return m ? m[1] : id;
  }

  // tipo de prancha esperado para cada código padrão do cadastro (ajustável no config)
  const PECA_TIPO_PADRAO = {
    'EST-PISO': ['PISO_INF'],
    'PISO-CAD': ['PISO_SUP'],
    'EST-TETO': ['TETO_EST'],
    'TETO-GRC': ['TETO_GRC'],
    'TETO-PLACA': ['TETO_PLACA']
  };

  // pranchas ligadas a uma peça dentro do módulo
  function pranchasDaPeca(cat, idPeca, idProduto, modulo, mapaTipos) {
    const base = basePeca(idPeca, idProduto);
    const painel = normPainel(base);
    const docsMod = modulo && cat.modulos.has(modulo) ? cat.modulos.get(modulo).docs.map(i => cat.porId.get(i)) : [];
    if (painel) {
      const alvo = cat.docs.filter(d => d.paineis.includes(painel));
      return { como: 'painel', chave: painel, docs: alvo };
    }
    const mapa = Object.assign({}, PECA_TIPO_PADRAO, mapaTipos || {});
    const chave = Object.keys(mapa).find(k => base.startsWith(k));
    if (chave) return { como: 'tipo', chave, docs: docsMod.filter(d => mapa[chave].includes(d.tipo)) };
    return { como: 'nenhum', chave: base, docs: [] };
  }

  const API = { TIPOS, semAcento, norm, modulosEm, ehModulo, normModulo, paineisEm, normPainel,
    revisaoDe, codigoDe, tipoDe, raioDe, classificar, marcarUltimas, montarCatalogo,
    basePeca, pranchasDaPeca, PECA_TIPO_PADRAO, pastaIgnorada };
  if (typeof module !== 'undefined' && module.exports) module.exports = API;
  else raiz.VP_PARSER = API;
})(typeof window !== 'undefined' ? window : globalThis);
