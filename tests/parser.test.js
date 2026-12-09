// Teste do parser com nomes SINTÉTICOS (mesmos padrões da pasta real, sem dado de projeto).
// Rodar: node tests/parser.test.js
const P = require('../js/parser.js');
let falhas = 0;
const ok = (cond, msg) => { if (!cond) { falhas++; console.error('FALHOU:', msg); } else console.log('ok -', msg); };

const itens = [
  ['ARQ - ARQUITETÔNICO/RAIO 01 - INTEGRADO', '999_OBRA_ARQ_PF_MI-1-05_R01.pdf'],
  ['ARQ - ARQUITETÔNICO/RAIO 01 - INTEGRADO', '999_OBRA_ARQ_PF_MI-1-05_R04.pdf'],
  ['ARQ - ARQUITETÔNICO/RAIO 01 - INTEGRADO', '999_OBRA_ARQ_PF_TABELA1ºPAV_R02.pdf'],
  ['EST - ESTRUTURAL/PAREDE CAD/RAIO 01 - INTEGRADO/MI-1-05 - MI-1-31', '02 - E-A01-MI04_E-A01-MI28_R02.pdf'],
  ['EST - ESTRUTURAL/PAREDE CAD/RAIO 01 - INTEGRADO/MI-1-13 - MI -1-23', '01 - E-B03-MI08_E-B03-MI09_R01.pdf'],
  ['EST - ESTRUTURAL/PAREDE CAD/RAIO 12 - BLOCO D/CI-1-10', '01-999_OBRA_Circ-CI-1-09-EA-J04-CI03_R01.pdf'],
  ['EST - ESTRUTURAL/PISOS/RAIO 01 - INTEGRADO/INFERIOR', '01_999_EST_PF_MI-1-05-06-07-08-28-29-30-31 INF_R03.pdf'],
  ['EST - ESTRUTURAL/PISOS/RAIO 01 - INTEGRADO', '001_999_EST_PF_TABELA DE MÓDULOS 1° pav_R01.pdf'],
  ['EST - ESTRUTURAL/TETOS/RAIO 11 - BLOCO C/GRC', '06_999_EST_PF_CL-1-10_TETO GRC_00.pdf'],
  ['EST - ESTRUTURAL/TETOS/RAIO 11 - BLOCO C/GRC', '06_999_EST_PF_CL-1-10_TETO GRC_R00.pdf'],
  ['EST - ESTRUTURAL/TETOS/RAIO 09 - BLOCO B', '01_999_EST_PF_GC-1-01 TE_R00.pdf'],
  ['EST - ESTRUTURAL/TETOS/RAIO 12 - BLOCO D', '00_999_EST_PF_Raio12-TabelaTetos_R01.pdf'],
  ['EST - ESTRUTURAL/PAREDE CAD/RAIO 11 - BLOCO C/CL-1-07', '01 - E-H02-CL01_E-H02-CL02_R00.pdf'],
  ['EST - ESTRUTURAL/PAREDE CAD/RAIO 11 - BLOCO C/CL-1-07', '01.1 - E-H02-CL01_E-H02-CL02_R00.pdf'],
  ['EST - ESTRUTURAL/PAINEL V', 'V-001_R04.pdf'],
  ['HID - HIDROSSANITÁRIO/RAIO 01 - INTEGRADO', '03 - 999_ARQ_PE_Raio01-MI-1-06-07-08-28-29-30_R02.pdf'],
  ['_SINCRONIZACAO', 'relatorio.pdf'],
  ['Claude outputs', 'qualquer.pdf'],
  ['ARQ - ARQUITETÔNICO/RAIO 01 - INTEGRADO', 'planilha.xlsx']
].map(([path, name], i) => ({ id: 'i' + i, path, name }));

const cat = P.montarCatalogo(itens);
const doc = n => cat.docs.find(d => d.nome === n);

