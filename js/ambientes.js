/* ambientes.js — nome dos ambientes de cada módulo (parlatório, controle, copa...).
   Vem do índice _SINCRONIZACAO/ambientes.json, gerado FORA do app a partir da planta de acabamentos do
   arquitetônico (tools/ambientes.js). Aqui só: validar o índice, montar o texto do módulo e casar a busca.
   O nome é o que está escrito na planta (ex.: "APART. ÍNTIMO" = encontro íntimo), por isso a busca é por palavra. */
const VP_AMB = (() => {
  const VERSAO = 1;
  const CIRC = 'CIRCULAÇÃO';

  // índice → Map código do módulo → [[NOME, quantidade], ...]
  function ler(json) {
    if (!json || json.versao !== VERSAO || !json.modulos || typeof json.modulos !== 'object') throw new Error('índice de ambientes em formato desconhecido');
    const m = new Map();
    Object.keys(json.modulos).forEach(cod => {
      const l = (json.modulos[cod] && json.modulos[cod].amb) || [];
      const ok = (Array.isArray(l) ? l : []).filter(a => Array.isArray(a) && typeof a[0] === 'string' && a[0].trim())
        .map(a => [a[0].trim(), Math.max(1, parseInt(a[1], 10) || 1)]);
      if (ok.length) m.set(String(cod).toUpperCase(), ok);
    });
    return m;
  }

  // "APART. ÍNTIMO PcD" → "Apart. íntimo PcD"
  const bonito = n => String(n || '').toLowerCase().replace(/^./, c => c.toUpperCase()).replace(/\bpcd\b/g, 'PcD');
  const comQtd = a => bonito(a[0]) + (a[1] > 1 ? ' ×' + a[1] : '');
  // cartão: sem "Circulação" quando o módulo tem outro ambiente
  function curto(l) {
    if (!l || !l.length) return '';
    const sem = l.filter(a => a[0] !== CIRC);
    return (sem.length ? sem : l).map(comQtd).join(' · ');
  }
  // cabeçalho do módulo: todos, com "Circulação" no fim
  function completo(l) {
    if (!l || !l.length) return '';
    return [...l.filter(a => a[0] !== CIRC), ...l.filter(a => a[0] === CIRC)].map(comQtd).join(' · ');
  }

  const semAcento = t => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
  const palavras = t => semAcento(t).split(/[^a-z0-9]+/).filter(Boolean);
  // distância de edição até 1 (uma letra trocada, a mais ou a menos)
  function dist1(a, b) {
    if (a === b) return true;
    if (Math.abs(a.length - b.length) > 1) return false;
    let i = 0, j = 0, d = 0;
    while (i < a.length && j < b.length) {
      if (a[i] === b[j]) { i++; j++; continue; }
      if (++d > 1) return false;
      if (a.length > b.length) i++; else if (b.length > a.length) j++; else { i++; j++; }
    }
    return d + (a.length - i) + (b.length - j) <= 1;
  }
  // quantas palavras da busca (3+ letras) casam com o começo de uma palavra do nome; 5+ letras aceitam 1 letra errada
  function casa(q, nome) {
    const ps = palavras(nome);
    return palavras(q).filter(t => t.length >= 3).filter(t =>
      ps.some(p => p.startsWith(t) || (t.length >= 5 && p.length >= t.length - 1 && dist1(t, p.slice(0, t.length))))).length;
  }
  // busca no índice: só os nomes com a melhor nota; módulos na ordem do código
  function buscar(mapa, q) {
    const nota = new Map();
    if (mapa) mapa.forEach(l => l.forEach(a => { if (!nota.has(a[0])) nota.set(a[0], casa(q, a[0])); }));
    const melhor = Math.max(0, ...nota.values());
    if (!melhor) return { melhor: 0, nomes: [], mods: [] };
    const nomes = [...nota].filter(([, n]) => n === melhor).map(([k]) => k);
    const mods = [...mapa.keys()].filter(c => mapa.get(c).some(a => nomes.includes(a[0])))
      .sort((a, b) => a.localeCompare(b, 'pt-BR', { numeric: true }));
    nomes.sort((a, b) => mods.filter(c => mapa.get(c).some(x => x[0] === b)).length - mods.filter(c => mapa.get(c).some(x => x[0] === a)).length || a.localeCompare(b, 'pt-BR'));
    return { melhor, nomes, mods };
  }
  // módulo entra no filtro "~termo" se algum ambiente casa tão bem quanto o melhor do índice
  function filtroTermo(mapa, termo) {
    const r = buscar(mapa, termo);
    return new Set(r.mods);
  }
  // nomes distintos do índice com quantos módulos têm cada um
  function nomes(mapa) {
    const cont = new Map();
    if (mapa) mapa.forEach(l => new Set(l.map(a => a[0])).forEach(n => cont.set(n, (cont.get(n) || 0) + 1)));
    return [...cont].sort((a, b) => a[0].localeCompare(b[0], 'pt-BR'));
  }

  return { VERSAO, ler, bonito, comQtd, curto, completo, casa, buscar, filtroTermo, nomes, _dist1: dist1 };
})();
if (typeof module !== 'undefined') module.exports = VP_AMB;
