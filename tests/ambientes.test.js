/* node tests/ambientes.test.js — índice de ambientes: leitor da planta (tools/ambientes.js) com planta FICTÍCIA
   (tests/fixtures/arq_ficticio, gerada por tests/gerar_arq_ficticio.py) e a busca/texto do app (js/ambientes.js). */
const path = require('path'), fs = require('fs'), os = require('os');
const A = require('../js/ambientes.js');
const T = require('../tools/ambientes.js');
let ok = 0, falhas = 0;
const t = (nome, cond, info) => { if (cond) ok++; else { falhas++; console.log('FALHOU:', nome, info === undefined ? '' : JSON.stringify(info)); } };

(async () => {
  // ---- leitor da planta ----
  const pasta = path.join(__dirname, 'fixtures', 'arq_ficticio');
  const amb = await T.ambientesDoPdf(fs.readFileSync(path.join(pasta, 'XXX_ARQ_PF_XX-1-01_R02.pdf')));
  const nomes = amb.map(a => a[0]);
  t('acha os nomes de ambiente', ['SALA DE TESTE', 'BOX', 'CIRCULAÇÃO'].every(n => nomes.includes(n)), amb);
  t('nome repetido vira quantidade', (amb.find(a => a[0] === 'BOX') || [])[1] === 2, amb);
  t('nota de várias linhas fica fora', !nomes.some(n => /TINTA|APLICA|COR BRANCA/.test(n)), nomes);
  t('nota longa de uma linha fica fora', !nomes.some(n => /CORRIM/.test(n)), nomes);
  t('legenda, escala e carimbo ficam fora', !nomes.some(n => /PAREDE|TETO|PISO|1 : 25|OBRA/.test(n)), nomes);
  t('outra fonte fica fora', !nomes.includes('OBSERVAR NIVEL'), nomes);
  t('exatamente 3 ambientes', amb.length === 3, amb);

  t('código do módulo no nome', T.codigoDoArquivo('XXX_ARQ_PF_XX-1-01_R02.pdf') === 'XX-1-01');
  t('código depois de "RaioNN-"', T.codigoDoArquivo('01-03_XXX_ARQ_PF_Raio99-XX-2-05_R02.pdf') === 'XX-2-05');
  t('revisão do nome', T.revDoArquivo('X_XX-1-01_R04.pdf') === 4 && T.revDoArquivo('X_XX-1-01.pdf') === -1);
  const ult = T.ultimosPorModulo(['a/X_XX-1-01_R01.pdf', 'a/X_XX-1-01_R02.pdf', 'a/X_XX-1-02_R00.pdf']);
  t('vale a maior revisão', ult.get('XX-1-01') === 'a/X_XX-1-01_R02.pdf' && ult.size === 2, [...ult]);

  const base = { versao: 1, modulos: { 'XX-9-99': { amb: [['DEPÓSITO', 1]], arq: 'velho.pdf' } } };
  const ind = await T.gerar([pasta], base);
  t('gerar: lê só a revisão nova', ind.modulos['XX-1-01'] && ind.modulos['XX-1-01'].arq.endsWith('_R02.pdf') && !JSON.stringify(ind).includes('NOME ANTIGO'), ind);
  t('gerar: mantém o que veio da base', !!ind.modulos['XX-9-99'], Object.keys(ind.modulos));
  t('gerar: versão do índice = a do app', ind.versao === A.VERSAO);

  // linha de comando grava o arquivo e o app consegue ler
  const saida = path.join(os.tmpdir(), 'amb_teste_' + process.pid + '.json');
  require('child_process').execFileSync(process.execPath, [path.join(__dirname, '..', 'tools', 'ambientes.js'), pasta, '--saida', saida], { stdio: 'ignore' });
  const mapa = A.ler(JSON.parse(fs.readFileSync(saida, 'utf8'))); fs.unlinkSync(saida);
  t('arquivo gerado é lido pelo app', mapa.get('XX-1-01') && mapa.get('XX-1-01').length === 3, [...mapa]);

  // ---- app: validar, texto e busca ----
  let erro = null; try { A.ler({ versao: 99, modulos: {} }); } catch (e) { erro = e; }
  t('índice de outra versão é recusado', !!erro);
  const m = A.ler({ versao: 1, modulos: {
    'XX-1-01': { amb: [['CIRCULAÇÃO', 1], ['PARLATÓRIO', 4]] },
    'XX-1-02': { amb: [['APART. ÍNTIMO PcD', 1], ['CIRCULAÇÃO', 1]] },
    'XX-1-03': { amb: [['APART. ÍNTIMO', 1]] },
    'XX-1-04': { amb: [['CIRCULAÇÃO', 1]] },
    'XX-1-05': { amb: [['PARLATÓRIO ADV.', 2], ['SALA DE APOIO', 1]] },
    'XX-1-06': { amb: [] },
    'XX-1-07': { amb: [['', 1], 'lixo'] } } });
  t('módulo sem nome não entra', !m.has('XX-1-06') && !m.has('XX-1-07') && m.size === 5, [...m.keys()]);
  t('bonito', A.bonito('APART. ÍNTIMO PcD') === 'Apart. íntimo PcD' && A.bonito('PARLATÓRIO') === 'Parlatório', A.bonito('APART. ÍNTIMO PcD'));
  t('curto tira circulação', A.curto(m.get('XX-1-01')) === 'Parlatório ×4', A.curto(m.get('XX-1-01')));
  t('curto: só circulação fica', A.curto(m.get('XX-1-04')) === 'Circulação');
  t('completo põe circulação no fim', A.completo(m.get('XX-1-01')) === 'Parlatório ×4 · Circulação', A.completo(m.get('XX-1-01')));
  t('casa sem acento', A.casa('parlatorio', 'PARLATÓRIO') === 1);
  t('casa com 1 letra errada', A.casa('intino', 'APART. ÍNTIMO') === 1);
  t('não casa palavra curta', A.casa('de', 'SALA DE APOIO') === 0);
  t('não casa 2 letras erradas', A.casa('intexo', 'APART. ÍNTIMO') === 0);
  t('dist1', A._dist1('copa', 'copa') && A._dist1('parlatrio', 'parlatorio') && !A._dist1('abc', 'xyz'));

  const r1 = A.buscar(m, 'parlatorio');
  t('busca parlatório: os dois tipos', r1.nomes.length === 2 && r1.mods.join() === 'XX-1-01,XX-1-05', r1);
  const r2 = A.buscar(m, 'encontro intino');
  t('busca "encontro intino" acha apart. íntimo', r2.mods.join() === 'XX-1-02,XX-1-03', r2);
  const r3 = A.buscar(m, 'sala de apoio');
  t('busca fica com a melhor nota', r3.nomes.join() === 'SALA DE APOIO' && r3.melhor === 2, r3);
  t('busca sem nada', A.buscar(m, 'MI-1-05').mods.length === 0 && A.buscar(null, 'copa').mods.length === 0);
  t('filtro por termo', [...A.filtroTermo(m, 'parlatorio')].join() === 'XX-1-01,XX-1-05');
  t('nomes com contagem', JSON.stringify(A.nomes(m).find(x => x[0] === 'CIRCULAÇÃO')) === '["CIRCULAÇÃO",3]', A.nomes(m));

  console.log(`ambientes: ${ok} ok, ${falhas} falha(s)`);
  process.exit(falhas ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
