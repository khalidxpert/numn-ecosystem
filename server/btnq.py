# -*- coding: utf-8 -*-
"""Payment quotes in native NUMN (blue tick, boost, shop plan).
make_quote(wallet, purpose, target, usd) -> quote dict. A module registers what happens when a purpose is paid:
    btnq.HOOKS["game_ai"] = fn(quote_row)
GET  .../pay/<code>  shows the state of the quote.
POST .../pay/<code> {tx_hash} checks a pasted transaction."""
import os, re, secrets, time
from decimal import Decimal, ROUND_UP

from django.db import IntegrityError, transaction
from django.http import JsonResponse
from django.views.decorators.csrf import csrf_exempt

from . import btnpay, chain
from .sgames import _q as _gq, err, body

RECEIVER = (os.environ.get("SG_GAME_RECEIVER") or "0xF9393d8023aAe3cAB86A830752184A711050Be5F").lower()   # where blue tick, boost and shop plans are paid
QUOTE_MIN = 30
TOLERANCE_PCT = 2
STEP = 10 ** 16          # 0.01 NUMN
HOOKS = {}
PURPOSE_RECEIVER = {}   # a purpose can be paid to another wallet
_ready = [False]


def _now():
    return int(time.time())


def _q(sql, args=(), one=False):
    if not _ready[0]:
        _gq("""CREATE TABLE IF NOT EXISTS bq_pay (code VARCHAR(24) PRIMARY KEY, wallet VARCHAR(42), purpose VARCHAR(20),
               target VARCHAR(60), usd VARCHAR(20), rate VARCHAR(40), raw_amount VARCHAR(40), receiver VARCHAR(42),
               from_block BIGINT, state VARCHAR(10), txhash VARCHAR(70) DEFAULT '', paid_raw VARCHAR(40) DEFAULT '',
               created_at BIGINT, expires_at BIGINT, paid_at BIGINT DEFAULT 0)""")
        _ready[0] = True
    return _gq(sql, args, one)


def rate():
    return btnpay.btn_usd()


def btn_of(usd):
    """USD -> NUMN for showing a price (2 decimals, rounded up)."""
    try:
        return str((Decimal(usd) / rate()).quantize(Decimal("0.01"), rounding=ROUND_UP))
    except Exception:  # noqa: BLE001
        return "0"


def pay_json(o):
    ui = Decimal(int(o["raw_amount"])) / Decimal(10) ** 18
    return {"code": o["code"], "status": o["state"], "purpose": o["purpose"], "target": o["target"], "usd": o["usd"],
            "price_usd": o["rate"], "amount_raw": o["raw_amount"], "amount_ui": format(ui.normalize(), "f"), "decimals": 18,
            "token": btnpay.BTN_ADDR, "receiver": o["receiver"], "chain_id": 32026,
            "expires": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime(int(o["expires_at"]))),
            "signature": o["txhash"] or "", "explorer": btnpay.EXPLORER}


def make_quote(wallet, purpose, target, usd):
    old = _q("SELECT * FROM bq_pay WHERE wallet=%s AND purpose=%s AND target=%s AND state='new' AND expires_at>%s",
             [wallet, purpose, str(target), _now() + 120], one=True)
    if old:
        return old
    r = rate()
    head = btnpay._call(chain.block_number)
    base = int(((Decimal(usd) / r) * Decimal(10) ** 18).to_integral_value(rounding=ROUND_UP))
    base = -(-base // STEP) * STEP
    taken = {x["raw_amount"] for x in _q("SELECT raw_amount FROM bq_pay WHERE state='new' AND expires_at>%s", [_now() - 1800])}
    raw = next(base + k * STEP for k in range(0, 3000) if str(base + k * STEP) not in taken)
    code = "SG-" + secrets.token_hex(5).upper()
    _q("""INSERT INTO bq_pay (code, wallet, purpose, target, usd, rate, raw_amount, receiver, from_block, state, created_at, expires_at)
          VALUES (%s,%s,%s,%s,%s,%s,%s,%s,%s,'new',%s,%s)""",
       [code, wallet, purpose, str(target), str(usd), str(r.quantize(Decimal("0.00000001"))), str(raw), PURPOSE_RECEIVER.get(purpose, RECEIVER),
        max(0, head - 5), _now(), _now() + QUOTE_MIN * 60])
    return _q("SELECT * FROM bq_pay WHERE code=%s", [code], one=True)


def get(code):
    return _q("SELECT * FROM bq_pay WHERE code=%s", [str(code)[:24]], one=True)


def _find_tx(o):
    return None          # the page sends us the transaction hash


def _verify(o, tx):
    if btnpay.used(tx):
        return None, "This transaction was already used."
    try:
        r = btnpay._call(chain.verify_transfer, tx, o["receiver"], btnpay.BTN_ADDR, min_conf=btnpay.MIN_CONF)
    except Exception:  # noqa: BLE001
        return None, "Numen network check failed, try again shortly."
    st = r.get("status")
    if st in ("not_found", "pending"):
        return {"status": "confirming", "confirmations": r.get("confirmations", 0), "need": btnpay.MIN_CONF}, None
    bad = {"bad_hash": "Bad transaction hash.", "reverted": "That transaction failed on-chain.",
           "no_match": "No NUMN payment to the game wallet in that transaction."}
    if st in bad or "amount_raw" not in r:
        return None, bad.get(st, "Payment not valid.")
    if int(r.get("block") or 0) < int(o["from_block"] or 0):
        return None, "This transaction is older than the quote."
    if (r.get("from") or "").lower() != (o["wallet"] or "").lower():
        return None, "That payment was not sent from your signed-in wallet."
    need, got = int(o["raw_amount"]), int(r["amount_raw"])
    if not (need <= got <= need * (100 + TOLERANCE_PCT) // 100):
        return None, "Amount does not match (send the amount shown)."
    try:
        with transaction.atomic():
            n = _q("UPDATE bq_pay SET state='paid', txhash=%s, paid_raw=%s, paid_at=%s WHERE code=%s AND state='new'",
                   [tx, str(got), _now(), o["code"]])
            if n == 1:
                btnpay.claim(tx)
            if n == 1 and o["purpose"] in HOOKS:
                HOOKS[o["purpose"]](dict(o, txhash=tx, state="paid"))
    except IntegrityError:
        return None, "This transaction was already used."
    return {"status": "paid", "signature": tx}, None


@csrf_exempt
def pay_status(request, code):
    o = get(code)
    if not o:
        return err("No such payment.", 404)
    if o["state"] == "new":
        tx = None
        if request.method == "POST":
            tx = str(body(request).get("tx_hash") or "").strip().lower()
            if not re.fullmatch(r"0x[0-9a-f]{64}", tx):
                return err("Paste the full transaction hash (0x + 64 characters).")
        elif _now() <= int(o["expires_at"]) + 1800:
            tx = _find_tx(o)
        if tx:
            res, e = _verify(o, tx)
            if e:
                return err(e)
            if res["status"] != "paid":
                out = pay_json(o); out.update(res)
                return JsonResponse(out)
            o = get(o["code"])
        elif _now() > int(o["expires_at"]) + 1800:
            _q("UPDATE bq_pay SET state='expired' WHERE code=%s AND state='new'", [o["code"]])
            o = dict(o, state="expired")
    return JsonResponse(pay_json(o))
