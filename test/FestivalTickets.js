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

    // TODO: SalesAlreadyStarted só é testável depois que o buy() existir.
  });
});
