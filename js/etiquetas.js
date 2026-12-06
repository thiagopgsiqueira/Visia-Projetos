/* etiquetas.js — etiqueta 100 × 50 mm (Tally Dascom DL-200, 203 dpi = 8 pontos/mm).
   Peça: mesmo layout e mesmo código do app de produção (Code 39 do serial/OP).
   Módulo: Code 39 do código do módulo + QR com o link da página do módulo. */
const VP_ETQ = (() => {
  // Code 39 padrão: 9 elementos (barra, espaço, …), w = largo, n = estreito
  const C39 = {
    '0':'nnnwwnwnn','1':'wnnwnnnnw','2':'nnwwnnnnw','3':'wnwwnnnnn','4':'nnnwwnnnw','5':'wnnwwnnnn','6':'nnwwwnnnn','7':'nnnwnnwnw','8':'wnnwnnwnn','9':'nnwwnnwnn',
    'A':'wnnnnwnnw','B':'nnwnnwnnw','C':'wnwnnwnnn','D':'nnnnwwnnw','E':'wnnnwwnnn','F':'nnwnwwnnn','G':'nnnnnwwnw','H':'wnnnnwwnn','I':'nnwnnwwnn','J':'nnnnwwwnn',
    'K':'wnnnnnnww','L':'nnwnnnnww','M':'wnwnnnnwn','N':'nnnnwnnww','O':'wnnnwnnwn','P':'nnwnwnnwn','Q':'nnnnnnwww','R':'wnnnnnwwn','S':'nnwnnnwwn','T':'nnnnwnwwn',
    'U':'wwnnnnnnw','V':'nwwnnnnnw','W':'wwwnnnnnn','X':'nwnnwnnnw','Y':'wwnnwnnnn','Z':'nwwnwnnnn','-':'nwnnnnwnw','.':'wwnnnnwnn',' ':'nwwnnnwnn',
    '$':'nwnwnwnnn','/':'nwnwnnnwn','+':'nwnnnwnwn','%':'nnnwnwnwn','*':'nwnnwnwnn'
  };
  const LARGO = 3; // razão largo:estreito, igual ao app de produção

  function code39(valor, largMaxMm = 86, altMm = 15) {
    const txt = '*' + String(valor).toUpperCase() + '*';
    if ([...txt.slice(1, -1)].some(ch => ch === '*' || !C39[ch])) return null;
    const barras = []; let x = 0;
    [...txt].forEach((ch, i) => {
      if (i) x += 1;                                   // espaço estreito entre caracteres
      [...C39[ch]].forEach((e, k) => { const w = e === 'w' ? LARGO : 1; if (k % 2 === 0) barras.push([x, w]); x += w; });
    });
    const pontos = Math.max(1, Math.min(4, Math.floor(largMaxMm * 8 / x)));   // módulo em pontos inteiros da impressora
    const larg = x * pontos / 8;
    return { larg, svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${larg}mm" height="${altMm}mm" viewBox="0 0 ${x} 100" preserveAspectRatio="none" shape-rendering="crispEdges">` +
      barras.map(b => `<rect x="${b[0]}" y="0" width="${b[1]}" height="100"/>`).join('') + '</svg>' };
  }

  function qrSvg(texto, ladoMm) {
    const q = qrcode(0, 'M'); q.addData(texto); q.make();
    const n = q.getModuleCount(); let r = '';
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) r += `<rect x="${x}" y="${y}" width="1" height="1"/>`;
    return `<svg xmlns="http://www.w3.org/2000/svg" width="${ladoMm}mm" height="${ladoMm}mm" viewBox="-1 -1 ${n + 2} ${n + 2}" shape-rendering="crispEdges"><rect x="-1" y="-1" width="${n + 2}" height="${n + 2}" fill="#fff"/>${r}</svg>`;
  }

  const CSS = `@page{size:100mm 50mm;margin:0}
*{box-sizing:border-box;margin:0;padding:0}
html,body{margin:0;background:#fff;font-family:Arial,Helvetica,sans-serif;color:#000}
.etq{width:100mm;height:50mm;padding:2.5mm 4mm 2mm;display:flex;flex-direction:column;align-items:center;justify-content:space-between;text-align:center;overflow:hidden;page-break-after:always;break-after:page}
.etq:last-child{page-break-after:auto;break-after:auto}
.tit{font-weight:700;line-height:1.15;max-height:9mm;overflow:hidden;width:100%}
.bc{line-height:0}.bc svg{display:block}.bc.erro{font-size:9pt;line-height:1.2;border:1px dashed #000;padding:3mm}
.hr{font-size:10pt;letter-spacing:.5mm;margin-top:-.5mm}
.ser{font-size:10pt}
.prod{font-size:11pt;font-weight:700}
.etq.mod{flex-direction:row;align-items:stretch;gap:3mm;text-align:left}
.etq.mod .esq{flex:1;display:flex;flex-direction:column;justify-content:space-between;min-width:0}
.etq.mod .cod{font-size:20pt;font-weight:800;line-height:1}
.etq.mod .raio{font-size:9pt;line-height:1.15;max-height:8mm;overflow:hidden}
.etq.mod .qr{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1mm;font-size:7pt}
.etq.mod .rod{font-size:8pt}`;

  function htmlPeca(p) {
    const serial = String(p.serial || '').trim();
    const titulo = (p.nome_peca || '—') + ' | ' + (p.id_peca || '');
    const fs = titulo.length > 70 ? '8pt' : titulo.length > 48 ? '9pt' : '10.5pt';
    const bc = code39(serial, 86, 15);
    return `<div class="etq"><div class="tit" style="font-size:${fs}">${esc(titulo)}</div>` +
      (bc ? `<div class="bc">${bc.svg}</div><div class="hr">*${esc(serial.toUpperCase()).split('').join(' ')}*</div>`
          : `<div class="bc erro">Serial com caractere inválido para Code 39</div>`) +
      `<div class="ser">OP: ${esc(serial)}</div><div class="prod">${esc(p.produto || p._produto || '')}</div></div>`;
  }

  function linkModulo(cod) { return location.origin + location.pathname + '#/m/' + encodeURIComponent(cod); }

  function htmlModulo(m) {
    const bc = code39(m.codigo, 62, 13);
    return `<div class="etq mod"><div class="esq">
      <div><div class="cod">${esc(m.codigo)}</div><div class="raio">${esc(m.raioNome ? 'Raio ' + m.raio + ' · ' + m.raioNome : '')}</div></div>
      ${bc ? `<div class="bc">${bc.svg}</div><div class="hr" style="text-align:center">*${esc(m.codigo).split('').join(' ')}*</div>` : ''}
      <div class="rod">${m.nPecas != null ? esc(m.nPecas + ' peça(s) no cadastro · ') : ''}Visia Projetos</div></div>
      <div class="qr">${qrSvg(linkModulo(m.codigo), 30)}<div>abrir projeto</div></div></div>`;
  }

  function imprimir(htmls, titulo) {
    const w = window.open('', '_blank');
    if (!w) { toast('O navegador bloqueou a nova aba. Libere pop-ups para este site.'); return; }
    w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(titulo || 'Etiquetas')}</title><style>${CSS}
      @media screen{body{background:#999;padding:10px}.etq{background:#fff;margin:0 auto 6px;outline:1px solid #666}}</style></head><body>
      ${htmls.join('')}<script>window.onload=function(){setTimeout(function(){window.print();},300);};<\/script></body></html>`);
    w.document.close();
  }

  // prévia dentro do app, isolada num iframe para o CSS da etiqueta não vazar para a tela
  function previa(html) {
    const doc = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${CSS}</style></head><body>${html}</body></html>`;
    return `<iframe title="Prévia da etiqueta" srcdoc="${esc(doc)}" style="width:100mm;height:50mm;border:0;background:#fff;display:block;flex:none"></iframe>`;
  }

  return { code39, qrSvg, htmlPeca, htmlModulo, imprimir, previa, linkModulo };
})();
