/**
 * Implanta o FestivalTickets e cria o evento demo (2 tipos x 2 lotes).
 * Serve para a rede local e para a Sepolia:
 *   npm run deploy:local                                   (nó do `npm run chain` no ar)
 *   npx hardhat run scripts/deploy.js --network sepolia    (precisa de SEPOLIA_RPC_URL e DEPLOYER_PRIVATE_KEY no .env)
 * No fim grava o endereço e a rede no .env e gera frontend/config.js.
 */
const path = require('path');
const { execSync } = require('child_process');
const { updateEnvVar } = require('./lib/env-file');

// Parâmetros do evento. O tempo é real: na Sepolia não dá para avançar o relógio.
const EVENT_NAME = process.env.EVENT_NAME || 'Festival Demo';
const START_IN_MINUTES = Number(process.env.EVENT_START_IN_MINUTES || 60);
const DURATION_MINUTES = Number(process.env.EVENT_DURATION_MINUTES || 120);
const RESALE_CAP_BPS = 12000; // 120% do valor de face
const COMMISSION_BPS = 1000; // 10% da revenda
const WALLET_LIMIT = 4;

// Valores pequenos de propósito: o ETH da Sepolia vem de faucet.
const TYPES = [
  {
    name: 'Pista',
    uriVar: 'PISTA_METADATA_URI',
    prices: ['0.001', '0.002'],
    quantities: [2, 3],
  },
  {
    name: 'Gramado',
    uriVar: 'GRAMADO_METADATA_URI',
    prices: ['0.0005', '0.001'],
    quantities: [2, 3],
  },
];

async function main() {
  const [deployer] = await ethers.getSigners();
  if (!deployer) {
    throw new Error(
      'Nenhum signer disponivel. Na rede local, inicie o no com npm run chain. Na Sepolia, defina DEPLOYER_PRIVATE_KEY no .env.',
    );
  }

  for (const type of TYPES) {
    if (!process.env[type.uriVar]) {
      throw new Error(`${type.uriVar} vazio no .env. Publique a imagem em /api/prepare e cole o metadataUri.`);
    }
    if (!process.env[type.uriVar].startsWith('ipfs://')) {
      throw new Error(`${type.uriVar} deve começar com ipfs:// (o contrato recusa outro formato).`);
    }
  }

  const chainId = Number((await ethers.provider.getNetwork()).chainId);
  const balance = await ethers.provider.getBalance(deployer.address);
  console.log('Rede:', network.name, `(chainId ${chainId})`);
  console.log('Produtor (deployer):', deployer.address);
  console.log('Saldo:', ethers.formatEther(balance), 'ETH');
  if (balance === 0n) {
    throw new Error('Saldo zero. Na Sepolia, peça ETH de teste num faucet para este endereço.');
  }

  const now = Math.floor(Date.now() / 1000);
  const startTime = now + START_IN_MINUTES * 60;
  const endTime = startTime + DURATION_MINUTES * 60;

  const factory = await ethers.getContractFactory('FestivalTickets');
  const festival = await factory
    .connect(deployer)
    .deploy(EVENT_NAME, startTime, endTime, RESALE_CAP_BPS, COMMISSION_BPS, WALLET_LIMIT);
  await festival.waitForDeployment();
  const address = await festival.getAddress();
  console.log('FestivalTickets:', address);

  for (const type of TYPES) {
    const prices = type.prices.map((price) => ethers.parseEther(price));
    const tx = await festival.addTicketType(type.name, process.env[type.uriVar], prices, type.quantities);
    await tx.wait();
    console.log(`Tipo criado: ${type.name} | preços ${type.prices.join(', ')} ETH | lotes ${type.quantities.join(', ')}`);
  }

  // Portaria: STAFF_ADDRESS do .env; se vazio, o próprio produtor faz o check-in na demo.
  const staffAddress = process.env.STAFF_ADDRESS || deployer.address;
  await (await festival.setStaff(staffAddress, true)).wait();
  console.log('Portaria autorizada:', staffAddress);

  // O front lê estas variáveis (via generate-config) para saber em qual rede falar.
  updateEnvVar('CONTRACT_ADDRESS', address);
  updateEnvVar('HARDHAT_LOCAL_CHAIN_ID', String(chainId));
  updateEnvVar(
    'LOCAL_RPC_URL',
    network.name === 'sepolia' ? process.env.SEPOLIA_RPC_URL : process.env.LOCAL_RPC_URL || 'http://127.0.0.1:8545',
  );
  updateEnvVar('IPFS_API_URL', process.env.IPFS_API_URL || 'http://127.0.0.1:5001');
  updateEnvVar('IPFS_GATEWAY_URL', process.env.IPFS_GATEWAY_URL || 'http://127.0.0.1:8080');
  console.log('.env atualizado (CONTRACT_ADDRESS, rede e RPC)');

  execSync('npm run generate-config', {
    cwd: path.join(__dirname, '..'),
    stdio: 'inherit',
  });

  const fmt = (seconds) => new Date(seconds * 1000).toLocaleString('pt-BR');
  console.log('\nLinha do tempo do evento demo:');
  console.log('  compra e revenda abertas até:', fmt(startTime));
  console.log('  check-in a partir de:        ', fmt(startTime - 6 * 3600), '(6h antes do início)');
  console.log('  evento termina em:           ', fmt(endTime), '(saque do produtor depois disso)');
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
