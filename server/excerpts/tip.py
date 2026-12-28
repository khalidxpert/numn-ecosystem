# -*- coding: utf-8 -*-
"""Tip on a post. The reader has already sent NUMN from their wallet to the author; this only checks it.

Copied unchanged from the running server. The rest of that file (posts, comments, chat, moderation) is not in this
repository, so this excerpt is for reading and does not run by itself."""

@csrf_exempt
def tip(request, pid):
    """POST {tx_hash}: the reader already sent NUMN from their wallet to the author; we check it on Numen."""
    me = _me(request)
    if not me:
        return err("Sign in with your wallet first.", 401)
    if not btnpay.TIPS:
        return err(btnpay.SOON, 503)
    p = _q("SELECT * FROM fd_post WHERE id=%s AND deleted_at=0", [int(pid)], one=True)
    if not p:
        return err("Post not found.", 404)
    if p["wallet"] == me:
        return err("You can't tip your own post.")
    tx = _s(body(request).get("tx_hash"), 70).lower()
    if not re.fullmatch(r"0x[0-9a-f]{64}", tx):
        return err("Bad transaction hash.")
    if btnpay.used(tx):
        return err("This transaction was already used.")
    try:
        r = btnpay._call(chain.verify_transfer, tx, p["wallet"], btnpay.BTN_ADDR, min_conf=btnpay.MIN_CONF)
    except Exception:  # noqa: BLE001
        return err("Numen network check failed, try again shortly.", 503)
    st = r.get("status")
    if st in ("not_found", "pending"):
        return JsonResponse({"status": "confirming", "confirmations": r.get("confirmations", 0), "need": btnpay.MIN_CONF})
    if st in ("bad_hash", "reverted", "no_match") or "amount_raw" not in r:
        return err({"bad_hash": "Bad transaction hash.", "reverted": "That transaction failed on-chain.",
                    "no_match": "No NUMN went to the author in that transaction."}.get(st, "Tip not valid."))
    if (r.get("from") or "").lower() != me:
        return err("That transaction was not sent from your signed-in wallet.")
    amt = int(r["amount_raw"])
    try:
        with transaction.atomic():
            btnpay.claim(tx)
            _q("INSERT INTO fd_tip (tx, post_id, from_w, to_w, amount_raw, created_at) VALUES (%s,%s,%s,%s,%s,%s)",
               [tx, p["id"], me, p["wallet"], str(amt), _now()])
            tot = sum(int(t["amount_raw"]) for t in _q("SELECT amount_raw FROM fd_tip WHERE post_id=%s", [p["id"]]))
            _q("UPDATE fd_post SET tips_raw=%s WHERE id=%s", [str(tot), p["id"]])
    except Exception:  # noqa: BLE001
        return err("This transaction was already used.")
    so.notify([p["wallet"]], "💸 %s tipped you %s NUMN" % (so.who(me)["label"], _ui(amt)), (p["title"] or p["body"])[:120], "/feed/?p=%d" % p["id"], "tip")
    return JsonResponse({"status": "done", "post": _post_json(_q("SELECT * FROM fd_post WHERE id=%s", [p["id"]], one=True), me, full=True)})
