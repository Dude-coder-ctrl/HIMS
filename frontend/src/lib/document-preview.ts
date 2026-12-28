function escapeHtml(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;").replaceAll("'", "&#39;");
}

export function buildMockDocumentDataUrl(fileName: string, context: string, mimeType: string) {
  const safeName = escapeHtml(fileName);
  const safeContext = escapeHtml(context);
  const safeMimeType = escapeHtml(mimeType);
  const body = `<main style="font:16px Arial,sans-serif;max-width:760px;margin:60px auto;color:#283246"><p style="color:#315ecb;font-size:12px;font-weight:bold;letter-spacing:2px">HTU IMS · Document Preview</p><h1>${safeName}</h1><p>This seeded demo attachment has no original file bytes. The record metadata is shown below.</p><hr><p><b>Linked record:</b> ${safeContext}</p><p><b>File type:</b> ${safeMimeType}</p><p><b>File name:</b> ${safeName}</p></main>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(body)}`;
}
