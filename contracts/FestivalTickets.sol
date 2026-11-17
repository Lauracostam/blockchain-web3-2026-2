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
    Batch[] batches;
}

contract FestivalTickets is ERC721, Ownable {
    error InvalidTimeRange();
    error InvalidBps();
    error InvalidWalletLimit();
    error SalesAlreadyStarted();
    error ArrayLengthMismatch();
    error NoBatches();
    error ZeroPrice();
    error ZeroQuantity();
    error PricesNotIncreasing();

    event TicketTypeAdded(uint256 indexed typeId, string name);

    mapping(uint256 => TicketType) private ticketTypes;
    uint256 public typeCount;
    uint256 public totalMinted; // o buy() deve incrementar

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
        uint256[] calldata prices,
        uint256[] calldata quantities
    ) external onlyOwner returns (uint256 typeId) {
        if (totalMinted > 0) revert SalesAlreadyStarted();
        if (prices.length != quantities.length) revert ArrayLengthMismatch();
        if (prices.length == 0) revert NoBatches();

        typeId = typeCount++;
        TicketType storage ticketType = ticketTypes[typeId];
        ticketType.name = name;

        for (uint256 i = 0; i < prices.length; i++) {
            if (prices[i] == 0) revert ZeroPrice();
            if (quantities[i] == 0) revert ZeroQuantity();
            if (i > 0 && prices[i] <= prices[i - 1]) revert PricesNotIncreasing();
            ticketType.batches.push(Batch(prices[i], quantities[i], 0));
        }

        emit TicketTypeAdded(typeId, name);
    }
}
