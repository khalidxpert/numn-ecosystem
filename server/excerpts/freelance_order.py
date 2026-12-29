# -*- coding: utf-8 -*-
"""Freelance orders follow the escrow contract.

Copied unchanged from the running server. The rest of that file (posts, comments, chat, moderation) is not in this
repository, so this excerpt is for reading and does not run by itself."""

def _start(o, eid, c):
    """The buyer's coins are in the contract: the order begins."""
    now = _now()
    if _q("UPDATE fl_order SET status='active', esc_id=%s, paid_raw=%s, paid_at=%s, due_at=%s WHERE id=%s AND esc_id=0 AND status IN ('pending','cancelled')",
          [eid, str(c["amount"]), now, c["due"], o["id"]]) != 1:
        return
    if o["offer_id"]:
        _q("UPDATE fl_offer SET status='accepted', order_code=%s WHERE id=%s", [o["code"], o["offer_id"]])
    if o.get("job_id"):
        _q("UPDATE fl_job SET status='awarded' WHERE id=%s", [o["job_id"]])
        _q("UPDATE fl_prop SET status='accepted', order_code=%s WHERE job_id=%s AND wallet=%s", [o["code"], o["job_id"], o["seller"]])
    _say(o["chat_id"], "order", "✅ Order %s started: %s — $%s, due in %d day%s. %s NUMN is in the escrow contract until the work is accepted." % (
        o["code"], o["title"], o["price"], int(o["days"]), "" if int(o["days"]) == 1 else "s", esc.ui(c["amount"])), "", o["id"])
    so.notify([o["seller"]], "🎉 New order %s" % o["code"], "%s — $%s paid in NUMN. Due in %d days." % (o["title"], o["price"], int(o["days"])), "/freelance/?o=" + o["code"], "freelance")


def _sync(o, logs=()):
    """Copy what the contract says into the order. Every change is made once, even when two requests come together."""
    if not int(o.get("esc_id") or 0) or o["status"] in FINAL:
        return
    c, st, code = esc.read(o["esc_id"]), o["status"], o["code"]
    link = "/freelance/?o=" + code
    if c["state"] == esc.CLOSED:
        g = esc.result(o, logs)
        if not g:
            return
        new = "completed" if g["seller"] else "refunded"
        if _q("UPDATE fl_order SET status=%s, done_at=%s, esc_got=%s WHERE id=%s AND status NOT IN ('completed','refunded')", [new, _now(), str(g["seller"]), o["id"]]) != 1:
            return
        if new == "completed":
            if o["gig_id"]:
                _q("UPDATE fl_gig SET orders_done=orders_done+1 WHERE id=%s", [o["gig_id"]])
            _say(o["chat_id"], "sys", "🏁 Order %s completed. %s NUMN went to the freelancer%s." % (code, esc.ui(g["seller"]), (" and %s NUMN back to the client" % esc.ui(g["buyer"])) if g["buyer"] else ""))
            so.notify([o["seller"]], "💰 Order %s completed" % code, "%s NUMN went to your wallet." % esc.ui(g["seller"]), link, "freelance")
            if g["buyer"]:
                so.notify([o["buyer"]], "↩️ Order %s was decided" % code, "%s NUMN went back to your wallet." % esc.ui(g["buyer"]), link, "freelance")
        else:
            _say(o["chat_id"], "sys", "↩️ Order %s was cancelled. %s NUMN went back to the client." % (code, esc.ui(g["buyer"])))
            so.notify([o["buyer"]], "↩️ Refund for order %s" % code, "%s NUMN went back to your wallet." % esc.ui(g["buyer"]), link, "freelance")
    elif c["state"] == esc.DELIVERED and st in ("active", "revision"):
        msg = _note(o, "deliver")
        late = 1 if c["since"] > int(o["due_at"] or 0) or int(o.get("late") or 0) else 0
        if _q("UPDATE fl_order SET status='delivered', delivery=%s, delivered_at=%s, late=%s, revisions_left=%s, esc_note='' WHERE id=%s AND status IN ('active','revision')",
              [msg or o["delivery"], c["since"], late, c["revisions"], o["id"]]) == 1:
            _say(o["chat_id"], "sys", "📦 Order %s delivered. The client has %d days to accept it, ask for a revision or report a problem. After that the freelancer can collect the payment." % (code, AUTO_DONE_DAYS))
            so.notify([o["buyer"]], "📦 Your order %s was delivered" % code, msg[:120] or "Files are ready.", link, "freelance")
    elif c["state"] == esc.ACTIVE and st == "delivered":
        msg = _note(o, "revision")
        if _q("UPDATE fl_order SET status='revision', revisions_left=%s, due_at=%s, esc_note='' WHERE id=%s AND status='delivered'", [c["revisions"], c["due"], o["id"]]) == 1:
            _say(o["chat_id"], "sys", "🔁 Revision asked on %s%s" % (code, (": " + msg) if msg else ""))
            so.notify([o["seller"]], "🔁 Revision asked on %s" % code, msg[:120], link, "freelance")
    elif c["state"] == esc.DISPUTED and st != "disputed":
        why = _note(o, "problem")[:300] or "No reason given"
        if _q("UPDATE fl_order SET status='disputed', note=%s, esc_note='' WHERE id=%s AND status IN ('active','revision','delivered')", [why, o["id"]]) == 1:
            _say(o["chat_id"], "sys", "⚠️ A problem was reported on %s: %s. The NUMN team will decide; the coins stay in the contract until then." % (code, why))
            so.notify(set(so.ADMINS) | {o["buyer"], o["seller"]}, "⚠️ Problem on order %s" % code, why[:200], link, "freelance")


def _look(o):
    """An order page was opened: catch up with the chain, in case somebody closed the page before we heard of a transaction."""
    if not esc.on() or o["status"] in ("completed", "refunded") or not esc.due_for_check(o):
        return o
    try:
        if int(o.get("esc_id") or 0):
            _sync(o)
        elif int(o.get("esc_raw") or 0) and _now() - int(o["created_at"]) < 3 * 86400:
            logs = esc.btnpay._call(esc.chain._rpc, "eth_getLogs", [{"fromBlock": "0x1", "toBlock": "latest", "address": esc.ADDR, "topics": [esc.T_OPENED, None, esc.ref_of(o["code"])]}])
            eid, c = esc.opened(logs or [], o)
            if eid:
                _start(o, eid, c)
    except Exception:  # noqa: BLE001  (the network is slow: the page still opens)
        pass
    return _q("SELECT * FROM fl_order WHERE id=%s", [o["id"]], one=True)


def _tx(o, role, d):
    """The page sent a transaction to the contract and tells us its number. Anyone may say so; only the chain decides."""
    if not esc.on():
        return err("Escrow is not open.", 503)
    tx = str(d.get("tx_hash") or "").strip().lower()
    if not re.fullmatch(r"0x[0-9a-f]{64}", tx):
        return err("Bad transaction hash.")
    new = not int(o.get("esc_id") or 0)
    need = esc.OPEN_CONF if new else esc.STEP_CONF
    try:
        st, conf, logs = esc.receipt(tx, need)
        if st == "failed":
            return err("The contract refused this transaction. Nothing changed. Only the gas was spent.")
        if st == "wait":
            return JsonResponse({"status": "confirming", "confirmations": conf, "need": need})
        if new:
            eid, c = esc.opened(logs, o)
            if not eid:
                return err("This transaction does not pay for this order.")
            _start(o, eid, c)
        else:
            _sync(o, logs)
    except Exception:  # noqa: BLE001
        return err("Numen network check failed, try again shortly.", 503)
    return JsonResponse({"status": "paid"})
