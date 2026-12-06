/* auth.js — login Microsoft (conta pessoal) por código + PKCE, sem biblioteca.
   Tokens ficam só neste aparelho (localStorage). A renovação vale 24 h (regra da Microsoft para apps de navegador);
   depois disso o app volta ao login, que normalmente passa direto porque a sessão Microsoft continua aberta. */
const VP_AUTH = (() => {
  const C = window.VP_CONFIG;
  const K_TOK = 'vp_token', K_PKCE = 'vp_pkce', K_CID = 'vp_client_id';

  const clientId = () => (C.CLIENT_ID || LS.ler(K_CID, '') || '').trim();
  const definirClientId = id => LS.gravar(K_CID, String(id || '').trim());
  const redirectUri = () => location.origin + location.pathname;

  function b64url(buf) {
    let s = ''; new Uint8Array(buf).forEach(b => { s += String.fromCharCode(b); });
    return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  }
  function aleatorio(n) { const a = new Uint8Array(n); crypto.getRandomValues(a); return b64url(a); }
  async function desafio(verifier) {
    return b64url(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier)));
  }

  async function entrar(rotaDepois) {
    if (!clientId()) { location.hash = '#/config'; return; }
    const verifier = aleatorio(48), state = aleatorio(16);
    sessionStorage.setItem(K_PKCE, JSON.stringify({ verifier, state, rota: rotaDepois || location.hash || '#/' }));
    const q = new URLSearchParams({
      client_id: clientId(), response_type: 'code', redirect_uri: redirectUri(), response_mode: 'query',
      scope: C.ESCOPOS, state, code_challenge: await desafio(verifier), code_challenge_method: 'S256'
    });
    location.assign(C.AUTORIDADE + '/oauth2/v2.0/authorize?' + q.toString());
  }

  async function pedirToken(campos) {
    const r = await fetch(C.AUTORIDADE + '/oauth2/v2.0/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(Object.assign({ client_id: clientId(), scope: C.ESCOPOS }, campos))
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || !j.access_token) throw new Error(j.error_description || j.error || ('HTTP ' + r.status));
    const tok = {
      access: j.access_token,
      refresh: j.refresh_token || null,
      expira: Date.now() + (j.expires_in || 3600) * 1000,
      refreshDesde: campos.grant_type === 'authorization_code' ? Date.now() : (LS.ler(K_TOK, {}).refreshDesde || Date.now())
    };
    LS.gravar(K_TOK, tok);
    return tok;
  }

  // chamada no carregamento: troca o ?code= pelo token e limpa a URL
  async function tratarRetorno() {
    const q = new URLSearchParams(location.search);
    if (!q.has('code') && !q.has('error')) return { tratou: false };
    const salvo = JSON.parse(sessionStorage.getItem(K_PKCE) || 'null');
    sessionStorage.removeItem(K_PKCE);
    const rota = (salvo && salvo.rota) || '#/';
    const limpa = () => history.replaceState(null, '', redirectUri() + rota);
    if (q.has('error')) { limpa(); return { tratou: true, erro: q.get('error_description') || q.get('error') }; }
    if (!salvo || salvo.state !== q.get('state')) { limpa(); return { tratou: true, erro: 'Retorno de login inválido (state). Entre de novo.' }; }
    try {
      await pedirToken({ grant_type: 'authorization_code', code: q.get('code'), redirect_uri: redirectUri(), code_verifier: salvo.verifier });
      limpa();
      return { tratou: true };
    } catch (e) { limpa(); return { tratou: true, erro: 'Falha no login: ' + e.message }; }
  }

  // token de acesso válido ou null (sem interação)
  let renovando = null;
  async function token() {
    const t = LS.ler(K_TOK);
    if (!t) return null;
    if (t.access && Date.now() < t.expira - 60000) return t.access;
    if (!t.refresh) return null;
    if (!renovando) {
      renovando = pedirToken({ grant_type: 'refresh_token', refresh_token: t.refresh })
        .then(n => n.access)
        .catch(() => { LS.apagar(K_TOK); return null; })
        .finally(() => { renovando = null; });
    }
    return renovando;
  }

  function invalidarAcesso() { const t = LS.ler(K_TOK); if (t) { t.expira = 0; LS.gravar(K_TOK, t); } }
  const temSessao = () => !!LS.ler(K_TOK);
  function sair() { LS.apagar(K_TOK); }

  return { entrar, tratarRetorno, token, temSessao, sair, invalidarAcesso, clientId, definirClientId, redirectUri };
})();
