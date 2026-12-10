// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";
import "../FestivalTickets.sol";

// SÓ PARA TESTES: vendedor malicioso que tenta chamar claim() de novo ao receber o ETH.
contract ReentrancyAttacker is IERC721Receiver {
    FestivalTickets public immutable target;
    bool public attempted;
    bool public reentrySucceeded;

    constructor(FestivalTickets _target) {
        target = _target;
    }

    function buyTicket(uint256 typeId) external payable {
        target.buy{value: msg.value}(typeId);
    }

    function listTicket(uint256 tokenId, uint256 price) external {
        target.listForResale(tokenId, price);
    }

    function attack() external {
        target.claim();
    }

    // chamado pelo contrato no meio do claim(): tenta sacar outra vez
    receive() external payable {
        if (!attempted) {
            attempted = true;
            try target.claim() {
                reentrySucceeded = true;
            } catch {}
        }
    }

    function onERC721Received(address, address, uint256, bytes calldata) external pure returns (bytes4) {
        return IERC721Receiver.onERC721Received.selector;
    }
}
