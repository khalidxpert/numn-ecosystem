# -*- coding: utf-8 -*-
"""Reads the Numen chain over its Ethereum JSON-RPC. This file decides whether a payment is real.
It only reads: no key is stored here and nothing is ever signed or sent. Standard library only."""
import json, re, urllib.request
from decimal import Decimal


def _rpc(rpc_url, method, params):
    data = json.dumps({"jsonrpc": "2.0", "id": 1, "method": method, "params": params}).encode()
    req = urllib.request.Request(rpc_url, data=data, headers={"Content-Type": "application/json", "User-Agent": "numn-ecosystem"})
    with urllib.request.urlopen(req, timeout=20) as r:
        out = json.loads(r.read().decode())
    if "error" in out:
        raise RuntimeError(out["error"])
    return out.get("result")


def block_number(rpc_url):
    return int(_rpc(rpc_url, "eth_blockNumber", []), 16)


def erc20_balance(rpc_url, token_addr, holder):
    res = _rpc(rpc_url, "eth_call", [{"to": token_addr, "data": "0x70a08231" + "0" * 24 + holder.lower().replace("0x", "")}, "latest"])
    return int(res, 16) if res and res != "0x" else 0


def verify_transfer(rpc_url, txhash, expected_to, token_addr=None, min_conf=6):
    """Is this a plain NUMN transfer to `expected_to`? Contract calls and token transfers never count.
    status: bad_hash | not_found | reverted | no_match | pending | confirmed.  The caller must still compare `from` and the amount."""
    txhash = txhash.strip().lower()
    if not re.fullmatch(r"0x[0-9a-f]{64}", txhash):
        return {"status": "bad_hash"}
    receipt = _rpc(rpc_url, "eth_getTransactionReceipt", [txhash])
    if not receipt:
        return {"status": "not_found"}
    if receipt.get("status") != "0x1":
        return {"status": "reverted"}
    tx = _rpc(rpc_url, "eth_getTransactionByHash", [txhash]) or {}
    raw = int(tx.get("value") or "0x0", 16)
    if (tx.get("to") or "").lower() != expected_to.lower() or raw <= 0:
        return {"status": "no_match"}
    block = int(receipt["blockNumber"], 16)
    conf = block_number(rpc_url) - block + 1
    return {"status": "confirmed" if conf >= min_conf else "pending", "from": (tx.get("from") or "").lower(),
            "amount": Decimal(raw) / Decimal(10) ** 18, "amount_raw": raw, "confirmations": conf, "block": block, "decimals": 18}
