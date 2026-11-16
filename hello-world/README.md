# Aula 1: Hello World Web3 (Hardhat + contrato + frontend + MetaMask)

Projeto mínimo porém **completo**: você sobe uma blockchain local, faz deploy de um contrato, abre uma página web e, pela carteira, lê uma função `pure`, grava um inteiro e lê o estado de volta. O código foi pensado para **aula**, com mensagens de erro amigáveis, checagens de rede e um fluxo opcional para ensinar **EIP-3326 / EIP-3085**.

---

## Objetivo didático

Ao final, o aluno entende (e executa) um **ciclo Web3**:

1. Contrato inteligente na pasta `contracts/`.
2. Compilação e deploy com **Hardhat** na rede **`localhost`** (JSON-RPC em `127.0.0.1:8545`).
3. Frontend estático servido em **`http://localhost:3000`**.
4. **MetaMask** na **chain ID 31337**, conectada ao mesmo nó.
5. Chamada **off-chain** a `getMessage()` (`pure`) via **ethers.js v5**.
6. Transação de escrita `set(uint)` e leitura `get()` (`view`) do estado `storedData`.

---

## Pré-requisitos

| Pré-requisito                                            | O que é / utilidade neste projeto                                                                                                         |
| -------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| **Node.js** (≥ 18)                                       | Runtime JavaScript; necessário para Hardhat, Express, scripts `npm` e `node frontend.js`.                                                 |
| **npm**                                                  | Instala as dependências do `package.json` e executa os scripts (`chain`, `deploy:local`, `frontend`, etc.).                               |
| **`hardhat`** (`devDependency`)                          | Ambiente de desenvolvimento Ethereum: compila Solidity, sobe o nó local (`npm run chain`), executa o deploy (`npm run deploy:local`).     |
| **`@nomicfoundation/hardhat-toolbox`** (`devDependency`) | Conjunto oficial de plugins (Hardhat + ethers v6 nos scripts, testes, etc.) carregado pelo `hardhat.config.js`.                           |
| **`express`** (`dependency`)                             | Servidor HTTP mínimo em `frontend.js`: serve a pasta `frontend/` em `http://localhost:3000` (evita `file://` com MetaMask).              |
| **`browser-sync`** (`devDependency`)                     | Usado em `npm run frontend:dev`: mesma porta 3000 com **reload** ao editar arquivos em `frontend/`.                                       |
| **Dois terminais** (recomendado)                         | Um mantém `npm run chain`; outro roda deploy e/ou `npm run frontend` sem derrubar o nó.                                                   |
| **Navegador** (ex.: Google Chrome)                       | Para abrir o dApp, instalar a MetaMask e, opcionalmente, anexar o debugger (ver `SETUP.md`).                                              |
| **MetaMask** (extensão)                                  | Carteira no navegador: rede Hardhat **31337**, RPC **127.0.0.1:8545**, assinatura de contas e chamadas ao contrato via `window.ethereum`. |

As dependências `npm` são instaladas com `npm install` na pasta deste projeto (exceto Node.js, npm, navegador e MetaMask, que você instala no sistema).

Para **instalação detalhada**, extensões do editor, Chrome em modo debug e passos da MetaMask, veja **`../SETUP.md`** (raiz deste repositório).

### Instalação

Na pasta deste projeto:

```bash
cd hello-world
npm install
```

Se quiser validar o ambiente logo de cara:

```bash
npm run compile
```

---

## Estrutura do repositório

| Caminho                             | Função                                                                                          |
| ----------------------------------- | ----------------------------------------------------------------------------------------------- |
| `contracts/HelloWorld.sol`          | `getMessage()` (`pure`), estado `storedData`, `set(uint)` e `get()` (`view`).                  |
| `scripts/deploy.js`                 | Deploy do `HelloWorld`; imprime o endereço.                                                    |
| `hardhat.config.js`                 | Solidity 0.8.20; redes `hardhat` (in-process) e `localhost` (31337).                           |
| `frontend.js`                       | Servidor **Express** que serve apenas a pasta `frontend/`.                                     |
| `frontend/index.html`               | Página: conectar, ler a mensagem, `set` / `get` do inteiro, mais `vendor/ethers` e `app.js`.   |
| `frontend/app.js`                   | MetaMask, rede, ABI, leituras, escrita e erros tratados. O endereço fica em `CONTRACT_ADDRESS`. |
| `frontend/styles.css`               | Layout simples para projeção em sala.                                                          |
| `frontend/vendor/ethers.umd.min.js` | Bundle **ethers v5 UMD** local (ver decisões abaixo).                                          |

O endereço que a página usa é a constante `CONTRACT_ADDRESS` em `frontend/app.js`. No primeiro deploy de um nó Hardhat recém-iniciado ele costuma ser `0x5FbDB2315678afecb367f032d93F642f64180aa3`, já preenchido no arquivo. Se `npm run deploy:local` imprimir outro endereço, substitua a constante. Existe um `frontend/.env` com a mesma chave, mas o `app.js` não o carrega (`dotenv` está no `package.json` e as chamadas no front estão comentadas).

