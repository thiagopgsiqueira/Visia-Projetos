// Teste da leitura do caderno de esquadrias com o PDF FICTÍCIO de tests/fixtures (sem dado de projeto).
// Rodar: node tests/esquadrias.test.js
const fs = require('fs'), path = require('path');
const pdfjs = require('../vendor/pdfjs/pdf.min.js');
pdfjs.GlobalWorkerOptions.workerSrc = path.join(__dirname, '../vendor/pdfjs/pdf.worker.min.js');
const E = require('../js/esquadrias.js');
let falhas = 0;
const ok = (cond, msg) => { if (!cond) { falhas++; console.error('FALHOU:', msg); } else console.log('ok -', msg); };
const resumo = l => (l || []).map(r => `${r.cod}×${r.qtd} ${r.exec} ${r.tipo}`).sort().join(', ');

(async () => {
  const dados = new Uint8Array(fs.readFileSync(path.join(__dirname, 'fixtures/caderno_ficticio.pdf')));
  const pdf = await pdfjs.getDocument({ data: dados, isEvalSupported: false, verbosity: 0 }).promise;
  const ind = await E.ler(pdf);

  ok(ind.versao === E.VERSAO, 'índice traz a versão da leitura');
  ok(resumo(ind.porModulo['XX-1-01']) === 'JF201×2 FÁBRICA J, PF110-d×1 FÁBRICA P', 'módulo XX-1-01: janela e porta das duas colunas');
  ok(resumo(ind.porModulo['XX-1-02']) === 'JF201×1 FÁBRICA J, PF110-d×2 FÁBRICA P, PF120-e1×1 FÁBRICA P', 'módulo XX-1-02 (código com sufixo -e1 também entra)');
  ok(resumo(ind.geral['98']) === 'PG330-e×1 OBRA P', 'grupo sem código de módulo no topo da coluna fica no raio');
  ok(resumo(ind.semModulo['98']) === 'GF040×3 OBRA J', 'o que está nos totais e em nenhum módulo vira "sem módulo"');
  ok(!ind.conferencia.some(c => c.sobra), 'nenhum módulo passa do total do raio');
  ok(ind.porModulo['XX-1-01'][0].larg === 200 && ind.porModulo['XX-1-01'][0].alt === 60, 'vão lido da tabela');
  ok(JSON.stringify(ind.raios['96'] || ind.raios['97']) === JSON.stringify({ nome: 'OFICINA EXEMPLO', raios: ['97', '96'] }), 'cabeçalho "RAIO 97 e 96" vale para os dois raios');
  ok(resumo(ind.geral['97']) === 'GF040×16 OBRA J, PF110-d×2 OBRA P', 'tabelas empilhadas sem módulo: tudo do raio, tipo pelo título acima');
  ok(ind.detalhe['PF110-d'] && ind.detalhe['PF110-d'].pag === 1, 'página do detalhe pelo código grande do carimbo');
  ok(ind.detalhe['PF110-d'].ate === 2 && ind.detalhe['JF201'].pag === 3 && ind.detalhe['JF201'].ate === 3, 'detalhe vai até a página antes do próximo código (continuação com código pequeno)');
  ok(ind.detalhe['PF120-e1'] && ind.detalhe['PF120-e1'].pag === 5, 'código com sufixo no carimbo (-e1) tem detalhe');
  ok(E.detalheDe(ind, 'PF110-e') && E.detalheDe(ind, 'PF110-e').pag === 1, 'detalhe sem o lado (-d/-e) também acha');

  const J = E.juntar([{ doc: { id: 'CAD' }, ind }]);
  ok(J.porModulo.get('XX-1-01').map(x => x.cod).join(',') === 'JF201,PF110-d', 'na tela: fábrica primeiro, janelas antes de portas');
  ok(J.porModulo.get('XX-1-01')[1].desc === 'Porta metálica de abrir (direita)' && J.porModulo.get('XX-1-01')[1].pag === 1 && J.porModulo.get('XX-1-01')[1].ate === 2, 'descrição em frase e páginas do detalhe');
  ok(J.codigos.get('JF201').desc === 'Janela fixa com grade JF201', 'código dentro da descrição continua em maiúscula');
  ok(J.porRaio.get('96') && J.porRaio.get('97') && J.porRaio.get('96').length === 2, 'itens do raio 97 aparecem também no 96');
  ok(J.codigos.get('PF110-d').mods.get('XX-1-02') === 2, 'código → módulos e quantidades (busca)');
  ok(J.raiosDoCad.get('CAD').join(',') === '96,97,98', 'raios cobertos pelo caderno');
  ok(E.frase('PORTA DE CORRER - LADO DIREITO -') === 'Porta de correr - lado direito', 'frase tira o hífen solto do fim');

  console.log(falhas ? `\n${falhas} falha(s)` : '\ntodos os testes passaram');
  process.exit(falhas ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
