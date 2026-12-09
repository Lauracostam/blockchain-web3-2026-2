/**
 * Front do FestivalTickets (ethers v6 + MetaMask).
 * Leituras: JsonRpcProvider (rpcUrl do config.js). Escritas: signer da MetaMask.
 * Configuração gerada por `npm run generate-config` (window.APP_CONFIG).
 */
const { ethers } = window;
const CFG = window.APP_CONFIG;
const TEN_K = 10000n;
const CHECKIN_OPENS_BEFORE = 6 * 3600;

const readProvider = new ethers.JsonRpcProvider(CFG.rpcUrl, CFG.chainId, { staticNetwork: true });
const readContract = new ethers.Contract(CFG.contractAddress, CFG.abi, readProvider);
const iface = new ethers.Interface(CFG.abi);

let signer = null;
let account = null;
let writeContract = null;
let state = null; // foto do contrato na última atualização
const metaCache = new Map(); // metadataURI -> { name, description, imageUrl }

// ---------- utilidades ----------
const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const eth = (wei) => `${ethers.formatEther(wei)} ETH`;
const short = (a) => `${a.slice(0, 6)}...${a.slice(-4)}`;
const same = (a, b) => a && b && a.toLowerCase() === b.toLowerCase();
const fmtDate = (s) => new Date(Number(s) * 1000).toLocaleString('pt-BR');

// monta elementos sem innerHTML (nomes e URIs vêm de fora: evita injeção de HTML)
function el(tag, props = {}, ...children) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === 'class') node.className = v;
    else if (k === 'onclick') node.addEventListener('click', v);
    else if (v !== undefined && v !== null) node[k] = v;
  }
  for (const c of children) node.append(c);
  return node;
}

function setStatus(text, kind = 'info') {
  const box = $('status');
  box.textContent = text;
  box.className = `status ${kind}`;
}

const ERRORS = {
  InvalidPrice: 'O valor enviado não bate com o preço.',
  SalesClosed: 'Compra e revenda fecham quando o evento começa.',
  SoldOut: 'Ingressos esgotados para este tipo.',
  WalletLimitExceeded: 'Limite de ingressos por carteira atingido.',
  NotTicketOwner: 'Você não é o dono deste ingresso.',
  TicketAlreadyUsed: 'Este ingresso já foi usado.',
  PriceAboveCap: 'Preço acima do teto de revenda.',
  ZeroPrice: 'O preço não pode ser zero.',
  NotListed: 'Este ingresso não está à venda.',
  NothingToClaim: 'Não há saldo para sacar.',
  NothingToWithdraw: 'Não há saldo para sacar.',
  EventNotEnded: 'O saque só libera depois do fim do evento.',
  NotStaff: 'Esta conta não é da portaria.',
  CheckInClosed: 'Fora da janela de check-in.',
  OwnableUnauthorizedAccount: 'Só o produtor pode fazer isso.',
  ERC721NonexistentToken: 'Esse ingresso não existe.',
};

function friendlyError(e) {
  if (e?.code === 'ACTION_REJECTED' || e?.code === 4001) return 'Você recusou a ação na MetaMask.';
  let name = e?.revert?.name;
  if (!name && e?.data) {
    try {
      name = iface.parseError(e.data)?.name;
    } catch (_) {}
  }
  if (name) return ERRORS[name] || `O contrato recusou: ${name}.`;
  return e?.shortMessage || e?.message || String(e);
}

function txLink(hash) {
  return CFG.chainId === 11155111 ? `https://sepolia.etherscan.io/tx/${hash}` : null;
}

// executa uma escrita: pede assinatura, espera confirmar e atualiza a tela
async function send(label, action) {
  if (!writeContract) return setStatus('Conecte a carteira primeiro.', 'error');
  try {
    setStatus(`${label}: confirme na MetaMask...`);
    const tx = await action(writeContract);
    setStatus(`${label}: aguardando confirmação (${short(tx.hash)})...`);
    await tx.wait();
    const link = txLink(tx.hash);
    setStatus(`${label}: confirmado.${link ? ` ${link}` : ''}`, 'ok');
    await sleep(CFG.chainId === 11155111 ? 2000 : 0); // o RPC público pode atrasar 1 bloco
    await refresh();
  } catch (e) {
    setStatus(`${label}: ${friendlyError(e)}`, 'error');
  }
}

