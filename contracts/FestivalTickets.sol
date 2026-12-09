// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import "@openzeppelin/contracts/access/Ownable.sol";

struct Batch {
    uint256 ticketPrice;
    uint256 ticketCount;
    uint256 ticketsSold;
}

struct TicketType {
    string name;
    string metadataURI; // ipfs:// do JSON (nome, descrição e imagem) — igual para todos do tipo
    Batch[] batches;
}

struct Ticket {
    uint256 typeId;
    uint256 faceValue;
    bool used;
}

contract FestivalTickets is ERC721, Ownable {
    error InvalidTimeRange();
    error InvalidBps();
    error InvalidWalletLimit();
    error SalesAlreadyStarted();
    error SalesClosed();
    error InvalidPrice();
    error ArrayLengthMismatch();
    error NoBatches();
    error ZeroPrice();
    error ZeroQuantity();
    error PricesNotIncreasing();
    error InvalidTicketType();
    error SoldOut();
    error WalletLimitExceeded();
    error TicketAlreadyUsed();
    error NotTicketOwner();
    error PriceAboveCap();
    error NotListed();
    error EventNotEnded();
    error NothingToWithdraw();
    error NotStaff();
    error CheckInClosed();
    error NothingToClaim();
    error TransferFailed();
    error EmptyMetadataURI();
    error EmptyIpfsURI();
    error UnsupportedMetadataScheme();

    event TicketTypeAdded(uint256 indexed typeId, string name);
    event TicketPurchased(address indexed buyer, uint256 indexed tokenId, uint256 typeId, uint256 batchIndex, uint256 price);
    event TicketListed(uint256 indexed tokenId, address indexed seller, uint256 price);
    event ListingCancelled(uint256 indexed tokenId);
    event TicketResold(uint256 indexed tokenId, address indexed seller, address indexed buyer, uint256 price);
    event Claimed(address indexed account, uint256 amount);
    event OrganizerWithdrawn(address indexed owner, uint256 amount);
    event StaffUpdated(address indexed account, bool allowed);
    event CheckedIn(uint256 indexed tokenId, address indexed staff);

    mapping(uint256 => TicketType) private ticketTypes;
    mapping(uint256 => Ticket) private tickets;
    mapping(address => uint256) public purchasedCount; // só compras primárias
    mapping(uint256 => uint256) public listingPrice; // tokenId => preço de revenda (0 = sem listagem)
    mapping(address => bool) public isStaff; // portaria autorizada pelo produtor
    uint256 private constant CHECKIN_OPENS_BEFORE = 6 hours;
    mapping(address => uint256) public claimable; // saldo a sacar por vendedor (pull payment)
    uint256 public organizerBalance; // vendas primárias + comissões; saque do produtor vem depois do evento
    uint256 public typeCount;
    uint256 public totalMinted; // o buy() incrementa; o primeiro tokenId é 1

    string public eventName;
    uint256 public immutable startTime;
    uint256 public immutable endTime;
    uint256 public immutable resaleCap; // em bps (12000 = 120%)
    uint256 public immutable commission; // em bps (1000 = 10%)
    uint256 public immutable walletLimit;

    constructor(
        string memory _eventName,
        uint256 _startTime,
        uint256 _endTime,
        uint256 _resaleCap,
        uint256 _commission,
        uint256 _walletLimit
    ) ERC721("FestivalTickets", "FTK") Ownable(msg.sender) {
        if (_startTime >= _endTime) revert InvalidTimeRange();
        if (_commission > 10000) revert InvalidBps();
        if (_walletLimit == 0) revert InvalidWalletLimit();

        eventName = _eventName;
        startTime = _startTime;
        endTime = _endTime;
        resaleCap = _resaleCap;
        commission = _commission;
        walletLimit = _walletLimit;
    }

    function addTicketType(
        string calldata name,
        string calldata metadataURI,
        uint256[] calldata prices,
        uint256[] calldata quantities
    ) external onlyOwner returns (uint256 typeId) {
        if (totalMinted > 0) revert SalesAlreadyStarted();
        if (prices.length != quantities.length) revert ArrayLengthMismatch();
        if (prices.length == 0) revert NoBatches();
        _validateMetadataURI(metadataURI);

        typeId = typeCount++;
        TicketType storage ticketType = ticketTypes[typeId];
        ticketType.name = name;
        ticketType.metadataURI = metadataURI;

        for (uint256 i = 0; i < prices.length; i++) {
            if (prices[i] == 0) revert ZeroPrice();
            if (quantities[i] == 0) revert ZeroQuantity();
            if (i > 0 && prices[i] <= prices[i - 1]) revert PricesNotIncreasing();
            ticketType.batches.push(Batch(prices[i], quantities[i], 0));
        }

        emit TicketTypeAdded(typeId, name);
    }

    function getTicketAvailability(
        uint256 typeId
    ) public view returns (uint256 batchIndex, uint256 price, uint256 remainingTickets) {
        if (typeId >= typeCount) revert InvalidTicketType();
        TicketType storage ticketType = ticketTypes[typeId];
        for (uint256 i = 0; i < ticketType.batches.length; i++) {
            Batch storage batch = ticketType.batches[i];
            if (batch.ticketsSold < batch.ticketCount) {
                return (i, batch.ticketPrice, batch.ticketCount - batch.ticketsSold);
            }
        }
        revert SoldOut();
    }

    function buy(
        uint256 typeId
    ) external payable {
        // Checks
        if (block.timestamp >= startTime) revert SalesClosed();
        (uint256 batchIndex, uint256 price, ) = getTicketAvailability(typeId);
        if (msg.value != price) revert InvalidPrice();
        if (purchasedCount[msg.sender] >= walletLimit) revert WalletLimitExceeded();

        // Effects
        uint256 tokenId = ++totalMinted;
        ticketTypes[typeId].batches[batchIndex].ticketsSold++;
        purchasedCount[msg.sender]++;
        organizerBalance += price;
        tickets[tokenId] = Ticket(typeId, price, false);

        // Interactions
        _safeMint(msg.sender, tokenId);
        emit TicketPurchased(msg.sender, tokenId, typeId, batchIndex, price);
    }

    // devolve nome, lotes (preços, quantidades e vendidos) e o URI dos metadados de um tipo
    function getTicketType(
        uint256 typeId
    ) external view returns (string memory name, Batch[] memory batches, string memory metadataURI) {
        if (typeId >= typeCount) revert InvalidTicketType();
        TicketType storage ticketType = ticketTypes[typeId];
        return (ticketType.name, ticketType.batches, ticketType.metadataURI);
    }

    // o URI é do tipo: todo ingresso do mesmo tipo aponta para o mesmo JSON/imagem
    function tokenURI(uint256 tokenId) public view override returns (string memory) {
        _requireOwned(tokenId);
        return ticketTypes[tickets[tokenId].typeId].metadataURI;
    }

    // devolve typeId, faceValue e usado de um ticket (reverte se o token não existir)
    function getTicket(
        uint256 tokenId
    ) external view returns (uint256 typeId, uint256 faceValue, bool used) {
        _requireOwned(tokenId);
        Ticket storage ticket = tickets[tokenId];
        return (ticket.typeId, ticket.faceValue, ticket.used);
    }

    // lista o ingresso para revenda (o token continua com o dono até alguém comprar)
    function listForResale(uint256 tokenId, uint256 price) external {
        if (block.timestamp >= startTime) revert SalesClosed();
        if (ownerOf(tokenId) != msg.sender) revert NotTicketOwner();
        Ticket storage ticket = tickets[tokenId];
        if (ticket.used) revert TicketAlreadyUsed();
        if (price == 0) revert ZeroPrice();
        if (price > (ticket.faceValue * resaleCap) / 10000) revert PriceAboveCap();

        listingPrice[tokenId] = price;
        emit TicketListed(tokenId, msg.sender, price);
    }

    // remove a listagem de revenda (só o dono)
    function cancelListing(uint256 tokenId) external {
        if (ownerOf(tokenId) != msg.sender) revert NotTicketOwner();
        if (listingPrice[tokenId] == 0) revert NotListed();

        delete listingPrice[tokenId];
        emit ListingCancelled(tokenId);
    }

    // compra um ingresso listado: comissão para o produtor, resto fica para o vendedor sacar (claim)
    function buyResale(uint256 tokenId) external payable {
        // Checks
        if (block.timestamp >= startTime) revert SalesClosed();
        uint256 price = listingPrice[tokenId];
        if (price == 0) revert NotListed();
        if (msg.value != price) revert InvalidPrice();

        // lê o vendedor ANTES de transferir (depois da transferência o ownerOf já é o comprador)
        address seller = ownerOf(tokenId);
        uint256 fee = (price * commission) / 10000;

        // Effects (a transferência também apaga a listagem, via _update)
        organizerBalance += fee;
        claimable[seller] += price - fee;
        _transfer(seller, msg.sender, tokenId);

        emit TicketResold(tokenId, seller, msg.sender, price);
    }

    // o vendedor saca o que tem a receber (pull payment)
    function claim() external {
        uint256 amount = claimable[msg.sender];
        if (amount == 0) revert NothingToClaim();

        claimable[msg.sender] = 0; // zera ANTES de enviar (anti-reentrância)
        (bool ok, ) = msg.sender.call{value: amount}("");
        if (!ok) revert TransferFailed();

        emit Claimed(msg.sender, amount);
    }

    // o produtor saca vendas + comissões, só depois do fim do evento
    function withdrawOrganizer() external onlyOwner {
        if (block.timestamp <= endTime) revert EventNotEnded();
        uint256 amount = organizerBalance;
        if (amount == 0) revert NothingToWithdraw();

        organizerBalance = 0; // zera ANTES de enviar (anti-reentrância)
        (bool ok, ) = msg.sender.call{value: amount}("");
        if (!ok) revert TransferFailed();

        emit OrganizerWithdrawn(msg.sender, amount);
    }

    // o produtor autoriza ou revoga um endereço da portaria
    function setStaff(address account, bool allowed) external onlyOwner {
        isStaff[account] = allowed;
        emit StaffUpdated(account, allowed);
    }

    // a portaria marca o ingresso como usado (uma vez, dentro da janela do evento)
    function checkIn(uint256 tokenId) external {
        if (!isStaff[msg.sender]) revert NotStaff();
        if (block.timestamp < startTime - CHECKIN_OPENS_BEFORE || block.timestamp > endTime) {
            revert CheckInClosed();
        }
        _requireOwned(tokenId);
        Ticket storage ticket = tickets[tokenId];
        if (ticket.used) revert TicketAlreadyUsed();

        ticket.used = true;
        delete listingPrice[tokenId]; // ingresso usado não pode continuar à venda
        emit CheckedIn(tokenId, msg.sender);
    }

    // aceita somente "ipfs://" seguido de conteúdo (mesma regra do AulaNFT do professor)
    function _validateMetadataURI(string calldata metadataURI) private pure {
        bytes calldata data = bytes(metadataURI);
        if (data.length == 0) revert EmptyMetadataURI();
        if (data.length < 7 || keccak256(data[0:7]) != keccak256("ipfs://")) {
            revert UnsupportedMetadataScheme();
        }
        if (data.length == 7) revert EmptyIpfsURI();
    }

    // Todo mint, transferência e burn passam por aqui (OpenZeppelin v5).
    function _update(
        address to,
        uint256 tokenId,
        address auth
    ) internal override returns (address) {
        address from = _ownerOf(tokenId);

        // quem recebe (compra, transferência ou revenda) não pode passar do limite
        if (to != address(0) && balanceOf(to) >= walletLimit) revert WalletLimitExceeded();

        // transferência entre carteiras: ingresso já usado não pode circular
        if (from != address(0) && to != address(0) && tickets[tokenId].used) {
            revert TicketAlreadyUsed();
        }

        // o ingresso muda de dono (ou é queimado): a listagem antiga não pode sobreviver
        if (from != address(0)) delete listingPrice[tokenId];

        return super._update(to, tokenId, auth);
    }
}
