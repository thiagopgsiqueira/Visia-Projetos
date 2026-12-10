/* esquadrias.js — lê o caderno de esquadrias (PDF) e monta, por módulo, a lista de esquadrias:
   código, quantidade, vão (largura × altura), se é instalada na FÁBRICA ou na OBRA, e a página do detalhamento.
   Tudo é calculado no aparelho a partir do PDF do OneDrive; nada disso vai para o repositório.

   Formatos conhecidos (projeto 260):
   - "2.3/2.4 Tabela de Portas/Janelas de Aço por Módulo": duas colunas (janelas | portas), cada uma com
     o código do módulo em cima e as linhas embaixo.
   - "Tabela de Esquadria por módulo" (Raio 01): quatro colunas da mesma tabela, que continua de uma coluna
     para a outra.
   Linhas antes do primeiro código de módulo de um raio ficam em "geral do raio".
   Conferência: a soma por módulo (mais o geral) precisa bater com a "2.1/2.2 Tabela de Portas/Janelas de Aço"
   de cada raio; o que não bater vai para `conferencia`. */
const VP_ESQ = (() => {
  const VERSAO = 3;                 // muda quando a leitura muda: os cadernos são lidos de novo no aparelho
  const RE_MOD = /^[A-Z]{2}-\d-\d{2}$/;
  const RE_COD = /^[A-Z]{1,4}\d{2,3}[A-Z]?(?:-(?:[de]\d?|T\d))?$/;   // ex.: PF110-d, JF201, PF120-e1, PF130-T2
  const RE_EXEC = /^(F[ÁA]BRICA|OBRA)$/i;
  const RE_INT = /^\d+$/;
  const RE_NUM = /^\d+(?:[.,]\d+)?$/;
  const numero = s => parseFloat(String(s).replace(',', '.'));
  const semAcento = s => String(s).normalize('NFD').replace(/[̀-ͯ]/g, '');

  // linhas de uma página, em coordenadas da tela (a página pode estar girada)
  async function linhasDaPagina(pg) {
    const vp = pg.getViewport({ scale: 1 });
    const tc = await pg.getTextContent();
    const itens = [];
    for (const t of tc.items) {
      const s = (t.str || '').trim(); if (!s) continue;
      const [x, y] = vp.convertToViewportPoint(t.transform[4], t.transform[5]);
      itens.push({ s, x, y, f: Math.hypot(t.transform[0], t.transform[1]) || Math.hypot(t.transform[2], t.transform[3]) });
    }
    itens.sort((a, b) => a.y - b.y || a.x - b.x);
    const linhas = [];
    for (const i of itens) {
      const l = linhas.length && Math.abs(linhas[linhas.length - 1].y - i.y) < 3 ? linhas[linhas.length - 1] : null;
      if (l) l.itens.push(i); else linhas.push({ y: i.y, itens: [i] });
    }
    linhas.forEach(l => l.itens.sort((a, b) => a.x - b.x));
    return { linhas, itens, texto: itens.map(i => i.s).join(' ') };
  }

  // separa as colunas pelos pontos de início dos códigos (módulo ou esquadria)
  function colunas(itens) {
    const xs = itens.filter(i => RE_MOD.test(i.s) || RE_COD.test(i.s)).map(i => i.x).sort((a, b) => a - b);
    const inicios = [];
    xs.forEach(x => { if (!inicios.length || x - inicios[inicios.length - 1] > 60) inicios.push(x); });
    return inicios;
  }
  const colDe = (x, inicios) => { let c = -1; inicios.forEach((ini, i) => { if (x >= ini - 15) c = i; }); return c; };

  // linha de esquadria: código, quantidade, (largura, altura), execução
  function lerLinha(tokens, comMedidas) {
    const cod = tokens[0];
    const resto = tokens.slice(1);
    const iq = resto.findIndex(t => RE_INT.test(t));
    if (iq < 0) return null;
    const qtd = parseInt(resto[iq], 10);
    const exec = (resto.find(t => RE_EXEC.test(t)) || '').toUpperCase().replace('FABRICA', 'FÁBRICA');
    let larg = null, alt = null;
    if (comMedidas) {
      const nums = resto.slice(iq + 1).filter(t => RE_NUM.test(t));
      if (nums.length >= 2) { larg = numero(nums[0]); alt = numero(nums[1]); }
    }
    return { cod, qtd, exec, larg, alt };
  }

  async function ler(pdf, progresso) {
    const porModulo = {}, geral = {}, detalhe = {}, totais = {}, somas = {}, raios = {};
    let raioAtual = null, carry = {}, ultimoTipoCol = [], bloco = null;
    const base = c => String(c).replace(/-(?:[de]\d?|T\d)$/, '');
    const n = pdf.numPages;
    for (let p = 1; p <= n; p++) {
      if (progresso) progresso(p, n);
      const pg = await pdf.getPage(p);
      const { linhas, itens, texto } = await linhasDaPagina(pg);
      const t = semAcento(texto);
      const mr = t.match(/RAIO\s+(\d{2})\b/);
      const porMod = /por\s+modulo/i.test(t);
      const total = !porMod && /Tabela de (Portas|Janelas) de Aco/i.test(t);
      if (porMod || total) {
        // página de tabela sem "RAIO nn" (ex.: implantação) não é de módulo: fica fora
        const r = mr ? mr[1] : null;
        if (r !== raioAtual) { raioAtual = r; carry = {}; ultimoTipoCol = []; }
        if (r && !raios[r]) {
          const lr = linhas.find(l => /^RAIO\s+\d{2}/i.test(semAcento(l.itens.map(i => i.s).join(' '))));
          // "RAIO 02, 03, 04 E 05 - ALAS CARCERÁRIAS" → raios ['02','03','04','05'], nome "ALAS CARCERÁRIAS"
          const txt = lr ? lr.itens.map(i => i.s).join(' ').replace(/\s+/g, ' ').trim() : '';
          const m = txt.match(/^RAIO\s+([\d,\sE]+?)\s*-\s*(.*)$/i);
          const lista = m ? (m[1].match(/\d{2}/g) || [r]) : [r];
          raios[r] = { nome: m ? m[2].trim() : '', raios: lista };
        }
      }
      if (porMod || total) bloco = null;                   // tabela encerra o bloco de detalhe
      if (porMod && raioAtual) {
        const inicios = colunas(itens);
        const titulos = itens.filter(i => /Tabela/i.test(i.s)).map(i => ({ y: i.y, c: Math.max(0, colDe(i.x, inicios)), tipo: /Janela/i.test(i.s) ? 'J' : /Porta/i.test(i.s) ? 'P' : 'E' }));
        for (let c = 0; c < inicios.length; c++) {
          const tits = titulos.filter(x => x.c === c).sort((a, b) => a.y - b.y);
          for (const l of linhas) {
            const nessa = l.itens.filter(i => colDe(i.x, inicios) === c);
            if (!nessa.length) continue;
            // tipo da linha: o título mais próximo acima, na mesma coluna (tabelas lado a lado ou empilhadas)
            const tt = tits.filter(x => x.y < l.y).pop();
            const tipo = tt ? tt.tipo : (ultimoTipoCol[c] || 'E');
            ultimoTipoCol[c] = tipo;
            const prim = nessa[0].s;
            if (RE_MOD.test(prim)) { carry[tipo] = prim; continue; }
            if (!RE_COD.test(prim)) continue;
            const r = lerLinha(nessa.map(i => i.s), tipo !== 'E');
            if (!r) continue;
            Object.assign(r, { tipo, raio: raioAtual, pagTabela: p });
            const mod = carry[tipo];
            if (mod) (porModulo[mod] = porModulo[mod] || []).push(r);
            else (geral[raioAtual] = geral[raioAtual] || []).push(r);
            const k = raioAtual + '|' + r.cod; somas[k] = (somas[k] || 0) + r.qtd;
          }
        }
      } else if (total && raioAtual) {
        // totais do raio: seção FÁBRICA/OBRA, tipo pelo título acima (2.1 portas, 2.2 janelas)
        const tits = itens.filter(i => /Tabela/i.test(i.s)).map(i => ({ y: i.y, tipo: /Janela/i.test(i.s) ? 'J' : 'P' })).sort((a, b) => a.y - b.y);
        let secao = '';
        for (const l of linhas) {
          const prim = l.itens[0].s;
          if (RE_EXEC.test(prim) && l.itens.length === 1) { secao = prim.toUpperCase().replace('FABRICA', 'FÁBRICA'); continue; }
          if (!RE_COD.test(prim)) continue;
          const r = lerLinha(l.itens.map(i => i.s), true);
          if (!r) continue;
          const tt = tits.filter(x => x.y < l.y).pop();
          const k = raioAtual + '|' + r.cod;
          const ant = totais[k];
          totais[k] = { raio: raioAtual, cod: r.cod, qtd: (ant ? ant.qtd : 0) + r.qtd, larg: r.larg, alt: r.alt, exec: secao || r.exec, tipo: tt ? tt.tipo : '' };
        }
      } else if (/DETALHAMENTO|DESCRICAO/i.test(t)) {
        // página de detalhe. Cada esquadria é um bloco seguido de páginas: a 1ª traz o código grande no carimbo;
        // as seguintes repetem o código pequeno (ou o mesmo código com sufixo) ou nem trazem código.
        const cods = itens.filter(i => RE_COD.test(i.s)).sort((a, b) => b.f - a.f);
        const top = cods[0];
        const novo = top && ((top.f >= 9 && (!bloco || top.s !== bloco)) || (top.f < 9 && bloco && base(top.s) !== base(bloco)));
        if (!novo) {
          if (bloco && detalhe[bloco]) detalhe[bloco].ate = p;
          continue;
        }
        const cod = top.s;
        bloco = cod;
        if (detalhe[cod]) { detalhe[cod].ate = p; continue; }
        {
          const ld = linhas.find(l => l.itens.some(i => /DESCRI[CÇ][AÃ]O\s*:/i.test(i.s)));
          let desc = '';
          if (ld) {
            // só o que vem depois de "DESCRIÇÃO:" na mesma linha, sem o código grande do carimbo
            const di = ld.itens.find(i => /DESCRI[CÇ][AÃ]O\s*:/i.test(i.s));
            const txt = ld.itens.filter(i => i.x >= di.x && i.f <= di.f * 1.3).map(i => i.s).join(' ');
            const m = txt.match(/DESCRI[CÇ][AÃ]O\s*:\s*(.+)$/i); desc = m ? m[1].trim() : '';
          }
          detalhe[cod] = { pag: p, ate: p, desc };
        }
      }
    }
    // medidas e tipo de cada código (pelos totais), para completar o formato sem medidas
    const medidas = {};
    Object.values(totais).forEach(x => { if (!medidas[x.cod]) medidas[x.cod] = { larg: x.larg, alt: x.alt, tipo: x.tipo }; });
    const completar = r => {
      const m = medidas[r.cod];
      if (m) { if (r.larg == null) { r.larg = m.larg; r.alt = m.alt; } if (m.tipo) r.tipo = m.tipo; }
      if (!r.tipo || r.tipo === 'E') r.tipo = /^P/.test(r.cod) ? 'P' : /^(J|TE|GF|GLF|VPF|VLA|VBF|GPF)/.test(r.cod) ? 'J' : 'E';
      return r;
    };
    Object.values(porModulo).forEach(l => l.forEach(completar));
    Object.values(geral).forEach(l => l.forEach(completar));
    // o que está nos totais do raio e não foi para nenhum módulo vira "do raio, sem módulo no caderno"
    const semModulo = {}, conferencia = [];
    Object.values(totais).forEach(x => {
      const k = x.raio + '|' + x.cod, s = somas[k] || 0;
      if (s < x.qtd) {
        (semModulo[x.raio] = semModulo[x.raio] || []).push(completar({ cod: x.cod, qtd: x.qtd - s, exec: x.exec, larg: x.larg, alt: x.alt, tipo: x.tipo, raio: x.raio }));
        conferencia.push({ raio: x.raio, cod: x.cod, tabela: x.qtd, porModulo: s });
      } else if (s > x.qtd) conferencia.push({ raio: x.raio, cod: x.cod, tabela: x.qtd, porModulo: s, sobra: true });
    });
    return { versao: VERSAO, paginas: n, raios, porModulo, geral, semModulo, detalhe, conferencia };
  }

  // detalhe de um código: tenta o código exato, depois sem o lado (-d/-e)
  function detalheDe(ind, cod) {
    if (!ind || !ind.detalhe) return null;
    const b = c => String(c).replace(/-(?:[de]\d?|T\d)$/, '');
    return ind.detalhe[cod] || ind.detalhe[b(cod)] || ind.detalhe[Object.keys(ind.detalhe).find(k => b(k) === b(cod)) || ''] || null;
  }

  // descrição do carimbo em forma de frase: "PORTA METÁLICA DE ABRIR (DIREITA)" → "Porta metálica de abrir (direita)"
  function frase(t) {
    t = String(t || '').replace(/[\s\-–]+$/, '').trim();
    if (!t) return '';
    t = t.toLowerCase().replace(/\b([a-z]{1,4}\d{2,3}[a-z]?)(-[de])?\b/g, (m, a, b) => a.toUpperCase() + (b || ''));   // códigos voltam em maiúscula
    return t.charAt(0).toUpperCase() + t.slice(1);
  }
  const TIPO_NOME = { P: 'Porta', J: 'Janela / grade', E: 'Esquadria' };

  /* junta os índices dos cadernos atuais num só, para a tela:
     lista = [{ doc: { id }, ind: resultado de ler() }]
     → porModulo: Map(módulo → linhas), porRaio: Map(raio → linhas sem módulo), codigos: Map(código → resumo),
       cadDoRaio: Map(raio → [id do caderno]), raiosDoCad: Map(id → [raios]) */
  function juntar(lista) {
    const porModulo = new Map(), porRaio = new Map(), codigos = new Map(), cadDoRaio = new Map(), raiosDoCad = new Map();
    const somar = (mapa, chave, r, cad, ind) => {
      if (!mapa.has(chave)) mapa.set(chave, []);
      const l = mapa.get(chave);
      const ja = l.find(x => x.cod === r.cod && x.exec === r.exec && x.cad === cad);
      if (ja) { ja.qtd += r.qtd; return; }
      const det = detalheDe(ind, r.cod);
      l.push({ cod: r.cod, qtd: r.qtd, exec: r.exec || '', tipo: r.tipo || 'E', larg: r.larg, alt: r.alt,
        desc: frase(det && det.desc) || TIPO_NOME[r.tipo] || 'Esquadria', pag: det ? det.pag : 0, ate: det ? (det.ate || det.pag) : 0, cad });
    };
    const resumo = (r, cad, ind) => {
      if (!codigos.has(r.cod)) {
        const det = detalheDe(ind, r.cod);
        codigos.set(r.cod, { cod: r.cod, tipo: r.tipo || 'E', larg: r.larg, alt: r.alt, desc: frase(det && det.desc) || TIPO_NOME[r.tipo] || 'Esquadria',
          pag: det ? det.pag : 0, ate: det ? (det.ate || det.pag) : 0, cad, mods: new Map(), un: 0 });
      }
      return codigos.get(r.cod);
    };
    lista.forEach(({ doc, ind }) => {
      if (!ind || !ind.porModulo) return;
      const cad = doc.id, raios = new Set();
      Object.entries(ind.porModulo).forEach(([mod, linhas]) => linhas.forEach(r => {
        somar(porModulo, mod, r, cad, ind);
        const c = resumo(r, cad, ind); c.mods.set(mod, (c.mods.get(mod) || 0) + r.qtd); c.un += r.qtd;
      }));
      Object.entries(ind.raios || {}).forEach(([r, info]) => {
        const alvo = (info && info.raios && info.raios.length) ? info.raios : [r];
        const semMod = [...((ind.geral || {})[r] || []), ...((ind.semModulo || {})[r] || [])];
        alvo.forEach(x => {
          raios.add(x);
          if (!cadDoRaio.has(x)) cadDoRaio.set(x, []);
          if (!cadDoRaio.get(x).includes(cad)) cadDoRaio.get(x).push(cad);
          semMod.forEach(l => somar(porRaio, x, l, cad, ind));
        });
        semMod.forEach(l => { const c = resumo(l, cad, ind); c.un += l.qtd; });
      });
      raiosDoCad.set(cad, [...raios].sort());
    });
    const ordem = (a, b) => (a.exec === b.exec ? 0 : a.exec === 'FÁBRICA' ? -1 : 1) || (a.tipo === b.tipo ? 0 : a.tipo === 'P' ? 1 : -1) || a.cod.localeCompare(b.cod, 'pt-BR', { numeric: true });
    porModulo.forEach(l => l.sort(ordem)); porRaio.forEach(l => l.sort(ordem));
    return { porModulo, porRaio, codigos, cadDoRaio, raiosDoCad };
  }

  return { VERSAO, ler, detalheDe, juntar, frase, TIPO_NOME, _interno: { linhasDaPagina, colunas, lerLinha } };
})();
if (typeof module !== 'undefined') module.exports = VP_ESQ;