// ---------- metadados (IPFS) ----------
function gatewayUrl(ipfsUri) {
  return `${CFG.ipfsGatewayUrl}/ipfs/${ipfsUri.replace('ipfs://', '')}`;
}

async function loadMeta(metadataURI) {
  if (metaCache.has(metadataURI)) return metaCache.get(metadataURI);
  let meta = { name: '', description: '', imageUrl: null };
  try {
    const json = await (await fetch(gatewayUrl(metadataURI))).json();
    meta = {
      name: json.name || '',
      description: json.description || '',
      imageUrl: json.image ? gatewayUrl(json.image) : null,
    };
  } catch (_) {
    // sem gateway local no ar, o ingresso aparece sem imagem
  }
  metaCache.set(metadataURI, meta);
  return meta;
}

function image(meta) {
  return meta.imageUrl
    ? el('img', { src: meta.imageUrl, alt: meta.name || 'Ingresso', class: 'ticket-img' })
    : el('div', { class: 'ticket-img placeholder' }, 'sem imagem (IPFS local fora do ar)');
}

// ---------- leitura do contrato ----------
async function loadState() {
  const [eventName, startTime, endTime, resaleCap, commission, walletLimit, typeCount, totalMinted, owner, block] =
    await Promise.all([
      readContract.eventName(),
      readContract.startTime(),
      readContract.endTime(),
      readContract.resaleCap(),
      readContract.commission(),
      readContract.walletLimit(),
      readContract.typeCount(),
      readContract.totalMinted(),
      readContract.owner(),
      readProvider.getBlock('latest'),
    ]);

  const types = [];
  for (let i = 0n; i < typeCount; i++) {
    const [name, batches, metadataURI] = await readContract.getTicketType(i);
    let price = null;
    let remaining = 0n;
    try {
      const [, p, r] = await readContract.getTicketAvailability(i);
      price = p;
      remaining = r;
    } catch (_) {} // SoldOut
    types.push({ id: i, name, batches, metadataURI, price, remaining, meta: await loadMeta(metadataURI) });
  }

  const tickets = [];
  for (let id = 1n; id <= totalMinted; id++) {
    const [ticketOwner, info, listing, uri] = await Promise.all([
      readContract.ownerOf(id),
      readContract.getTicket(id),
      readContract.listingPrice(id),
      readContract.tokenURI(id),
    ]);
    tickets.push({
      id,
      owner: ticketOwner,
      typeId: info[0],
      faceValue: info[1],
      used: info[2],
      listing,
      meta: await loadMeta(uri),
      typeName: types[Number(info[0])]?.name ?? '',
    });
  }

  let claimable = 0n;
  let isStaff = false;
  let purchased = 0n;
  if (account) {
    [claimable, isStaff, purchased] = await Promise.all([
      readContract.claimable(account),
      readContract.isStaff(account),
      readContract.purchasedCount(account),
    ]);
  }
  const organizerBalance = await readContract.organizerBalance();

  return {
    eventName, startTime, endTime, resaleCap, commission, walletLimit, owner, now: BigInt(block.timestamp),
    types, tickets, claimable, isStaff, purchased, organizerBalance,
  };
}

// ---------- telas ----------
function renderHeader() {
  const s = state;
  $('event-name').textContent = s.eventName;
  const salesOpen = s.now < s.startTime;
  const checkinOpen = s.now >= s.startTime - BigInt(CHECKIN_OPENS_BEFORE) && s.now <= s.endTime;
  const ended = s.now > s.endTime;
  const phase = ended ? 'Encerrado' : salesOpen ? 'Compra e revenda abertas' : 'Evento em andamento';
  $('event-info').textContent =
    `${phase} · início ${fmtDate(s.startTime)} · fim ${fmtDate(s.endTime)} · ` +
    `check-in ${checkinOpen ? 'aberto' : 'fechado'} · limite ${s.walletLimit} por carteira · ` +
    `teto de revenda ${Number(s.resaleCap) / 100}% · comissão ${Number(s.commission) / 100}%`;

  const roles = [];
  if (same(account, s.owner)) roles.push('produtor');
  if (s.isStaff) roles.push('portaria');
  $('wallet').textContent = account ? `${short(account)}${roles.length ? ` (${roles.join(', ')})` : ''}` : '';
  $('btn-connect').textContent = account ? 'Conectado' : 'Conectar carteira';
  $('btn-connect').disabled = !!account;
}

