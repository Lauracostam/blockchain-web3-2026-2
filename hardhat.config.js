require('dotenv').config();
require('@nomicfoundation/hardhat-toolbox');

// Sepolia: URL do RPC e chave de uma carteira SÓ de testes, lidas do .env (nunca commitar o .env).
const sepoliaAccounts = process.env.DEPLOYER_PRIVATE_KEY ? [process.env.DEPLOYER_PRIVATE_KEY] : [];

/** @type import('hardhat/config').HardhatUserConfig */
module.exports = {
  solidity: {
    version: '0.8.28',
    settings: { evmVersion: 'cancun' },
  },
  // Medição de gás: REPORT_GAS=true npx hardhat test test/FestivalTickets.js
  gasReporter: { enabled: process.env.REPORT_GAS === 'true' },
  defaultNetwork: 'hardhat',
  networks: {
    hardhat: {},
    localhost: {
      url: 'http://127.0.0.1:8545',
      chainId: 31337,
    },
    sepolia: {
      url: process.env.SEPOLIA_RPC_URL || '',
      chainId: 11155111,
      accounts: sepoliaAccounts,
    },
  },
};
