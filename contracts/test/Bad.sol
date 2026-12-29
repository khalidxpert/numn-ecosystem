// SPDX-License-Identifier: MIT
pragma solidity 0.8.24;
interface IE { function open(bytes32,address,uint16,uint8) external payable returns(uint256); function accept(uint256) external; function refund(uint256) external; function deliver(uint256) external; function withdraw() external; }
contract Bad { IE e; uint256 public id; uint256 public mode; uint256 public hits; bool public again;
  constructor(address a) payable { e = IE(a); }
  function setMode(uint256 m) external { mode = m; }
  function open(address s) external payable { id = e.open{value: msg.value}(0, s, 1, 0); }
  function refund(uint256 i) external { id = i; e.refund(i); }
  function deliver(uint256 i) external { id = i; e.deliver(i); }
  function accept() external { e.accept(id); }
  function withdraw() external { e.withdraw(); }
  receive() external payable { hits++; if (mode == 1) revert(); if (mode == 2) { try e.withdraw() { again = true; } catch {} try e.accept(id) { again = true; } catch {} try e.refund(id) { again = true; } catch {} } if (mode == 3) { while (true) {} } } }
