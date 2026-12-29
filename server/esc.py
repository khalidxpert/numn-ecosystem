# -*- coding: utf-8 -*-
"""Freelance orders paid through the NumnEscrow contract. The contract holds the coins and decides who may move them.
This file only reads the chain and copies what happened there into the order: it holds no key and sends nothing."""
import os, re, time
from decimal import ROUND_UP, Decimal

from django.db import transaction

from . import btnpay, chain
from .sgames import _q as _gq

ADDR = (os.environ.get("NUMN_ESCROW") or "").strip().lower()
OPEN_CONF, STEP_CONF = 6, 2
ACTIVE, DELIVERED, DISPUTED, CLOSED = 1, 2, 3, 4
SEL_ORDERS = "0xa85c38ef"
T_OPENED, T_CLOSED = "0xc2c72c0c729bfc24aeb53de98abf12b1fae4a33543dd3d2d158acfec602bb164", "0xf24c64885f2398a320c41d4eb1531c9b2440ba4e78edfc733536609a4a2a1b1b"
_ready = [False]
_last = {}


def on():
    return bool(re.fullmatch(r"0x[0-9a-f]{40}", ADDR)) and btnpay.PAY


def _q(sql, args=(), one=False):
    if not _ready[0]:
        for s in ("ALTER TABLE fl_order ADD COLUMN esc_id BIGINT DEFAULT 0", "ALTER TABLE fl_order ADD COLUMN esc_raw VARCHAR(40) DEFAULT '0'",
                  "ALTER TABLE fl_order ADD COLUMN esc_note TEXT", "ALTER TABLE fl_order ADD COLUMN esc_got VARCHAR(40) DEFAULT '0'",
                  "CREATE UNIQUE INDEX IF NOT EXISTS fl_order_esc ON fl_order (esc_id) WHERE esc_id>0"):
            try:
                with transaction.atomic():
                    _gq(s)
            except Exception:  # noqa: BLE001  (already there)
                pass
        _ready[0] = True
    return _gq(sql, args, one)


def ref_of(code):
    return "0x" + code.encode().hex().ljust(64, "0")


def ui(raw):
    return format((Decimal(int(raw or 0)) / Decimal(10) ** 18).quantize(Decimal("0.01")), "f")


def intent(o):
    """What the buyer's wallet is asked to do. The page builds the contract call from these values."""
    r = btnpay.btn_usd()
    step = 10 ** 16
    raw = -(-int((Decimal(o["price"]) / r * Decimal(10) ** 18).to_integral_value(rounding=ROUND_UP)) // step) * step
    _q("UPDATE fl_order SET esc_raw=%s WHERE id=%s", [str(raw), o["id"]])
    return {"escrow": ADDR, "receiver": ADDR, "code": o["code"], "ref": ref_of(o["code"]), "seller": o["seller"], "work_days": int(o["days"]),
            "revisions": int(o["revisions_left"]), "amount_raw": str(raw), "amount_ui": format((Decimal(raw) / Decimal(10) ** 18).normalize(), "f"),
            "usd": o["price"], "status": "new", "chain_id": btnpay.CHAIN_ID}


def _word(h, i):
    return int(h[2 + 64 * i:66 + 64 * i], 16)


def _addr(h, i):
    return "0x" + h[2 + 64 * i + 24:66 + 64 * i].lower()


def read(eid):
    """The order as the contract has it now."""
    h = btnpay._call(chain._rpc, "eth_call", [{"to": ADDR, "data": SEL_ORDERS + "%064x" % int(eid)}, "latest"])
    if not h or len(h) < 2 + 64 * 8:
        raise RuntimeError("no such contract")
    return {"buyer": _addr(h, 0), "seller": _addr(h, 1), "amount": _word(h, 2), "due": _word(h, 3), "since": _word(h, 4),
            "state": _word(h, 5), "revisions": _word(h, 6), "days": _word(h, 7)}


def receipt(tx, need):
    """-> (status, confirmations, logs written by the escrow contract)"""
    r = btnpay._call(chain._rpc, "eth_getTransactionReceipt", [tx])
    if not r:
        return "wait", 0, []
    if r.get("status") != "0x1":
        return "failed", 0, []
    conf = btnpay._call(chain.block_number) - int(r["blockNumber"], 16) + 1
    logs = [x for x in r.get("logs") or [] if (x.get("address") or "").lower() == ADDR]
    return ("ok" if conf >= need else "wait"), conf, logs


def opened(logs, o):
    """The number of the contract order that pays for `o`, or 0. Everything must match, so nobody can open a cheaper or different one."""
    for x in logs:
        t = [str(v).lower() for v in x.get("topics") or []]
        if len(t) == 4 and t[0] == T_OPENED and t[2] == ref_of(o["code"]).lower():
            eid = int(t[1], 16)
            c = read(eid)
            if (c["state"] != 0 and c["buyer"] == o["buyer"] and c["seller"] == o["seller"] and c["amount"] >= int(o["esc_raw"] or 0) > 0
                    and c["days"] == int(o["days"])):
                return eid, c
    return 0, None


def _closed(eid, logs):
    for x in logs:
        t = [str(v).lower() for v in x.get("topics") or []]
        if t and t[0] == T_CLOSED and int(t[1], 16) == int(eid):
            d = x["data"]
            return {"seller": _word(d, 0), "buyer": _word(d, 1), "fee": _word(d, 2)}
    return None


def result(o, logs):
    """Who got what when the contract closed the order. Taken from the contract's own event, never guessed."""
    got = _closed(o["esc_id"], logs)
    if got:
        return got
    logs = btnpay._call(chain._rpc, "eth_getLogs", [{"fromBlock": "0x1", "toBlock": "latest", "address": ADDR,
                                                    "topics": [T_CLOSED, "0x%064x" % int(o["esc_id"])]}])
    return _closed(o["esc_id"], logs or [])


def due_for_check(o):
    """At most one automatic look at the chain per order every 15 seconds."""
    n = time.time()
    if n - _last.get(o["id"], 0) < 15:
        return False
    if len(_last) > 5000:
        _last.clear()
    _last[o["id"]] = n
    return True
