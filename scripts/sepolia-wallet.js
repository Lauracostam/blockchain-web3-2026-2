/**
 * Apoio para o deploy na Sepolia.
 *   node scripts/sepolia-wallet.js new   cria uma carteira nova, so de testes (mostra a chave UMA vez)
 *   node scripts/sepolia-wallet.js       confere rede, endereco e saldo lidos do .env (nunca mostra a chave)
 */
require('dotenv').config();
const { ethers } = require('ethers');

const SEPOLIA_CHAIN_ID = 11155111n;

async function main() {
  if (process.argv[2] === 'new') {
    const wallet = ethers.Wallet.createRandom();
    console.log('Endereco:      ', wallet.address);
    console.log('Chave privada: ', wallet.privateKey);
    console.log('\nCole a chave em DEPLOYER_PRIVATE_KEY no .env. Nao envie a ninguem e nao commite.');
    return;
  }

  const { SEPOLIA_RPC_URL, DEPLOYER_PRIVATE_KEY } = process.env;
  if (!SEPOLIA_RPC_URL || !DEPLOYER_PRIVATE_KEY) {
    console.log('Preencha SEPOLIA_RPC_URL e DEPLOYER_PRIVATE_KEY no .env.');
    return;
  }

  const provider = new ethers.JsonRpcProvider(SEPOLIA_RPC_URL);
  const wallet = new ethers.Wallet(DEPLOYER_PRIVATE_KEY);
  const { chainId } = await provider.getNetwork();
  const balance = await provider.getBalance(wallet.address);

  console.log('Chain ID:', chainId.toString(), chainId === SEPOLIA_CHAIN_ID ? '(Sepolia, ok)' : '(ATENCAO: nao e a Sepolia, 11155111)');
  console.log('Endereco:', wallet.address);
  console.log('Saldo:   ', ethers.formatEther(balance), 'ETH');
}

main().catch((error) => {
  console.error('Falhou:', error.shortMessage || error.message);
  process.exitCode = 1;
});