ok(cat.docs.length === 16, 'ignora _SINCRONIZACAO, Claude outputs e não-PDF (16 PDFs)');
ok(!doc('999_OBRA_ARQ_PF_MI-1-05_R01.pdf').ultima && doc('999_OBRA_ARQ_PF_MI-1-05_R04.pdf').ultima, 'R04 é a última e R01 fica antiga');
ok(cat.modulos.get('MI-1-31').docs.length >= 2, 'pasta espelhada "MI-1-05 - MI-1-31" entra nos dois módulos');
ok([...cat.modulos.get('MI-1-05').irmaos].includes('MI-1-31'), 'MI-1-05 sabe que é irmão do MI-1-31');
ok(cat.modulos.has('MI-1-23'), '"MI -1-23" com espaço é lido');
ok(['MI-1-05', 'MI-1-08', 'MI-1-31'].every(m => doc('01_999_EST_PF_MI-1-05-06-07-08-28-29-30-31 INF_R03.pdf').modulos.includes(m)), 'lista de módulos no piso é desdobrada');
ok(doc('01_999_EST_PF_MI-1-05-06-07-08-28-29-30-31 INF_R03.pdf').tipo === 'PISO_INF', 'piso inferior');
ok(doc('001_999_EST_PF_TABELA DE MÓDULOS 1° pav_R01.pdf').tipo === 'PISO_TAB', 'tabela de pisos');
ok(doc('00_999_EST_PF_Raio12-TabelaTetos_R01.pdf').tipo === 'TETO_TAB', 'tabela de tetos');
ok(!doc('06_999_EST_PF_CL-1-10_TETO GRC_00.pdf').ultima && doc('06_999_EST_PF_CL-1-10_TETO GRC_R00.pdf').ultima, '_00 perde para _R00 da mesma revisão');
ok(doc('01_999_EST_PF_GC-1-01 TE_R00.pdf').tipo === 'TETO_PLACA', 'teto sem subpasta: "TE" é placa cimentícia');
ok(doc('01 - E-H02-CL01_E-H02-CL02_R00.pdf').ultima && doc('01.1 - E-H02-CL01_E-H02-CL02_R00.pdf').ultima, 'folhas 01 e 01.1 são pranchas diferentes');
ok(doc('01-999_OBRA_Circ-CI-1-09-EA-J04-CI03_R01.pdf').pastaDiverge, 'pasta CI-1-10 com arquivo CI-1-09 é sinalizada');
ok(doc('01-999_OBRA_Circ-CI-1-09-EA-J04-CI03_R01.pdf').paineis.includes('E-J04-CI03'), 'EA-J04-CI03 vira painel E-J04-CI03');
ok(cat.geral.length === 1 && doc('V-001_R04.pdf').tipo === 'PAINEL_V', 'Painel V vai para Geral');
ok(doc('03 - 999_ARQ_PE_Raio01-MI-1-06-07-08-28-29-30_R02.pdf').modulos.length === 6, 'hidro com lista de módulos');
ok(cat.raios.get('01').docs.length === 2, 'tabelas do raio 01 ficam em "do raio"');

// peças do cadastro
ok(P.basePeca('EST-PISO-P-CI-2-08-P1', 'CI-2-08 - P1') === 'EST-PISO-P', 'base da peça padrão sem sufixo do produto');
ok(P.basePeca('E-A01-MI04-MI-1-05-P1', 'MI-1-05 - P1') === 'E-A01-MI04', 'base do painel sem sufixo do produto');
ok(P.pranchasDaPeca(cat, 'E-A01-MI04-MI-1-05-P1', 'MI-1-05 - P1', 'MI-1-05').docs.length === 1, 'painel acha a prancha de parede');
ok(P.pranchasDaPeca(cat, 'EST-PISO-P-MI-1-05-P1', 'MI-1-05 - P1', 'MI-1-05').docs[0].tipo === 'PISO_INF', 'estrutura de piso acha o piso inferior');
ok(P.normModulo('cl - 1 - 10') === 'CL-1-10', 'normaliza código de módulo digitado');

// ordem na tela do módulo: Arquitetônico (3D), Hidrossanitário, Elétrico e só depois o resto
const ordem = Object.keys(P.TIPOS).sort((a, b) => P.TIPOS[a].ordem - P.TIPOS[b].ordem);
ok(ordem.slice(0, 3).join() === 'ARQ,HID,ELE', 'ARQ, HID e ELE são os três primeiros');

console.log(falhas ? `\n${falhas} falha(s)` : '\ntodos os testes passaram');
process.exit(falhas ? 1 : 0);