function renderTypes() {
  const box = $('types');
  box.replaceChildren();
  const salesOpen = state.now < state.startTime;
  for (const t of state.types) {
    const soldOut = t.price === null;
    const buy = el('button', {
      textContent: soldOut ? 'Esgotado' : `Comprar por ${eth(t.price)}`,
      disabled: soldOut || !salesOpen || !account,
      onclick: () => send(`Comprar ${t.name}`, (c) => c.buy(t.id, { value: t.price })),
    });
    const batches = t.batches.map((b, i) => `lote ${i + 1}: ${eth(b.ticketPrice)} (${b.ticketsSold}/${b.ticketCount})`);
    box.append(
      el('div', { class: 'item' }, image(t.meta), el('h3', {}, t.name), el('p', { class: 'hint' }, batches.join(' · ')),
        el('p', { class: 'hint' }, soldOut ? '' : `restam ${t.remaining} no lote atual`), buy),
    );
  }
}

function ticketCard(t, extra) {
  const status = t.used ? 'Usado' : t.listing > 0n ? `À venda por ${eth(t.listing)}` : 'Ativo';
  return el('div', { class: `item${t.used ? ' used' : ''}` }, image(t.meta),
    el('h3', {}, `#${t.id} ${t.typeName}`),
    el('p', { class: 'hint' }, `valor de face ${eth(t.faceValue)} · ${status}`),
    ...extra);
}

function renderMyTickets() {
  const box = $('my-tickets');
  box.replaceChildren();
  if (!account) return box.append(el('p', { class: 'hint' }, 'Conecte a carteira para ver seus ingressos.'));
  const mine = state.tickets.filter((t) => same(t.owner, account));
  if (!mine.length) return box.append(el('p', { class: 'hint' }, 'Você ainda não tem ingressos.'));

  const salesOpen = state.now < state.startTime;
  for (const t of mine) {
    const extra = [];
    if (!t.used && salesOpen) {
      const cap = (t.faceValue * state.resaleCap) / TEN_K;
      const input = el('input', { type: 'text', value: ethers.formatEther(cap), title: `teto ${eth(cap)}` });
      extra.push(
        el('div', { class: 'row' }, input, el('span', { class: 'hint' }, 'ETH'),
          el('button', {
            textContent: 'Listar',
            onclick: () => {
              let price;
              try {
                price = ethers.parseEther(input.value.trim());
              } catch (_) {
                return setStatus('Preço inválido.', 'error');
              }
              send(`Listar #${t.id}`, (c) => c.listForResale(t.id, price));
            },
          })),
        el('p', { class: 'hint' }, `teto de revenda: ${eth(cap)}`),
      );
      if (t.listing > 0n) {
        extra.push(el('button', { class: 'btn-secondary', textContent: 'Cancelar listagem',
          onclick: () => send(`Cancelar #${t.id}`, (c) => c.cancelListing(t.id)) }));
      }
    }
    box.append(ticketCard(t, extra));
  }
}

function renderMarket() {
  const box = $('market');
  box.replaceChildren();
  $('claimable').textContent = account ? `Saldo a sacar: ${eth(state.claimable)}` : '';
  $('btn-claim').disabled = !account || state.claimable === 0n;

  const salesOpen = state.now < state.startTime;
  const listed = state.tickets.filter((t) => t.listing > 0n && !t.used);
  if (!listed.length) return box.append(el('p', { class: 'hint' }, 'Nenhum ingresso à venda.'));
  for (const t of listed) {
    const mine = same(t.owner, account);
    const extra = [
      mine
        ? el('p', { class: 'hint' }, 'É seu (cancele em "Meus ingressos").')
        : el('button', {
            textContent: `Comprar por ${eth(t.listing)}`,
            disabled: !account || !salesOpen,
            onclick: () => send(`Comprar #${t.id}`, (c) => c.buyResale(t.id, { value: t.listing })),
          }),
    ];
    box.append(ticketCard(t, extra));
  }
}