---

## O que o contrato expõe

```solidity
uint storedData = 0;

function getMessage() public pure returns (string memory);
function set(uint x) public;
function get() public view returns (uint);
```

- **`getMessage()`** não lê nem altera estado. O retorno fixo é `Hello from Blockchain 🚀`.
- **`storedData`** começa em `0`.
- **`set`** grava o inteiro (transação, gasta gas).
- **`get`** devolve o valor gravado (chamada `view`).

---

## Fluxo geral (passo a passo na aula)

```mermaid
flowchart TD
  subgraph prep [Preparação]
    A[npm install] --> B[npm run compile]
  end

  subgraph chain [Blockchain local]
    C[npm run chain<br/>hardhat node :8545] --> D[Manter terminal aberto]
  end

  subgraph deploy [Deploy]
    E[npm run deploy:local] --> F[Conferir endereço impresso]
    F --> G[Se mudou, colar em CONTRACT_ADDRESS<br/>em frontend/app.js]
  end

  subgraph wallet [Carteira]
    H[MetaMask: rede custom<br/>RPC 127.0.0.1:8545<br/>Chain ID 31337] --> I[Opcional: botão EIP-3085<br/>?showHardhatNetwork=1]
  end

  subgraph ui [Interface]
    J[npm run frontend<br/>ou npm run frontend:dev] --> K[http://localhost:3000]
    K --> L[Connect Wallet]
    L --> M[Get Message]
    M --> N[Set e Get do inteiro]
  end

  prep --> chain
  chain --> deploy
  deploy --> wallet
  wallet --> ui
```

### Fluxo interno no navegador (após carregar a página)

```mermaid
sequenceDiagram
  participant U as Aluno
  participant P as Página app.js
  participant M as MetaMask
  participant R as RPC 127.0.0.1:8545

  U->>P: Connect Wallet
  P->>M: eth_requestAccounts
  M-->>P: contas
  P->>M: eth_chainId / getNetwork
  Note over P: normalizeChainId + checagem 31337
  P->>R: eth_getCode CONTRACT_ADDRESS
  alt bytecode vazio
    P-->>U: aviso rede / deploy / endereço
  else contrato presente
    P-->>U: habilita Get Message, Set e Get
    U->>P: Get Message
    P->>R: eth_call getMessage
    R-->>P: string retorno
    P-->>U: exibe mensagem
    U->>P: Set com um inteiro
    alt conta desbloqueada no nó Hardhat
      P->>R: eth_sendTransaction set
    else conta desconhecida no nó
      P->>M: set assinado pela carteira
      Note over P,R: na 31337 o nonce vem do nó
    end
    P->>R: eth_call get
    R-->>P: uint
    P-->>U: valor atualizado
    U->>P: Get
    P->>R: eth_call get
    P-->>U: valor atual
  end
```

Na chain **31337**, `Set` tenta primeiro `eth_sendTransaction` direto no RPC do Hardhat, usando a conta conectada. As contas de teste do `hardhat node` estão desbloqueadas, então o nó aceita a transação sem a fila da MetaMask. Se o nó responder que a conta é desconhecida, o front cai para `contract.set` pela carteira e, ainda na 31337, força o `nonce` lido do nó (`getTransactionCount` em `latest`).

---

## Scripts npm

| Script                 | O que faz                                                                        |
| ---------------------- | -------------------------------------------------------------------------------- |
| `npm run compile`      | Compila os contratos.                                                            |
| `npm run clean`        | Apaga os artefatos de compilação (`hardhat clean`).                              |
| `npm run chain`        | Sobe o nó local (RPC **8545**, chain **31337**).                                 |
| `npm run deploy:local` | Faz deploy em `--network localhost` (precisa do nó rodando).                     |
| `npm run frontend`     | `node frontend.js`: Express na porta **3000**.                                   |
| `npm run frontend:dev` | **Browser-sync** na porta 3000 com **reload** ao editar arquivos em `frontend/`. |

---

## Decisões técnicas (por que o código está assim)

### 1. ethers.js v5 via `frontend/vendor/` (e não só CDN)

Em alguns ambientes (extensões, **SES**/lockdown da MetaMask, bloqueio de CDN), o script do jsDelivr não expõe o global `ethers`, gerando `ReferenceError`. O bundle **UMD v5** versionado em `frontend/vendor/` é servido **na mesma origem** que a página, o que é mais previsível em sala.

O **Hardhat Toolbox** no projeto traz **ethers v6** para scripts Node (`scripts/deploy.js` usa `waitForDeployment` e `getAddress`); o **browser** usa **v5** de propósito (`Web3Provider`, `ethers.Contract`, `StaticJsonRpcProvider`).

