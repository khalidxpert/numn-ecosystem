# -*- coding: utf-8 -*-
"""NUMN on the Numen chain. Payments to the platform are OFF in this version (btnq.make_quote refuses).
Wallet-to-wallet tips are checked on chain and work only when NUMN_TIPS=1."""
import os
BTN_ADDR = "0x0000000000000000000000000000000000000802"      # native NUMN seen as an ERC-20 (system contract)
USDC = BTN_ADDR
BTN_TOKEN, BTN_DEC, CHAIN_ID, MIN_CONF = "NUMN", 18, 32026, 6
RPCS = [u for u in os.environ.get("NUMN_RPCS", "https://rpc.numen-network.org").split(",") if u]
EXPLORER = os.environ.get("NUMN_EXPLORER_TX", "/api/shop/drops/tx/")
TIPS = os.environ.get("NUMN_TIPS", "0") == "1"
SOON = "NUMN payments are not open yet. We will announce it when they are."


def _call(fn, *a, **k):
    last = None
    for u in RPCS:
        try:
            return fn(u, *a, **k)
        except Exception as e:  # noqa: BLE001
            last = e
    raise last or RuntimeError("no Numen RPC")


PAY = os.environ.get("NUMN_PAY", "0") == "1"
STATS = os.environ.get("NUMN_STATS", "/var/www/numn-page/data/stats.json")


def btn_usd():
    """USD per NUMN from our own collector (exchange price). Old or missing price = no quote."""
    import json, time
    from decimal import Decimal
    if not PAY:
        raise RuntimeError(SOON)
    p = (json.load(open(STATS)).get("price") or {})
    v = Decimal(str(p.get("usd") or 0))
    if v <= 0 or time.time() - int(p.get("read") or 0) > 3 * 3600:
        raise RuntimeError("no fresh NUMN price")
    return v


def used(tx):
    """One transaction counts once, whatever it was for."""
    from .sgames import _q
    for tb, col in (("bq_pay", "txhash"), ("sc_pay", "txhash"), ("fd_tip", "tx"), ("so_msg", "tx")):
        try:
            if _q("SELECT 1 AS n FROM %s WHERE LOWER(%s)=%%s LIMIT 1" % (tb, col), [tx.lower()], one=True):
                return True
        except Exception:  # noqa: BLE001  (table not made yet)
            pass
    return False


def claim(tx):
    """Call inside transaction.atomic(). The primary key makes a second claim fail, even when two requests arrive together."""
    import time
    from .sgames import _q
    _q("INSERT INTO tx_used (tx, created_at) VALUES (%s,%s)", [tx.lower(), int(time.time())])