function renderRoles() {
  $('section-staff').hidden = !state.isStaff;
  $('section-owner').hidden = !same(account, state.owner);
  $('organizer-balance').textContent = `Saldo do produtor: ${eth(state.organizerBalance)}`;
  $('btn-withdraw').disabled = state.now <= state.endTime || state.organizerBalance === 0n;
}

async function refresh() {
  try {
    state = await loadState();
    renderHeader();
    renderTypes();
    renderMyTickets();
    renderMarket();
    renderRoles();
  } catch (e) {
    setStatus(`Falha ao ler o contrato: ${friendlyError(e)}`, 'error');
  }
}

// ---------- carteira ----------
async function connect() {
  if (!window.ethereum) return setStatus('MetaMask não encontrada. Instale a extensão.', 'error');
  try {
    const browserProvider = new ethers.BrowserProvider(window.ethereum);
    await browserProvider.send('eth_requestAccounts', []);
    signer = await browserProvider.getSigner();
    account = await signer.getAddress();
    writeContract = new ethers.Contract(CFG.contractAddress, CFG.abi, signer);
    await checkNetwork(browserProvider);
    setStatus('Carteira conectada.', 'ok');
    await refresh();
  } catch (e) {
    setStatus(friendlyError(e), 'error');
  }
}

async function checkNetwork(browserProvider) {
  const net = await browserProvider.getNetwork();
  const wrong = Number(net.chainId) !== CFG.chainId;
  $('btn-network').hidden = !wrong;
  if (wrong) setStatus(`A MetaMask está na rede ${net.chainId}. Troque para a rede ${CFG.chainId}.`, 'error');
}

async function switchNetwork() {
  const chainIdHex = `0x${CFG.chainId.toString(16)}`;
  try {
    await window.ethereum.request({ method: 'wallet_switchEthereumChain', params: [{ chainId: chainIdHex }] });
  } catch (e) {
    if (e?.code === 4902) {
      await window.ethereum.request({
        method: 'wallet_addEthereumChain',
        params: [{ chainId: chainIdHex, chainName: `Rede ${CFG.chainId}`, rpcUrls: [CFG.rpcUrl],
          nativeCurrency: { name: 'ETH', symbol: 'ETH', decimals: 18 } }],
      });
    } else {
      setStatus(friendlyError(e), 'error');
    }
  }
}

// ---------- portaria e produtor ----------
function checkinId() {
  const v = $('checkin-id').value.trim();
  return /^\d+$/.test(v) ? BigInt(v) : null;
}

async function lookup() {
  const id = checkinId();
  if (id === null) return ($('checkin-info').textContent = 'Informe um tokenId válido.');
  try {
    const [owner, info] = await Promise.all([readContract.ownerOf(id), readContract.getTicket(id)]);
    $('checkin-info').textContent = `#${id}: dono ${short(owner)} · ${info[2] ? 'já usado' : 'válido'}`;
  } catch (e) {
    $('checkin-info').textContent = friendlyError(e);
  }
}

function staffTarget() {
  const v = $('staff-address').value.trim();
  if (!ethers.isAddress(v)) {
    setStatus('Endereço inválido.', 'error');
    return null;
  }
  return v;
}

$('btn-connect').addEventListener('click', connect);
$('btn-network').addEventListener('click', switchNetwork);
$('btn-claim').addEventListener('click', () => send('Sacar saldo', (c) => c.claim()));
$('btn-withdraw').addEventListener('click', () => send('Saque do produtor', (c) => c.withdrawOrganizer()));
$('btn-lookup').addEventListener('click', lookup);
$('btn-checkin').addEventListener('click', () => {
  const id = checkinId();
  if (id === null) return setStatus('Informe um tokenId válido.', 'error');
  send(`Check-in #${id}`, (c) => c.checkIn(id)).then(lookup);
});
$('btn-staff-add').addEventListener('click', () => {
  const a = staffTarget();
  if (a) send('Autorizar portaria', (c) => c.setStaff(a, true));
});
$('btn-staff-remove').addEventListener('click', () => {
  const a = staffTarget();
  if (a) send('Revogar portaria', (c) => c.setStaff(a, false));
});

if (window.ethereum) {
  window.ethereum.on?.('accountsChanged', () => window.location.reload());
  window.ethereum.on?.('chainChanged', () => window.location.reload());
}

refresh();