### 2. Express em `frontend.js`

Evita abrir o HTML como `file://`, o que pode atrapalhar APIs da extensão e comportamento do navegador. Nome **`frontend.js`** deixa claro que o papel é servir o front, não a lógica on-chain.

### 3. `defaultNetwork: "hardhat"` + rede `localhost`

- **`hardhat`:** rede **efêmera** usada por `compile`, `test` e `hardhat run` **sem** `--network localhost`. Não substitui o `hardhat node`.
- **`localhost`:** aponta para o processo **`npx hardhat node`**; é o que o deploy da aula e a MetaMask usam.

**Nota:** Se existir **`HARDHAT_NETWORK=localhost`** no shell **sem** o nó ligado, comandos podem falhar até você remover a variável ou subir o nó.

### 4. `unicode"..."` no Solidity

Strings com emoji precisam do literal **`unicode"..."`** em Solidity 0.8+ para compilar. `getMessage()` usa isso. `storedData`, `set` e `get` são o exemplo mínimo de estado mutável ao lado da função `pure`.

### 5. Checagens no `app.js`

- **`normalizeChainId`:** `provider.getNetwork()` com MetaMask pode devolver `chainId` como `number`, `bigint`, hex ou `BigNumber`; normalizar evita `toNumber is not a function`.
- **`getCode` após conectar:** se não houver bytecode naquela rede, **Get Message**, **Set** e **Get** ficam desabilitados e a mensagem orienta chain / deploy.
- **`friendlyWalletError` / `friendlyCallError` / `friendlyTxError`:** códigos como **4001** (usuário recusou), **CALL_EXCEPTION** vazio e **nonce too high** ganham texto em **português** para a aula.
- **`set` só aceita inteiros não negativos** (`/^\d+$/`). Campo vazio ou com sinal/decimal é recusado antes de montar a transação.

### 6. Feature flag `?showHardhatNetwork=1`

A seção "Adicionar ou mudar para Hardhat local" fica **oculta** por padrão. Com o query param (valores aceitos: `1`, `true`, `yes`, `on`), o professor mostra o **segundo caminho**: pedido de rede pelo site (**`wallet_switchEthereumChain`** / **`wallet_addEthereumChain`**), sem substituir o cadastro manual na MetaMask.

### 7. Provedor injetável (`getInjectableProvider`)

Com **várias carteiras**, `window.ethereum` pode expor **`providers[]`**; a função prioriza MetaMask quando existir.

### 8. `set` na chain 31337 não depende só da fila da MetaMask

A MetaMask soma o nonce das transações que já viu na chain 31337. Reiniciar `hardhat node` zera a cadeia, mas a extensão continua no nonce antigo e a próxima transação assinada por ela responde **"Nonce too high"** (o nó com automining não enfileira esse nonce).

Por isso, com a carteira na 31337, `sendSetViaHardhatNode` estima o gas e envia `eth_sendTransaction` num `StaticJsonRpcProvider` apontando para `http://127.0.0.1:8545`. O nonce usado é o da cadeia. Se a conta conectada não for uma das contas desbloqueadas do Hardhat (`unknown account`), `sendSetViaWallet` assina pela MetaMask e ainda assim informa o nonce lido do nó.

---

## Troubleshooting rápido

| Sintoma                         | O que verificar                                                                                                                                       |
| ------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ethers is not defined`         | `vendor/ethers.umd.min.js` com status 200; servir via `npm run frontend`.                                                                             |
| `CALL_EXCEPTION` / sem bytecode | MetaMask na **31337**, mesmo **nó** que recebeu o deploy; após **reiniciar** `hardhat node`, rodar **deploy de novo** e atualizar `CONTRACT_ADDRESS`. |
| `Nonce too high` no **Set**     | MetaMask guardou nonce de uma sessão anterior. Na extensão: **Configurações → Avançado → Limpar dados de atividade e nonce**, depois **Set** de novo. O caminho direto no RPC do Hardhat evita isso para as contas de teste desbloqueadas. |
| Conta importada não é do nó     | `eth_sendTransaction` no Hardhat só aceita contas desbloqueadas. O front cai para a assinatura da MetaMask. Use uma conta do `hardhat node` ou importe a chave privada que o terminal do nó imprimiu. |
| Porta 8545 em uso               | Outro `hardhat node` ou processo; encerre ou mude a porta (exige alinhar MetaMask e `hardhat.config.js`).                                             |

---

## Próximos passos naturais da disciplina

- Emitir **eventos** e ouvir no front.
- Exibir **gas** e o recibo da transação na interface (hoje o `Set` estima o gas, mostra o hash por um instante e em seguida só o valor lido com `get()`).
- Deploy em **testnet** (ex.: Sepolia).

---

## Licença / uso

Material de aula; livre para uso e distribuição.
