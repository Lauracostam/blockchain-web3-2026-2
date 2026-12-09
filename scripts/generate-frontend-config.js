/**
 * Le o .env e o artifact do Hardhat e grava frontend/config.js.
 * O browser recebe ABI, endereco, chain ID, RPC local e gateway IPFS.
 */
const fs = require('fs');
const path = require('path');
const dotenv = require('dotenv');

const rootDir = path.join(__dirname, '..');
const envPath = path.join(rootDir, '.env');
const artifactPath = path.join(
  rootDir,
  'artifacts',
  'contracts',
  'FestivalTickets.sol',
  'FestivalTickets.json',
);
const outPath = path.join(rootDir, 'frontend', 'config.js');

function readEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return {};
  return dotenv.parse(fs.readFileSync(filePath, 'utf8'));
}

const env = readEnvFile(envPath);
const parsedChainId = Number.parseInt(String(env.HARDHAT_LOCAL_CHAIN_ID ?? '31337').trim(), 10);

let abi = [];
if (fs.existsSync(artifactPath)) {
  const artifact = JSON.parse(fs.readFileSync(artifactPath, 'utf8'));
  abi = artifact.abi || [];
} else {
  console.warn('Aviso: artifact ausente. Rode npm run compile ou npm run deploy:local.');
}

const config = {
  contractAddress: (env.CONTRACT_ADDRESS ?? '').trim(),
  chainId: Number.isFinite(parsedChainId) ? parsedChainId : 31337,
  rpcUrl: (env.LOCAL_RPC_URL ?? 'http://127.0.0.1:8545').trim(),
  ipfsGatewayUrl: (env.IPFS_GATEWAY_URL ?? 'http://127.0.0.1:8080').trim(),
  abi,
};

if (!config.contractAddress) {
  console.warn('Aviso: CONTRACT_ADDRESS vazio. Rode npm run deploy:local com o no no ar.');
}

const body =
  '/* Gerado a partir do .env e do artifact. Nao edite; use npm run deploy:local */\n' +
  `window.APP_CONFIG = ${JSON.stringify(config, null, 2)};\n`;

fs.writeFileSync(outPath, body, 'utf8');
console.log('frontend/config.js atualizado:', outPath);
if (config.contractAddress) {
  console.log('  contractAddress =', config.contractAddress);
}
console.log('  chainId =', config.chainId);
console.log('  rpcUrl =', config.rpcUrl);
console.log('  ipfsGatewayUrl =', config.ipfsGatewayUrl);
console.log('  abi entries =', abi.length);
