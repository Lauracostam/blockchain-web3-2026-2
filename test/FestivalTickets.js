const { expect } = require('chai');
const { ethers } = require('hardhat');
const { time } = require('@nomicfoundation/hardhat-network-helpers');

describe('FestivalTickets', function () {
  async function deploy(start, end) {
    const Factory = await ethers.getContractFactory('FestivalTickets');
    return Factory.deploy('Festival Teste', start, end, 12000, 1000, 4);
  }

  it('grava os parâmetros do evento no deploy', async function () {
    const now = await time.latest();
    const start = now + 3600;
    const end = now + 7200;

    const festival = await deploy(start, end);

    expect(await festival.eventName()).to.equal('Festival Teste');
    expect(await festival.startTime()).to.equal(BigInt(start));
    expect(await festival.endTime()).to.equal(BigInt(end));
    expect(await festival.resaleCap()).to.equal(12000n);
    expect(await festival.commission()).to.equal(1000n);
    expect(await festival.walletLimit()).to.equal(4n);
  });

  it('reverte se o início não for antes do fim', async function () {
    const now = await time.latest();
    const start = now + 7200;
    const end = now + 3600;
    const Factory = await ethers.getContractFactory('FestivalTickets');
    await expect(deploy(start, end)).to.be.revertedWithCustomError(Factory, 'InvalidTimeRange');
  });

  describe('addTicketType', function () {
    const price1 = ethers.parseEther('0.1');
    const price2 = ethers.parseEther('0.2');

    async function deployValid() {
      const now = await time.latest();
      return deploy(now + 3600, now + 7200);
    }

    it('cria um tipo de ingresso com lotes', async function () {
      const festival = await deployValid();

      await expect(festival.addTicketType('Pista', [price1, price2], [100, 50]))
        .to.emit(festival, 'TicketTypeAdded')
        .withArgs(0, 'Pista');

      expect(await festival.typeCount()).to.equal(1n);
    });

    it('devolve o typeId do tipo criado', async function () {
      const festival = await deployValid();

      expect(await festival.addTicketType.staticCall('Pista', [price1], [100])).to.equal(0n);
      await festival.addTicketType('Pista', [price1], [100]);
      expect(await festival.addTicketType.staticCall('Camarote', [price1], [10])).to.equal(1n);
    });

    it('reverte se os arrays tiverem tamanhos diferentes', async function () {
      const festival = await deployValid();

      await expect(
        festival.addTicketType('Pista', [price1, price2], [100]),
      ).to.be.revertedWithCustomError(festival, 'ArrayLengthMismatch');
    });

    it('reverte se não houver lotes', async function () {
      const festival = await deployValid();

      await expect(festival.addTicketType('Pista', [], [])).to.be.revertedWithCustomError(
        festival,
        'NoBatches',
      );
    });

    it('reverte se o preço for zero', async function () {
      const festival = await deployValid();

      await expect(festival.addTicketType('Pista', [0], [100])).to.be.revertedWithCustomError(
        festival,
        'ZeroPrice',
      );
    });

    it('reverte se a quantidade for zero', async function () {
      const festival = await deployValid();

      await expect(festival.addTicketType('Pista', [price1], [0])).to.be.revertedWithCustomError(
        festival,
        'ZeroQuantity',
      );
    });

    it('reverte se os preços não forem crescentes', async function () {
      const festival = await deployValid();

      await expect(
        festival.addTicketType('Pista', [price2, price1], [100, 50]),
      ).to.be.revertedWithCustomError(festival, 'PricesNotIncreasing');
      await expect(
        festival.addTicketType('Pista', [price1, price1], [100, 50]),
      ).to.be.revertedWithCustomError(festival, 'PricesNotIncreasing');
    });

    it('reverte se quem chama não for o dono', async function () {
      const festival = await deployValid();
      const [, outraConta] = await ethers.getSigners();

      await expect(
        festival.connect(outraConta).addTicketType('Pista', [price1], [100]),
      ).to.be.revertedWithCustomError(festival, 'OwnableUnauthorizedAccount');
    });

    // O SalesAlreadyStarted é testado no describe do buy.
  });

  describe('getTicketAvailability', function () {
    const price1 = ethers.parseEther('0.1');
    const price2 = ethers.parseEther('0.2');
    const price3 = ethers.parseEther('0.5');

    async function deployValid() {
      const now = await time.latest();
      return deploy(now + 3600, now + 7200);
    }

    it('devolve o primeiro lote do tipo', async function () {
      const festival = await deployValid();
      await festival.addTicketType('Pista', [price1, price2], [100, 50]);

      const [batchIndex, price, remaining] = await festival.getTicketAvailability(0);

      expect(batchIndex).to.equal(0n);
      expect(price).to.equal(price1);
      expect(remaining).to.equal(100n);
    });

    it('reverte se o tipo não existir', async function () {
      const festival = await deployValid();
      await festival.addTicketType('Pista', [price1], [100]);

      await expect(festival.getTicketAvailability(1)).to.be.revertedWithCustomError(
        festival,
        'InvalidTicketType',
      );
    });

    it('respeita o typeId: cada tipo devolve o seu próprio lote', async function () {
      const festival = await deployValid();
      await festival.addTicketType('Pista', [price1, price2], [100, 50]);
      await festival.addTicketType('Camarote', [price3], [10]);

      const [pistaIndex, pistaPrice, pistaRemaining] = await festival.getTicketAvailability(0);
      const [camaroteIndex, camarotePrice, camaroteRemaining] =
        await festival.getTicketAvailability(1);

      expect(pistaIndex).to.equal(0n);
      expect(pistaPrice).to.equal(price1);
      expect(pistaRemaining).to.equal(100n);
      expect(camaroteIndex).to.equal(0n);
      expect(camarotePrice).to.equal(price3);
      expect(camaroteRemaining).to.equal(10n);
    });

    // A passagem para o lote 1 e o SoldOut são testados no describe do buy.
  });

  describe('buy', function () {
    const price1 = ethers.parseEther('0.1');
    const price2 = ethers.parseEther('0.2');

    // Tipo "Pista": 2 lotes de 2 ingressos (0.1 ETH e 0.2 ETH). walletLimit = 4.
    async function deployWithType() {
      const now = await time.latest();
      const festival = await deploy(now + 3600, now + 7200);
      await festival.addTicketType('Pista', [price1, price2], [2, 2]);
      const [, buyer, other] = await ethers.getSigners();
      return { festival, buyer, other };
    }

    it('vende o ingresso, minta o token 1 e retém o valor no contrato', async function () {
      const { festival, buyer } = await deployWithType();

      await expect(festival.connect(buyer).buy(0, { value: price1 }))
        .to.emit(festival, 'TicketPurchased')
        .withArgs(buyer.address, 1, 0, 0, price1);

      expect(await festival.ownerOf(1)).to.equal(buyer.address);
      expect(await festival.totalMinted()).to.equal(1n);
      expect(await festival.purchasedCount(buyer.address)).to.equal(1n);
      expect(await ethers.provider.getBalance(await festival.getAddress())).to.equal(price1);
    });

    it('passa ao lote 2, mais caro, quando o lote 1 esgota', async function () {
      const { festival, buyer } = await deployWithType();

      await festival.connect(buyer).buy(0, { value: price1 });
      await festival.connect(buyer).buy(0, { value: price1 });

      const [batchIndex, price, remaining] = await festival.getTicketAvailability(0);
      expect(batchIndex).to.equal(1n);
      expect(price).to.equal(price2);
      expect(remaining).to.equal(2n);

      await expect(
        festival.connect(buyer).buy(0, { value: price1 }),
      ).to.be.revertedWithCustomError(festival, 'InvalidPrice');
      await festival.connect(buyer).buy(0, { value: price2 });
      expect(await festival.ownerOf(3)).to.equal(buyer.address);
    });

    it('reverte com SoldOut quando todos os lotes esgotam', async function () {
      const { festival, buyer, other } = await deployWithType();
      await festival.connect(buyer).buy(0, { value: price1 });
      await festival.connect(buyer).buy(0, { value: price1 });
      await festival.connect(other).buy(0, { value: price2 });
      await festival.connect(other).buy(0, { value: price2 });

      await expect(
        festival.connect(buyer).buy(0, { value: price2 }),
      ).to.be.revertedWithCustomError(festival, 'SoldOut');
    });

    it('reverte se o valor enviado for menor ou maior que o preço', async function () {
      const { festival, buyer } = await deployWithType();

      await expect(
        festival.connect(buyer).buy(0, { value: price1 - 1n }),
      ).to.be.revertedWithCustomError(festival, 'InvalidPrice');
      await expect(
        festival.connect(buyer).buy(0, { value: price1 + 1n }),
      ).to.be.revertedWithCustomError(festival, 'InvalidPrice');
    });

    it('reverte se o tipo não existir', async function () {
      const { festival, buyer } = await deployWithType();

      await expect(
        festival.connect(buyer).buy(5, { value: price1 }),
      ).to.be.revertedWithCustomError(festival, 'InvalidTicketType');
    });

    it('reverte quando a carteira atinge o limite de compras', async function () {
      const now = await time.latest();
      const festival = await deploy(now + 3600, now + 7200); // walletLimit = 4
      await festival.addTicketType('Pista', [price1], [10]);
      const [, buyer, other] = await ethers.getSigners();

      for (let i = 0; i < 4; i++) {
        await festival.connect(buyer).buy(0, { value: price1 });
      }

      await expect(
        festival.connect(buyer).buy(0, { value: price1 }),
      ).to.be.revertedWithCustomError(festival, 'WalletLimitExceeded');
      // outra carteira não é afetada
      await festival.connect(other).buy(0, { value: price1 });
      expect(await festival.ownerOf(5)).to.equal(other.address);
    });

    it('reverte com SalesClosed quando o evento já começou', async function () {
      const { festival, buyer } = await deployWithType();
      await time.increaseTo(await festival.startTime());

      await expect(
        festival.connect(buyer).buy(0, { value: price1 }),
      ).to.be.revertedWithCustomError(festival, 'SalesClosed');
    });

    it('bloqueia addTicketType depois da primeira venda', async function () {
      const { festival, buyer } = await deployWithType();
      await festival.connect(buyer).buy(0, { value: price1 });

      await expect(
        festival.addTicketType('Camarote', [price1], [5]),
      ).to.be.revertedWithCustomError(festival, 'SalesAlreadyStarted');
    });
  });
});
