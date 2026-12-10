# Festival Tickets — ingressos NFT (ERC-721)

Plataforma de venda de ingressos como NFTs para um festival, feita para a disciplina **Blockchain e Web 3.0**. O produtor cria tipos de ingresso com lotes de preço crescente; o público compra, revende num marketplace com teto de preço e comissão, e a portaria valida a entrada com check-in. O deploy é feito na rede de teste **Sepolia**.

## Tecnologias

| Peça | Versão |
|---|---|
| Solidity | 0.8.28 (`evmVersion: cancun`) |
| Hardhat | 2.29.1 (com `hardhat-toolbox`) |
| OpenZeppelin Contracts | 5.6.1 |
| ethers (scripts e front) | 6.x |
| Node.js | 22 |
| IPFS | Kubo 0.43.1 (Docker) |
| Carteira | MetaMask |

## Estrutura

| Caminho | O que é |
|---|---|
| `contracts/FestivalTickets.sol` | O contrato (ERC-721 + regras do evento) |
| `contracts/mocks/ReentrancyAttacker.sol` | Contrato atacante, só para o teste de reentrância |
| `test/FestivalTickets.js` | 76 testes (Mocha/Chai) |
| `scripts/deploy.js` | Deploy do evento demo (rede local ou Sepolia) |
| `scripts/sepolia-wallet.js` | Cria uma carteira de testes e confere rede e saldo |
| `scripts/generate-frontend-config.js` | Gera `frontend/config.js` (endereço, rede, ABI) |
| `server.js` | Serve o front e publica imagens no IPFS (`/api/prepare`) |
| `frontend/` | Front (HTML + JS puro + ethers v6) |
| `docker-compose.yml` | Nó IPFS (Kubo) local |

`contracts/HelloWorld.sol`, `frontend.js` e a pasta `hello-world/` são sobras da aula inicial e não fazem parte do projeto.

## Como rodar

### 1. Instalar e configurar

```bash
npm install
cp .env.example .env     # no Windows: copie o arquivo e renomeie para .env
```

O `.env` nunca vai para o Git. Edite-o sempre num editor (no PowerShell, `echo >>` grava em UTF-16 e quebra o arquivo).

### 2. Testes

```bash
npx hardhat test
```

Medição de gás:

```bash
REPORT_GAS=true npx hardhat test       # PowerShell: $env:REPORT_GAS="true"; npx hardhat test
```

### 3. Imagens dos ingressos (IPFS)

```bash
npm run ipfs:up          # sobe o Kubo (Docker Desktop precisa estar aberto)
npm run frontend         # gera o config e abre o servidor em http://127.0.0.1:3000
```

Publique cada imagem enviando `POST /api/prepare` com os campos `name`, `description` e `image` (PNG ou JPEG, até 5 MB). A resposta traz o `metadataUri` (`ipfs://...`). Cole os valores no `.env`:

```
PISTA_METADATA_URI=ipfs://...
GRAMADO_METADATA_URI=ipfs://...
```

### 4. Deploy na Sepolia

Pré-requisitos no `.env`:

| Variável | De onde vem |
|---|---|
| `SEPOLIA_RPC_URL` | App na Alchemy (Ethereum / Sepolia), URL HTTPS |
| `DEPLOYER_PRIVATE_KEY` | Carteira só de testes: `node scripts/sepolia-wallet.js new` |
| `PISTA_METADATA_URI`, `GRAMADO_METADATA_URI` | Passo 3 (precisam começar com `ipfs://`) |
| `STAFF_ADDRESS` (opcional) | Portaria; vazio = o próprio produtor |
| `EVENT_START_IN_MINUTES`, `EVENT_DURATION_MINUTES` | Quando o evento começa e quanto dura |

A carteira precisa de SepoliaETH (faucet). Nunca use as chaves públicas do Hardhat na Sepolia.

```bash
node scripts/sepolia-wallet.js                          # confere rede, endereço e saldo
npx hardhat run scripts/deploy.js --network sepolia     # implanta e grava o .env + frontend/config.js
```

O tempo é **real**: na Sepolia não dá para adiantar o relógio. O deploy imprime a linha do tempo do evento.

### 5. Usar o front

Com o `npm run frontend` rodando, abra `http://127.0.0.1:3000`, conecte a MetaMask na rede Sepolia e use as áreas: comprar, meus ingressos, marketplace, portaria (só para quem é staff) e painel do produtor (só para o dono).

Para uma rede local, em vez da Sepolia: `npm run chain` (um terminal) e `npm run deploy:local` (outro).

## Regras do contrato

- **Lotes:** cada tipo tem lotes com preço crescente; o lote atual é o primeiro com ingressos disponíveis.
- **Limite por carteira:** 4 ingressos (vale para compra, transferência e revenda).
- **Compra:** preço exato, só até o início do evento.
- **Revenda:** até 120% do valor de face, só até o início; comissão de 10% para o produtor; o vendedor recebe por `claim` (pull payment).
- **Transferência direta:** livre (decisão do grupo), exceto ingresso já usado.
- **Check-in:** só a portaria, de 6 h antes do início até o fim do evento, uma vez por ingresso.
- **Saque do produtor:** só depois do fim do evento.

| Função | Quem chama |
|---|---|
| `addTicketType` | produtor, antes da primeira venda |
| `buy` | qualquer um |
| `listForResale`, `cancelListing` | dono do ingresso |
| `buyResale` | qualquer um |
| `claim` | vendedor com saldo |
| `setStaff` | produtor |
| `checkIn` | portaria |
| `withdrawOrganizer` | produtor, depois do evento |
| `tokenURI`, `getTicket`, `getTicketType`, `getTicketAvailability` | leitura |

## Gás (rede Hardhat, otimizador desligado)

Média das chamadas nos testes (os valores variam com o estado: primeira escrita num slot custa mais).

| Operação | Gás (média) |
|---|---|
| Deploy do `FestivalTickets` | 4.088.989 |
| `addTicketType` | 177.075 |
| `buy` | 175.459 |
| `listForResale` | 52.788 |
| `cancelListing` | 25.605 |
| `buyResale` | 88.684 |
| `claim` | 30.369 |
| `transferFrom` | 51.622 |
| `setStaff` | 46.805 |
| `checkIn` | 52.530 |
| `withdrawOrganizer` | 32.500 |

## Limitações conhecidas

- **Revenda por fora:** teto e comissão só valem dentro do nosso marketplace; como a transferência direta é livre, duas pessoas podem combinar outro preço.
- **Várias carteiras (Sybil):** o limite por carteira não impede uma pessoa de usar várias.
- **IPFS local:** o nó Kubo roda na máquina; marketplaces públicos não enxergam as imagens, e se o nó cair o CID continua existindo, mas ninguém entrega o arquivo.
- **Imagem estática:** é uma por tipo e não muda quando o ingresso é usado.
- **Sem cancelamento e reembolso:** o dinheiro das vendas só sai depois do fim do evento.
- **Teste de reentrância:** só o `claim` tem; o `withdrawOrganizer` usa o mesmo padrão, mas sem teste próprio.
- **Tempo real na Sepolia:** a demonstração depende do relógio; por isso o evento demo é curto.

## Segurança

- Nunca commite o `.env`. Ele guarda a chave da carteira de testes e a chave do RPC.
- Use uma carteira só para testes, com ETH de faucet.
- As funções que enviam ETH (`claim`, `withdrawOrganizer`) zeram o saldo antes de enviar.
