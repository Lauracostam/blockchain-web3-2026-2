const { expect } = require('chai');
const { ethers } = require('hardhat');
const { time } = require('@nomicfoundation/hardhat-network-helpers');

const URI = 'ipfs://bafyTesteDoTipo';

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

      await expect(festival.addTicketType('Pista', URI, [price1, price2], [100, 50]))
        .to.emit(festival, 'TicketTypeAdded')
        .withArgs(0, 'Pista');

      expect(await festival.typeCount()).to.equal(1n);
    });

    it('devolve o typeId do tipo criado', async function () {
      const festival = await deployValid();

      expect(await festival.addTicketType.staticCall('Pista', URI, [price1], [100])).to.equal(0n);
      await festival.addTicketType('Pista', URI, [price1], [100]);
      expect(await festival.addTicketType.staticCall('Camarote', URI, [price1], [10])).to.equal(1n);
    });

    it('reverte se os arrays tiverem tamanhos diferentes', async function () {
      const festival = await deployValid();

      await expect(
        festival.addTicketType('Pista', URI, [price1, price2], [100]),
      ).to.be.revertedWithCustomError(festival, 'ArrayLengthMismatch');
    });

    it('reverte se não houver lotes', async function () {
      const festival = await deployValid();

      await expect(festival.addTicketType('Pista', URI, [], [])).to.be.revertedWithCustomError(
        festival,
        'NoBatches',
      );
    });

    it('reverte se o preço for zero', async function () {
      const festival = await deployValid();

      await expect(festival.addTicketType('Pista', URI, [0], [100])).to.be.revertedWithCustomError(
        festival,
        'ZeroPrice',
      );
    });

    it('reverte se a quantidade for zero', async function () {
      const festival = await deployValid();

      await expect(festival.addTicketType('Pista', URI, [price1], [0])).to.be.revertedWithCustomError(
        festival,
        'ZeroQuantity',
      );
    });

    it('reverte se os preços não forem crescentes', async function () {
      const festival = await deployValid();

      await expect(
        festival.addTicketType('Pista', URI, [price2, price1], [100, 50]),
      ).to.be.revertedWithCustomError(festival, 'PricesNotIncreasing');
      await expect(
        festival.addTicketType('Pista', URI, [price1, price1], [100, 50]),
      ).to.be.revertedWithCustomError(festival, 'PricesNotIncreasing');
    });

    it('reverte se quem chama não for o dono', async function () {
      const festival = await deployValid();
      const [, outraConta] = await ethers.getSigners();

      await expect(
        festival.connect(outraConta).addTicketType('Pista', URI, [price1], [100]),
      ).to.be.revertedWithCustomError(festival, 'OwnableUnauthorizedAccount');
    });

    it('grava o URI dos metadados do tipo', async function () {
      const festival = await deployValid();
      await festival.addTicketType('Pista', URI, [price1], [100]);

      const [, , metadataURI] = await festival.getTicketType(0);

      expect(metadataURI).to.equal(URI);
    });

    it('reverte se o URI dos metadados for vazio', async function () {
      const festival = await deployValid();

      await expect(
        festival.addTicketType('Pista', '', [price1], [100]),
      ).to.be.revertedWithCustomError(festival, 'EmptyMetadataURI');
    });

    it('reverte se o URI não começar com ipfs://', async function () {
      const festival = await deployValid();

      for (const bad of ['https://exemplo.com/a.json', 'ipfs:/abc', 'ip']) {
        await expect(
          festival.addTicketType('Pista', bad, [price1], [100]),
        ).to.be.revertedWithCustomError(festival, 'UnsupportedMetadataScheme');
      }
    });

    it('reverte se o URI for só ipfs:// sem conteúdo', async function () {
      const festival = await deployValid();

      await expect(
        festival.addTicketType('Pista', 'ipfs://', [price1], [100]),
      ).to.be.revertedWithCustomError(festival, 'EmptyIpfsURI');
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
      await festival.addTicketType('Pista', URI, [price1, price2], [100, 50]);

      const [batchIndex, price, remaining] = await festival.getTicketAvailability(0);

      expect(batchIndex).to.equal(0n);
      expect(price).to.equal(price1);
      expect(remaining).to.equal(100n);
    });

    it('reverte se o tipo não existir', async function () {
      const festival = await deployValid();
      await festival.addTicketType('Pista', URI, [price1], [100]);

      await expect(festival.getTicketAvailability(1)).to.be.revertedWithCustomError(
        festival,
        'InvalidTicketType',
      );
    });

    it('respeita o typeId: cada tipo devolve o seu próprio lote', async function () {
      const festival = await deployValid();
      await festival.addTicketType('Pista', URI, [price1, price2], [100, 50]);
      await festival.addTicketType('Camarote', URI, [price3], [10]);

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
      await festival.addTicketType('Pista', URI, [price1, price2], [2, 2]);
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
      await festival.addTicketType('Pista', URI, [price1], [10]);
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
        festival.addTicketType('Camarote', URI, [price1], [5]),
      ).to.be.revertedWithCustomError(festival, 'SalesAlreadyStarted');
    });
  });

  describe('transferência direta', function () {
    const price = ethers.parseEther('0.1');

    // Tipo com 20 ingressos num lote só. walletLimit = 4.
    async function deployWithTickets() {
      const now = await time.latest();
      const festival = await deploy(now + 3600, now + 7200);
      await festival.addTicketType('Pista', URI, [price], [20]);
      const [, buyer, other, third] = await ethers.getSigners();
      return { festival, buyer, other, third };
    }

    it('permite o dono transferir o ingresso (transferFrom)', async function () {
      const { festival, buyer, other } = await deployWithTickets();
      await festival.connect(buyer).buy(0, { value: price });

      await festival.connect(buyer).transferFrom(buyer.address, other.address, 1);

      expect(await festival.ownerOf(1)).to.equal(other.address);
      expect(await festival.balanceOf(buyer.address)).to.equal(0n);
      expect(await festival.balanceOf(other.address)).to.equal(1n);
      // o contador de compras primárias não acompanha a transferência
      expect(await festival.purchasedCount(buyer.address)).to.equal(1n);
      expect(await festival.purchasedCount(other.address)).to.equal(0n);
    });

    it('permite safeTransferFrom e transferência por um operador aprovado', async function () {
      const { festival, buyer, other, third } = await deployWithTickets();
      await festival.connect(buyer).buy(0, { value: price });
      await festival.connect(buyer).buy(0, { value: price });

      await festival
        .connect(buyer)
        ['safeTransferFrom(address,address,uint256)'](buyer.address, other.address, 1);
      expect(await festival.ownerOf(1)).to.equal(other.address);

      await festival.connect(buyer).approve(third.address, 2);
      await festival.connect(third).transferFrom(buyer.address, other.address, 2);
      expect(await festival.ownerOf(2)).to.equal(other.address);
    });

    it('reverte se o destinatário já está no limite da carteira', async function () {
      const { festival, buyer, other } = await deployWithTickets();
      await festival.connect(buyer).buy(0, { value: price }); // token 1
      for (let i = 0; i < 4; i++) {
        await festival.connect(other).buy(0, { value: price }); // tokens 2 a 5
      }

      await expect(
        festival.connect(buyer).transferFrom(buyer.address, other.address, 1),
      ).to.be.revertedWithCustomError(festival, 'WalletLimitExceeded');
    });

    it('aceita a transferência quando o destinatário está um abaixo do limite', async function () {
      const { festival, buyer, other } = await deployWithTickets();
      await festival.connect(buyer).buy(0, { value: price }); // token 1
      for (let i = 0; i < 3; i++) {
        await festival.connect(other).buy(0, { value: price }); // tokens 2 a 4
      }

      await festival.connect(buyer).transferFrom(buyer.address, other.address, 1);

      expect(await festival.balanceOf(other.address)).to.equal(4n);
    });

    it('reverte a compra de quem já chegou ao limite recebendo transferências', async function () {
      const { festival, buyer, other } = await deployWithTickets();
      for (let i = 0; i < 4; i++) {
        await festival.connect(buyer).buy(0, { value: price }); // tokens 1 a 4
        await festival.connect(buyer).transferFrom(buyer.address, other.address, i + 1);
      }
      // other tem 4 ingressos e 0 compras primárias, mas já está no limite
      expect(await festival.purchasedCount(other.address)).to.equal(0n);

      await expect(
        festival.connect(other).buy(0, { value: price }),
      ).to.be.revertedWithCustomError(festival, 'WalletLimitExceeded');
    });

  });

  describe('listForResale', function () {
    const face = ethers.parseEther('0.1');
    const cap = ethers.parseEther('0.12'); // 120% do valor de face (resaleCap = 12000)

    async function deployWithTicket() {
      const now = await time.latest();
      const festival = await deploy(now + 3600, now + 7200);
      await festival.addTicketType('Pista', URI, [face], [10]);
      const [, seller, other] = await ethers.getSigners();
      await festival.connect(seller).buy(0, { value: face }); // token 1
      return { festival, seller, other };
    }

    it('lista o ingresso, emite o evento e o token continua com o dono', async function () {
      const { festival, seller } = await deployWithTicket();

      await expect(festival.connect(seller).listForResale(1, cap))
        .to.emit(festival, 'TicketListed')
        .withArgs(1, seller.address, cap);

      expect(await festival.listingPrice(1)).to.equal(cap);
      expect(await festival.ownerOf(1)).to.equal(seller.address);
    });

    it('aceita exatamente o teto e recusa 1 wei acima', async function () {
      const { festival, seller } = await deployWithTicket();

      await expect(
        festival.connect(seller).listForResale(1, cap + 1n),
      ).to.be.revertedWithCustomError(festival, 'PriceAboveCap');
      await festival.connect(seller).listForResale(1, cap);
      expect(await festival.listingPrice(1)).to.equal(cap);
    });

    it('reverte se o preço for zero', async function () {
      const { festival, seller } = await deployWithTicket();

      await expect(festival.connect(seller).listForResale(1, 0)).to.be.revertedWithCustomError(
        festival,
        'ZeroPrice',
      );
    });

    it('reverte se quem lista não for o dono', async function () {
      const { festival, other } = await deployWithTicket();

      await expect(festival.connect(other).listForResale(1, face)).to.be.revertedWithCustomError(
        festival,
        'NotTicketOwner',
      );
    });

    it('reverte se o token não existir', async function () {
      const { festival, seller } = await deployWithTicket();

      await expect(festival.connect(seller).listForResale(2, face)).to.be.revertedWithCustomError(
        festival,
        'ERC721NonexistentToken',
      );
    });

    it('reverte depois do início do evento', async function () {
      const { festival, seller } = await deployWithTicket();
      await time.increaseTo(await festival.startTime());

      await expect(festival.connect(seller).listForResale(1, face)).to.be.revertedWithCustomError(
        festival,
        'SalesClosed',
      );
    });

    it('listar de novo substitui o preço (uma só listagem por token)', async function () {
      const { festival, seller } = await deployWithTicket();

      await festival.connect(seller).listForResale(1, cap);
      await festival.connect(seller).listForResale(1, face);

      expect(await festival.listingPrice(1)).to.equal(face);
    });


    describe('cancelListing e limpeza na transferência', function () {
      it('o dono cancela: zera o preço e emite o evento', async function () {
        const { festival, seller } = await deployWithTicket();
        await festival.connect(seller).listForResale(1, cap);

        await expect(festival.connect(seller).cancelListing(1))
          .to.emit(festival, 'ListingCancelled')
          .withArgs(1);

        expect(await festival.listingPrice(1)).to.equal(0n);
      });

      it('reverte se quem cancela não for o dono', async function () {
        const { festival, seller, other } = await deployWithTicket();
        await festival.connect(seller).listForResale(1, cap);

        await expect(festival.connect(other).cancelListing(1)).to.be.revertedWithCustomError(
          festival,
          'NotTicketOwner',
        );
        expect(await festival.listingPrice(1)).to.equal(cap);
      });

      it('reverte se o ingresso não estiver listado', async function () {
        const { festival, seller } = await deployWithTicket();

        await expect(festival.connect(seller).cancelListing(1)).to.be.revertedWithCustomError(
          festival,
          'NotListed',
        );
      });

      it('transferir um ingresso listado apaga a listagem', async function () {
        const { festival, seller, other } = await deployWithTicket();
        await festival.connect(seller).listForResale(1, cap);

        await festival.connect(seller).transferFrom(seller.address, other.address, 1);

        expect(await festival.listingPrice(1)).to.equal(0n);
        await expect(festival.connect(other).cancelListing(1)).to.be.revertedWithCustomError(
          festival,
          'NotListed',
        );
      });

      it('a transferência de um ingresso não apaga a listagem de outro', async function () {
        const { festival, seller, other } = await deployWithTicket();
        await festival.connect(seller).buy(0, { value: face }); // token 2
        await festival.connect(seller).listForResale(1, cap);
        await festival.connect(seller).listForResale(2, cap);

        await festival.connect(seller).transferFrom(seller.address, other.address, 1);

        expect(await festival.listingPrice(1)).to.equal(0n);
        expect(await festival.listingPrice(2)).to.equal(cap);
      });
    });
  });

  describe('tokenURI', function () {
    const price = ethers.parseEther('0.1');
    const URI_PISTA = 'ipfs://bafyPista';
    const URI_CAMAROTE = 'ipfs://bafyCamarote';

    async function deployWithTypes() {
      const now = await time.latest();
      const festival = await deploy(now + 3600, now + 7200);
      await festival.addTicketType('Pista', URI_PISTA, [price], [10]);
      await festival.addTicketType('Camarote', URI_CAMAROTE, [price], [10]);
      const [, buyer] = await ethers.getSigners();
      return { festival, buyer };
    }

    it('devolve o URI do tipo do ingresso', async function () {
      const { festival, buyer } = await deployWithTypes();
      await festival.connect(buyer).buy(0, { value: price }); // token 1, Pista
      await festival.connect(buyer).buy(1, { value: price }); // token 2, Camarote

      expect(await festival.tokenURI(1)).to.equal(URI_PISTA);
      expect(await festival.tokenURI(2)).to.equal(URI_CAMAROTE);
    });

    it('ingressos do mesmo tipo apontam para o mesmo URI', async function () {
      const { festival, buyer } = await deployWithTypes();
      await festival.connect(buyer).buy(0, { value: price });
      await festival.connect(buyer).buy(0, { value: price });

      expect(await festival.tokenURI(1)).to.equal(await festival.tokenURI(2));
    });

    it('reverte para token inexistente', async function () {
      const { festival } = await deployWithTypes();

      await expect(festival.tokenURI(1)).to.be.revertedWithCustomError(
        festival,
        'ERC721NonexistentToken',
      );
    });
  });

  describe('getTicketType e getTicket', function () {
    const price1 = ethers.parseEther('0.1');
    const price2 = ethers.parseEther('0.2');
    const price3 = ethers.parseEther('0.5');

    // Pista (tipo 0): 2 lotes. Camarote (tipo 1): 1 lote.
    async function deployWithTypes() {
      const now = await time.latest();
      const festival = await deploy(now + 3600, now + 7200);
      await festival.addTicketType('Pista', URI, [price1, price2], [5, 3]);
      await festival.addTicketType('Camarote', URI, [price3], [2]);
      const [, buyer] = await ethers.getSigners();
      return { festival, buyer };
    }

    it('getTicketType devolve nome e lotes do tipo', async function () {
      const { festival } = await deployWithTypes();

      const [name, batches] = await festival.getTicketType(0);

      expect(name).to.equal('Pista');
      expect(batches.length).to.equal(2);
      expect(batches[0].ticketPrice).to.equal(price1);
      expect(batches[0].ticketCount).to.equal(5n);
      expect(batches[0].ticketsSold).to.equal(0n);
      expect(batches[1].ticketPrice).to.equal(price2);
      expect(batches[1].ticketCount).to.equal(3n);
    });

    it('getTicketType respeita o typeId e mostra os vendidos', async function () {
      const { festival, buyer } = await deployWithTypes();
      await festival.connect(buyer).buy(1, { value: price3 });

      const [name, batches] = await festival.getTicketType(1);

      expect(name).to.equal('Camarote');
      expect(batches.length).to.equal(1);
      expect(batches[0].ticketsSold).to.equal(1n);
      // o outro tipo não foi afetado
      const [, pistaBatches] = await festival.getTicketType(0);
      expect(pistaBatches[0].ticketsSold).to.equal(0n);
    });

    it('getTicketType reverte se o tipo não existir', async function () {
      const { festival } = await deployWithTypes();

      await expect(festival.getTicketType(2)).to.be.revertedWithCustomError(
        festival,
        'InvalidTicketType',
      );
    });

    it('getTicket devolve tipo, valor de face e usado', async function () {
      const { festival, buyer } = await deployWithTypes();
      await festival.connect(buyer).buy(0, { value: price1 }); // token 1
      await festival.connect(buyer).buy(1, { value: price3 }); // token 2

      const [typeId1, face1, used1] = await festival.getTicket(1);
      const [typeId2, face2, used2] = await festival.getTicket(2);

      expect(typeId1).to.equal(0n);
      expect(face1).to.equal(price1);
      expect(used1).to.equal(false);
      expect(typeId2).to.equal(1n);
      expect(face2).to.equal(price3);
      expect(used2).to.equal(false);
    });

    it('getTicket reverte para token inexistente (0 ou não mintado)', async function () {
      const { festival, buyer } = await deployWithTypes();
      await festival.connect(buyer).buy(0, { value: price1 }); // só o token 1 existe

      await expect(festival.getTicket(0)).to.be.revertedWithCustomError(
        festival,
        'ERC721NonexistentToken',
      );
      await expect(festival.getTicket(2)).to.be.revertedWithCustomError(
        festival,
        'ERC721NonexistentToken',
      );
    });
  });

  describe('buyResale e claim', function () {
    const face = ethers.parseEther('0.1');
    const price = ethers.parseEther('0.12'); // listado no teto
    const fee = ethers.parseEther('0.012'); // 10% de comissão
    const net = ethers.parseEther('0.108'); // o que o vendedor recebe

    async function deployListed() {
      const now = await time.latest();
      const festival = await deploy(now + 3600, now + 7200);
      await festival.addTicketType('Pista', URI, [face], [10]);
      const [, seller, buyer, other] = await ethers.getSigners();
      await festival.connect(seller).buy(0, { value: face }); // token 1
      await festival.connect(seller).listForResale(1, price);
      return { festival, seller, buyer, other, now };
    }

    it('transfere o ingresso, divide comissão e saldo do vendedor e emite o evento', async function () {
      const { festival, seller, buyer } = await deployListed();

      await expect(festival.connect(buyer).buyResale(1, { value: price }))
        .to.emit(festival, 'TicketResold')
        .withArgs(1, seller.address, buyer.address, price);

      expect(await festival.ownerOf(1)).to.equal(buyer.address);
      expect(await festival.claimable(seller.address)).to.equal(net);
      expect(await festival.organizerBalance()).to.equal(face + fee);
      expect(await festival.listingPrice(1)).to.equal(0);
      // contrato guarda exatamente o que deve (produtor + vendedor)
      expect(await ethers.provider.getBalance(festival.target)).to.equal(face + price);
    });

    it('não conta a revenda no purchasedCount do comprador', async function () {
      const { festival, buyer } = await deployListed();
      await festival.connect(buyer).buyResale(1, { value: price });
      expect(await festival.purchasedCount(buyer.address)).to.equal(0);
    });

    it('reverte se o ingresso não estiver listado', async function () {
      const { festival, buyer } = await deployListed();
      await festival.connect(buyer).buyResale(1, { value: price });
      // a listagem foi apagada na compra: ninguém compra de novo
      await expect(
        festival.connect(buyer).buyResale(1, { value: price }),
      ).to.be.revertedWithCustomError(festival, 'NotListed');
    });

    it('reverte se o valor enviado for diferente do preço listado', async function () {
      const { festival, buyer } = await deployListed();
      await expect(
        festival.connect(buyer).buyResale(1, { value: price - 1n }),
      ).to.be.revertedWithCustomError(festival, 'InvalidPrice');
      await expect(
        festival.connect(buyer).buyResale(1, { value: price + 1n }),
      ).to.be.revertedWithCustomError(festival, 'InvalidPrice');
    });

    it('reverte com SalesClosed depois do início do evento', async function () {
      const { festival, buyer, now } = await deployListed();
      await time.increaseTo(now + 3600);
      await expect(
        festival.connect(buyer).buyResale(1, { value: price }),
      ).to.be.revertedWithCustomError(festival, 'SalesClosed');
    });

    it('claim paga o vendedor e zera o saldo', async function () {
      const { festival, seller, buyer } = await deployListed();
      await festival.connect(buyer).buyResale(1, { value: price });

      await expect(festival.connect(seller).claim())
        .to.emit(festival, 'Claimed')
        .withArgs(seller.address, net);
      expect(await festival.claimable(seller.address)).to.equal(0);
    });

    it('claim entrega o valor ao vendedor', async function () {
      const { festival, seller, buyer } = await deployListed();
      await festival.connect(buyer).buyResale(1, { value: price });

      await expect(festival.connect(seller).claim()).to.changeEtherBalances(
        [seller, festival],
        [net, -net],
      );
    });

    it('claim reverte sem saldo e não deixa sacar duas vezes', async function () {
      const { festival, seller, buyer, other } = await deployListed();
      await expect(festival.connect(other).claim()).to.be.revertedWithCustomError(
        festival,
        'NothingToClaim',
      );

      await festival.connect(buyer).buyResale(1, { value: price });
      await festival.connect(seller).claim();
      await expect(festival.connect(seller).claim()).to.be.revertedWithCustomError(
        festival,
        'NothingToClaim',
      );
    });
  });

  describe('setStaff e checkIn', function () {
    const face = ethers.parseEther('0.1');

    async function deployForCheckIn(startOffset = 3600) {
      const now = await time.latest();
      const festival = await deploy(now + startOffset, now + startOffset + 3600);
      await festival.addTicketType('Pista', URI, [face], [10]);
      const [owner, seller, staff, other] = await ethers.getSigners();
      await festival.connect(seller).buy(0, { value: face }); // token 1
      await festival.setStaff(staff.address, true);
      return { festival, owner, seller, staff, other, now, start: now + startOffset };
    }

    it('o produtor autoriza e revoga a portaria', async function () {
      const { festival, staff, other } = await deployForCheckIn();
      await expect(festival.setStaff(other.address, true))
        .to.emit(festival, 'StaffUpdated')
        .withArgs(other.address, true);
      expect(await festival.isStaff(other.address)).to.equal(true);

      await festival.setStaff(staff.address, false);
      expect(await festival.isStaff(staff.address)).to.equal(false);
    });

    it('setStaff reverte se quem chama não for o dono', async function () {
      const { festival, other } = await deployForCheckIn();
      await expect(
        festival.connect(other).setStaff(other.address, true),
      ).to.be.revertedWithCustomError(festival, 'OwnableUnauthorizedAccount');
    });

    it('a portaria faz o check-in: marca como usado e emite o evento', async function () {
      const { festival, staff } = await deployForCheckIn();
      await expect(festival.connect(staff).checkIn(1))
        .to.emit(festival, 'CheckedIn')
        .withArgs(1, staff.address);
      const [, , used] = await festival.getTicket(1);
      expect(used).to.equal(true);
    });

    it('reverte se quem chama não for da portaria (nem o produtor)', async function () {
      const { festival, owner, other } = await deployForCheckIn();
      await expect(festival.connect(other).checkIn(1)).to.be.revertedWithCustomError(
        festival,
        'NotStaff',
      );
      await expect(festival.connect(owner).checkIn(1)).to.be.revertedWithCustomError(
        festival,
        'NotStaff',
      );
    });

    it('segundo check-in do mesmo ingresso reverte', async function () {
      const { festival, staff } = await deployForCheckIn();
      await festival.connect(staff).checkIn(1);
      await expect(festival.connect(staff).checkIn(1)).to.be.revertedWithCustomError(
        festival,
        'TicketAlreadyUsed',
      );
    });

    it('reverte para token inexistente', async function () {
      const { festival, staff } = await deployForCheckIn();
      await expect(festival.connect(staff).checkIn(99)).to.be.revertedWithCustomError(
        festival,
        'ERC721NonexistentToken',
      );
    });

    it('reverte antes da abertura (6 h antes do início) e abre no limite', async function () {
      const { festival, staff, start } = await deployForCheckIn(10 * 3600);
      await expect(festival.connect(staff).checkIn(1)).to.be.revertedWithCustomError(
        festival,
        'CheckInClosed',
      );
      await time.increaseTo(start - 6 * 3600);
      await expect(festival.connect(staff).checkIn(1)).to.emit(festival, 'CheckedIn');
    });

    it('reverte depois do fim do evento', async function () {
      const { festival, staff, start } = await deployForCheckIn();
      await time.increaseTo(start + 3600 + 1);
      await expect(festival.connect(staff).checkIn(1)).to.be.revertedWithCustomError(
        festival,
        'CheckInClosed',
      );
    });

    it('o check-in remove a listagem de revenda', async function () {
      const { festival, seller, staff } = await deployForCheckIn();
      await festival.connect(seller).listForResale(1, face);
      await festival.connect(staff).checkIn(1);
      expect(await festival.listingPrice(1)).to.equal(0);
    });

    it('ingresso usado não pode ser transferido', async function () {
      const { festival, seller, staff, other } = await deployForCheckIn();
      await festival.connect(staff).checkIn(1);
      await expect(
        festival.connect(seller).transferFrom(seller.address, other.address, 1),
      ).to.be.revertedWithCustomError(festival, 'TicketAlreadyUsed');
    });

    it('ingresso usado não pode ser listado para revenda', async function () {
      const { festival, seller, staff } = await deployForCheckIn();
      await festival.connect(staff).checkIn(1);
      await expect(
        festival.connect(seller).listForResale(1, face),
      ).to.be.revertedWithCustomError(festival, 'TicketAlreadyUsed');
    });
  });

  describe('withdrawOrganizer', function () {
    const face = ethers.parseEther('0.1');
    const price = ethers.parseEther('0.12');
    const fee = ethers.parseEther('0.012');

    async function deploySold() {
      const now = await time.latest();
      const end = now + 7200;
      const festival = await deploy(now + 3600, end);
      await festival.addTicketType('Pista', URI, [face], [10]);
      const [owner, seller, buyer, other] = await ethers.getSigners();
      await festival.connect(seller).buy(0, { value: face }); // token 1
      await festival.connect(seller).listForResale(1, price);
      await festival.connect(buyer).buyResale(1, { value: price });
      return { festival, owner, seller, buyer, other, end };
    }

    it('o produtor saca vendas + comissão depois do fim do evento', async function () {
      const { festival, owner, end } = await deploySold();
      await time.increaseTo(end + 1);

      await expect(festival.withdrawOrganizer())
        .to.emit(festival, 'OrganizerWithdrawn')
        .withArgs(owner.address, face + fee);
      expect(await festival.organizerBalance()).to.equal(0);
    });

    it('entrega o valor ao produtor e deixa no contrato só o saldo do vendedor', async function () {
      const { festival, owner, end } = await deploySold();
      await time.increaseTo(end + 1);

      await expect(festival.withdrawOrganizer()).to.changeEtherBalance(owner, face + fee);
      expect(await ethers.provider.getBalance(festival.target)).to.equal(price - fee);
    });

    it('reverte antes do fim do evento', async function () {
      const { festival } = await deploySold();
      await expect(festival.withdrawOrganizer()).to.be.revertedWithCustomError(
        festival,
        'EventNotEnded',
      );
    });

    it('reverte se quem chama não for o dono', async function () {
      const { festival, other, end } = await deploySold();
      await time.increaseTo(end + 1);
      await expect(
        festival.connect(other).withdrawOrganizer(),
      ).to.be.revertedWithCustomError(festival, 'OwnableUnauthorizedAccount');
    });

    it('não permite sacar duas vezes', async function () {
      const { festival, end } = await deploySold();
      await time.increaseTo(end + 1);
      await festival.withdrawOrganizer();
      await expect(festival.withdrawOrganizer()).to.be.revertedWithCustomError(
        festival,
        'NothingToWithdraw',
      );
    });

    it('o vendedor ainda consegue sacar depois do produtor', async function () {
      const { festival, seller, end } = await deploySold();
      await time.increaseTo(end + 1);
      await festival.withdrawOrganizer();
      await expect(festival.connect(seller).claim()).to.changeEtherBalance(
        seller,
        price - fee,
      );
    });
  });

  describe('reentrância no claim', function () {
    const face = ethers.parseEther('0.1');
    const price = ethers.parseEther('0.12');
    const net = ethers.parseEther('0.108');

    it('o vendedor-contrato não consegue sacar duas vezes dentro do claim', async function () {
      const now = await time.latest();
      const festival = await deploy(now + 3600, now + 7200);
      await festival.addTicketType('Pista', URI, [face], [10]);
      const [, , buyer, other] = await ethers.getSigners();

      const attacker = await (await ethers.getContractFactory('ReentrancyAttacker')).deploy(festival.target);
      await attacker.buyTicket(0, { value: face }); // token 1 fica com o contrato atacante
      await attacker.listTicket(1, price);
      await festival.connect(buyer).buyResale(1, { value: price });

      // outro vendedor e outro comprador deixam dinheiro alheio no contrato (isca)
      await festival.connect(other).buy(0, { value: face });

      const before = await ethers.provider.getBalance(festival.target);
      await attacker.attack();

      expect(await attacker.attempted()).to.equal(true); // a tentativa aconteceu
      expect(await attacker.reentrySucceeded()).to.equal(false); // e foi barrada
      expect(await ethers.provider.getBalance(attacker.target)).to.equal(net); // recebeu uma vez só
      expect(await ethers.provider.getBalance(festival.target)).to.equal(before - net);
      expect(await festival.claimable(attacker.target)).to.equal(0);
    });
  });
});
