# -*- coding: utf-8 -*-
"""Wallet sign-in: a one-time EIP-4361 message, checked on the server.

Copied unchanged from the running server. The rest of that file (posts, comments, chat, moderation) is not in this
repository, so this excerpt is for reading and does not run by itself."""

SESSION_DAYS = 30


def wallet_of(request):
    h = request.META.get("HTTP_AUTHORIZATION", "")
    t = h[7:].strip() if h.startswith("Bearer ") else ""
    if not t:
        return ""
    r = _q("SELECT wallet, created_at FROM sg_session WHERE token=%s", [t[:64]], one=True)
    if not r or _now() - int(r["created_at"]) > SESSION_DAYS * 86400:
        return ""
    return r["wallet"]


SITE = os.environ.get("NUMN_SITE", "numn.digitalbloomco.us")


NONCE_SEC = 600


def _message(wallet, nonce):
    """EIP-4361 text. The wallet shows the site name, so a message made for one site is no use on another."""
    from eth_utils import to_checksum_address
    return ("%s wants you to sign in with your Ethereum account:\n%s\n\nSign in to NUMN. This moves no coins and gives no spending permission.\n\n"
            "URI: https://%s\nVersion: 1\nChain ID: 32026\nNonce: %s\nIssued At: %s"
            % (SITE, to_checksum_address(wallet), SITE, nonce, time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())))


@csrf_exempt
def login(request):
    """1) POST {wallet} -> {nonce, message}   2) POST {wallet, nonce, signature} -> {token}. A nonce works once, for 10 minutes."""
    if request.method != "POST":
        return err("POST only.", 405)
    d = body(request)
    wallet = str(d.get("wallet") or "").strip().lower()
    if not _ADDR.match(wallet):
        return err("That is not a 0x wallet address.")
    if not d.get("signature"):
        _q("DELETE FROM sg_nonce WHERE created_at<%s", [_now() - NONCE_SEC])
        n = secrets.token_hex(12)
        msg = _message(wallet, n)
        _q("INSERT INTO sg_nonce (nonce, wallet, message, created_at) VALUES (%s,%s,%s,%s)", [n, wallet, msg, _now()])
        return JsonResponse({"nonce": n, "message": msg})
    n, sig = str(d.get("nonce") or "")[:40], str(d.get("signature") or "").strip()[:200]
    row = _q("SELECT * FROM sg_nonce WHERE nonce=%s AND wallet=%s AND created_at>=%s", [n, wallet, _now() - NONCE_SEC], one=True)
    if not row or _q("DELETE FROM sg_nonce WHERE nonce=%s", [n]) != 1:      # used up before the check, so it can never be tried twice
        return err("Sign-in message expired. Reload the page and try again.")
    try:
        from eth_account import Account
        from eth_account.messages import encode_defunct
        who = Account.recover_message(encode_defunct(text=row["message"]), signature=sig).lower()      # our own copy of the text
    except Exception:  # noqa: BLE001
        return err("Signature could not be checked.")
    if who != wallet:
        return err("Signature does not match this wallet.")
    t = secrets.token_hex(24)
    _q("INSERT INTO sg_session (token, wallet, created_at) VALUES (%s,%s,%s)", [t, wallet, _now()])
    return JsonResponse({"token": t, "wallet": wallet})


@csrf_exempt
def logout(request):
    h = request.META.get("HTTP_AUTHORIZATION", "")
    if request.method == "POST" and h.startswith("Bearer "):
        _q("DELETE FROM sg_session WHERE token=%s", [h[7:].strip()[:64]])
    return JsonResponse({"ok": True})
