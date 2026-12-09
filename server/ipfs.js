/**
 * Publica bytes no Kubo local e fixa o CID.
 * A API escuta em 127.0.0.1:5001. Nao ha token de servico de pinning.
 */

function apiUrl(base, pathname) {
  const url = new URL(pathname, base.endsWith('/') ? base : `${base}/`);
  return url;
}

function parseKuboBody(text) {
  const line = String(text || '')
    .trim()
    .split('\n')
    .filter(Boolean)
    .pop();
  if (!line) return {};
  try {
    return JSON.parse(line);
  } catch (error) {
    return { Message: text };
  }
}

async function kuboPost(base, pathname, params, body) {
  const url = apiUrl(base, pathname);
  for (const [key, value] of Object.entries(params || {})) {
    url.searchParams.set(key, value);
  }

  let response;
  try {
    response = await fetch(url, {
      method: 'POST',
      body,
      signal: AbortSignal.timeout(60_000),
    });
  } catch (error) {
    const failure = new Error(
      `Falha no IPFS. O nó Kubo não respondeu em ${base}. Rode docker compose up -d nesta pasta.`
    );
    failure.cause = error;
    failure.statusCode = 503;
    throw failure;
  }

  const text = await response.text();
  const payload = parseKuboBody(text);
  if (!response.ok) {
    const detail = payload.Message || text || `HTTP ${response.status}`;
    const failure = new Error(`Falha no IPFS. ${String(detail).slice(0, 240)}`);
    failure.statusCode = 502;
    throw failure;
  }
  return payload;
}

/** Envia um arquivo (`ipfs add`) e confirma o pin (`ipfs pin add`). */
async function addAndPin(base, bytes, filename) {
  const form = new FormData();
  form.append('file', new Blob([bytes]), filename);

  const added = await kuboPost(
    base,
    '/api/v0/add',
    { pin: 'true', 'cid-version': '1' },
    form
  );
  const cid = added.Hash;
  if (!cid) {
    const failure = new Error('Falha no IPFS. O Kubo não devolveu um CID.');
    failure.statusCode = 502;
    throw failure;
  }

  await kuboPost(base, '/api/v0/pin/add', { arg: cid });
  return cid;
}

async function checkApi(base) {
  await kuboPost(base, '/api/v0/id', {});
}

module.exports = { addAndPin, checkApi };
