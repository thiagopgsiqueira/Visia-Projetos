/* leitor.js — leitura de etiqueta com o mesmo ajuste do leitor do app de produção:
   html5-qrcode 2.3.8, câmera traseira, Code 128 + Code 39 + QR, janela 280 × 130, 10 quadros/s,
   asteriscos do Code 39 removidos, link com id_peca= aceito, mesma leitura ignorada por 3 s. */
const VP_LEITOR = (() => {
  let scanner = null, ultima = { t: '', em: 0 }, aoLer = null;

  function limpar(texto) {
    let id = String(texto || '').trim();
    const m = id.match(/[?&]id_peca=([^&]+)/);
    if (m) id = decodeURIComponent(m[1]);
    return id.replace(/\*/g, '').trim();
  }

  function aoDecodificar(texto) {
    const bruto = String(texto || '').trim();
    const t = /^https?:\/\//i.test(bruto) && !/[?&]id_peca=/.test(bruto) ? bruto : limpar(bruto);
    if (!t) return;
    const agora = Date.now();
    if (t === ultima.t && agora - ultima.em < 3000) return;
    ultima = { t, em: agora };
    try { navigator.vibrate && navigator.vibrate(60); } catch (_) {}
    aoLer && aoLer(t);
  }

  async function iniciar(elId, callback) {
    aoLer = callback;
    await parar();
    const formatos = window.Html5QrcodeSupportedFormats ? [
      Html5QrcodeSupportedFormats.CODE_128,
      Html5QrcodeSupportedFormats.CODE_39,
      Html5QrcodeSupportedFormats.QR_CODE
    ] : undefined;
    scanner = new Html5Qrcode(elId, formatos ? { formatsToSupport: formatos } : undefined);
    return scanner.start({ facingMode: 'environment' }, { fps: 10, qrbox: { width: 280, height: 130 } }, aoDecodificar, () => {});
  }

  async function parar() {
    if (!scanner) return;
    const s = scanner; scanner = null;
    try { await s.stop(); } catch (_) {}
    try { s.clear(); } catch (_) {}
  }

  return { iniciar, parar, limpar };
})();
