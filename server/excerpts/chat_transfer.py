# -*- coding: utf-8 -*-
"""NUMN sent in a chat. The sender has already sent it from their wallet; this only checks it.

Copied unchanged from the running server. The rest of that file (posts, comments, chat, moderation) is not in this
repository, so this excerpt is for reading and does not run by itself."""

@csrf_exempt
def transfer(request):
    """POST {to, tx_hash, note}: the sender already sent NUMN from their own wallet; we check it on Numen and post it."""
    w = _me(request)
    if not w:
        return err("Sign in with your wallet first.", 401)
    if not btnpay.TIPS:
        return err(btnpay.SOON, 503)
    d = body(request)
    to = _find(d.get("to"))
    tx = _s(d.get("tx_hash"), 70).lower()
    if not to or to == w:
        return err("Pick who to send to.")
    if not re.fullmatch(r"0x[0-9a-f]{64}", tx):
        return err("Bad transaction hash.")
    old = _q("SELECT * FROM so_msg WHERE tx=%s", [tx], one=True)
    if old:
        if old["sender"] == w and old["recipient"] == to:
            return JsonResponse({"status": "done", "message": _row(old, w)})
        return err("This transaction was already used.")
    if btnpay.used(tx):
        return err("This transaction was already used.")
    try:
        r = btnpay._call(chain.verify_transfer, tx, to, btnpay.BTN_ADDR, min_conf=btnpay.MIN_CONF)
    except Exception:  # noqa: BLE001
        return err("Numen network check failed, try again shortly.", 503)
    st = r.get("status")
    if st in ("not_found", "pending"):
        return JsonResponse({"status": "confirming", "confirmations": r.get("confirmations", 0), "need": btnpay.MIN_CONF})
    if st in ("bad_hash", "reverted", "no_match") or "amount_raw" not in r:
        return err({"bad_hash": "Bad transaction hash.", "reverted": "That transaction failed on-chain.",
                    "no_match": "No NUMN went to this person in that transaction."}.get(st, "Transfer not valid."))
    amt = int(r["amount_raw"])
    note = _s(d.get("note"), 200)
    frm = (r.get("from") or "").lower()
    if frm != w:                            # otherwise anyone could claim a stranger's payment as their own
        return err("That transaction was not sent from your signed-in wallet.")
    try:
        with transaction.atomic():
            btnpay.claim(tx)
            mid = _send(w, to, "btn", note, tx, str(amt))
    except Exception:  # noqa: BLE001
        return err("This transaction was already used.")
    ui = format((Decimal(amt) / Decimal(10) ** 18).normalize(), "f")
    notify([to], "💸 You received %s NUMN" % ui, "From %s%s" % (who(w)["label"], (" — " + note) if note else ""), "/chat/?u=" + w, "transfer")
    return JsonResponse({"status": "done", "message": _row(_q("SELECT * FROM so_msg WHERE id=%s", [mid], one=True), w)})
