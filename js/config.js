/* config.js — único lugar com endereços e chaves públicas do app.
   Nada aqui é segredo: o Client ID identifica o app no login Microsoft, mas não dá acesso a nada sozinho. */
window.VP_CONFIG = {
  VERSAO: '1.0.0',
  OBRA: 'Santa Catarina',

  // Login Microsoft (contas pessoais). Preencher com o "ID do aplicativo (cliente)" do registro no Entra.
  CLIENT_ID: 'af17e9f9-6f22-4d43-8417-237fec392fbc',
  AUTORIDADE: 'https://login.microsoftonline.com/consumers',
  ESCOPOS: 'Files.Read offline_access',

  // Pasta-base no OneDrive (caminho a partir da raiz). A cópia antiga na raiz "3. Engenharia/..." é ignorada.
  PASTA: 'Documentos/3. Engenharia/Visia/05 - Projetos/Santa Catarina',
  PASTA_ID: '',   // reserva opcional: id do item da pasta, se o caminho mudar

  // Outras pastas lidas junto (só leitura). "prefixo" vira a primeira pasta do caminho dentro do app,
  // e é por ela que o parser reconhece o tipo (ex.: caderno de esquadrias). Pasta que não existir é pulada.
  PASTAS_EXTRA: [
    { caminho: 'Documentos/3. Engenharia/Visia/05 - Projetos/BOOK DE ESQUADRIAS/260 - PENITENCIARIAS DE SANTA CATARINA', prefixo: 'BOOK DE ESQUADRIAS' }
  ],

  // Índice com o nome dos ambientes de cada módulo (parlatório, controle, copa...), dentro da pasta-base.
  // Gerado FORA do app (tools/ambientes.js, rotina de segunda) a partir da planta de acabamentos do arquitetônico.
  INDICE_AMBIENTES: '_SINCRONIZACAO/ambientes.json',

  // Cadastro de peças do app de produção (Apps Script), só leitura.
  URL_PRODUCAO: 'https://script.google.com/macros/s/AKfycbyRmbuI33AEe4LJObYZZ4WPujjc3fyzAzHHMd1kli1pUQaar-Y99xulhfRgixecuoW0/exec',

  // Código padrão do cadastro → tipo de prancha procurado dentro do módulo (ajustável).
  // Painéis (E-A01-MI04 etc.) são ligados pelo código no nome do arquivo e não precisam estar aqui.
  PECA_TIPOS: {
    'EST-PISO': ['PISO_INF'],
    'PISO-CAD': ['PISO_SUP'],
    'EST-TETO': ['TETO_EST'],
    'TETO-GRC': ['TETO_GRC'],
    'TETO-PLACA': ['TETO_PLACA']
  }
};
