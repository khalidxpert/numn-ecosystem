/* NUMN wallet core: choosing a wallet, sign-in, the Numen network guard and the payment window. Used by every page. */
(function(){
var API = "/api/shop/drops/games/";
var BASE_HEX = "0x7d1a";
function $(id){ return document.getElementById(id); }
function esc(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return {"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]; }); }
function lsGet(k){ try { return localStorage.getItem(k); } catch(e){ return null; } }
function lsSet(k, v){ try { if (v === null) localStorage.removeItem(k); else localStorage.setItem(k, v); } catch(e){} }
function short(a){ return a ? a.slice(0, 6) + "…" + a.slice(-4) : ""; }
function fmtAmt(n){ n = Number(n) || 0; return n.toLocaleString("en-US", {maximumFractionDigits: n >= 100 ? 0 : 2}); }
var auth = {token: null, wallet: null};
try { var s = JSON.parse(lsGet("sg_auth") || "null"); if (s && s.token) auth = s; } catch(e){}
var wallet = null, listeners = [];
/* WalletConnect (Reown) for browsers without a wallet (WhatsApp, Chrome…): SafePal, Trust, MetaMask, OKX… connect by QR / app switch */
var WC_ID = "d783bff54e7d866520e51f7e7e32d5b1", wcProv = null, wcLoading = null;
/* WalletConnect that survives app switching (Telegram, WhatsApp…): wake the relay when the page comes back, retry once */
function wcRelay(){ try { return wcProv.signer.client.core.relayer; } catch(e){ return null; } }
async function wcWake(force){ var r = wcRelay(); if (!r) return; try { if (force || !r.connected){ if (r.restartTransport) await r.restartTransport(); else if (r.transportOpen) await r.transportOpen(); } } catch(e){} }
async function wcRetry(fn){
  await wcWake(false);
  try { return await fn(); } catch(e){
    var m = String(e && (e.message || e.msg || e) || "");
    if (!/publish|socket|transport|relay|stalled|closed|network|timeout/i.test(m)) throw e;
    await wcWake(true); await new Promise(function(r){ setTimeout(r, 800); });
    return await fn();
  }
}
document.addEventListener("visibilitychange", function(){ if (!document.hidden && wcProv) wcWake(true); });
/* inside Telegram: wallet links must leave Telegram's web view to reach the wallet app */
(function(){ var o = window.open; window.open = function(u){
  try { var T = window.Telegram && Telegram.WebApp; if (T && T.initData && typeof u === "string"){
    if (/^https?:/i.test(u) && u.indexOf(location.origin) !== 0){ T.openLink(u); return null; }
    if (!/^(https?|about|blob|data|javascript):/i.test(u)){ T.openLink(location.origin + "/games/open.html?u=" + encodeURIComponent(u)); return null; } } } catch(e){}
  return o.apply(window, arguments); }; })();
/* several wallet extensions in one browser: each announces itself (EIP-6963) and the person picks */
var WALLETS = [], PICK = lsGet("sg_wal") || "";
window.addEventListener("eip6963:announceProvider", function(e){
  var d = e.detail; if (!d || !d.info || !d.provider || WALLETS.some(function(x){ return x.info.rdns === d.info.rdns; })) return;
  WALLETS.push(d); if (d.info.rdns === PICK) setTimeout(restore, 0);
});
window.dispatchEvent(new Event("eip6963:requestProvider"));
function inj(){
  if (PICK === "wc") return null;
  var w = WALLETS.filter(function(x){ return x.info.rdns === PICK; })[0] || (WALLETS.length === 1 ? WALLETS[0] : null);
  return w ? w.provider : window.ethereum;
}
function setPick(v){ PICK = v || ""; lsSet("sg_wal", PICK || null); }
function choose(){
  return new Promise(function(ok, bad){
    var L = WALLETS.slice().sort(function(a, b){ return (b.info.rdns === "io.metamask") - (a.info.rdns === "io.metamask"); }), d = document.createElement("div");
    d.style.cssText = "position:fixed;inset:0;background:rgba(5,8,16,.7);display:grid;place-items:center;z-index:345;padding:14px";
    var row = "display:flex;align-items:center;gap:12px;width:100%;margin-top:8px;padding:12px;border-radius:12px;border:1px solid #334155;background:#1f2937;color:#fff;font:inherit;font-weight:700;cursor:pointer;text-align:left";
    d.innerHTML = '<div role="dialog" aria-label="Choose a wallet" style="background:#111827;color:#e5e7eb;border:1px solid #334155;border-radius:16px;padding:18px;max-width:360px;width:100%;max-height:90vh;overflow:auto;font-family:system-ui,sans-serif"><h3 style="margin:0 0 4px;font-size:18px">Choose a wallet</h3><p style="margin:0 0 6px;color:#94a3b8;font-size:14px">Use the same one every time: each wallet is a different account here.</p>'
      + L.map(function(w, i){ var ic = /^data:image\//.test(w.info.icon || "") ? w.info.icon : ""; return '<button data-w="' + i + '" style="' + row + '">' + (ic ? '<img src="' + esc(ic) + '" alt="" width="32" height="32" style="border-radius:8px">' : '<span style="font-size:24px">👛</span>') + "<span>" + esc(w.info.name) + (w.info.rdns === "io.metamask" ? '<br><small style="color:#94a3b8;font-weight:400">Best for paying in NUMN</small>' : "") + "</span></button>"; }).join("")
      + '<button data-w="wc" style="' + row + '"><span style="font-size:24px">📱</span><span>Wallet on my phone<br><small style="color:#94a3b8;font-weight:400">Scan a QR code</small></span></button>'
      + '<button data-w="x" style="width:100%;margin-top:8px;padding:10px;border:0;background:transparent;color:#94a3b8;font:inherit;cursor:pointer">Cancel</button></div>';
    d.onclick = function(ev){
      var b = ev.target.closest("[data-w]"), v = b ? b.getAttribute("data-w") : (ev.target === d ? "x" : ""); if (!v) return; d.remove();
      if (v === "x"){ var e = new Error("Cancelled."); e.code = 4001; return bad(e); }
      setPick(v === "wc" ? "wc" : L[+v].info.rdns); fresh = Date.now(); ok();
    };
    document.body.appendChild(d);
  });
}
function eth(){
  if (inj()) return inj();
  if (!wcProv) return null;
  return {request: function(a){ return wcRetry(function(){ return wcProv.request(a); }); },
          on: function(){ return wcProv.on.apply(wcProv, arguments); },
          removeListener: function(){ return wcProv.removeListener && wcProv.removeListener.apply(wcProv, arguments); }};
}
function isWC(){ return !inj() && !!wcProv; }
function loadWC(){
  if (wcLoading) return wcLoading;
  wcLoading = new Promise(function(ok, bad){
    var s = document.createElement("script"); s.src = "/games/wc.js?v=a8899207"; s.onload = ok;
    s.onerror = function(){ wcLoading = null; bad(new Error("Could not load WalletConnect. Check your internet and try again.")); };
    document.head.appendChild(s);
  }).then(function(){
    return window.SGWalletConnect.init({projectId: WC_ID, optionalChains: [1, 32026], showQrModal: true,
      rpcMap: {32026: "https://rpc.numen-network.org"},
      methods: ["eth_sendTransaction", "personal_sign", "eth_call", "eth_accounts", "eth_requestAccounts", "eth_chainId"],
      metadata: {name: "NUMN", description: "NUMN ecosystem — pay with NUMN", url: location.origin, icons: [location.origin + "/ecosystem/logo.svg"]}});
  }).then(function(p){
    wcProv = p;
    p.on("accountsChanged", function(a){ wallet = (a && a[0] || "").toLowerCase() || null; paint(); fire(); });
    p.on("disconnect", function(){ wallet = null; paint(); fire(); });
    if (p.accounts && p.accounts[0]){ wallet = p.accounts[0].toLowerCase(); paint(); fire(); }
    return p;
  });
  return wcLoading;
}
function hasWCSession(){ try { for (var i = 0; i < localStorage.length; i++){ if (/^wc@2:client/.test(localStorage.key(i))) return true; } } catch(e){} return false; }
/* readable wallet error: Error, plain object, string, nested WalletConnect error */
function errText(e, what){
  if (!e) return "Something went wrong.";
  if (typeof e === "string") return e;
  if (e.status && e.message) return e.message;          /* our own server's answer, not the wallet */
  var code = e.code != null ? e.code : (e.error && e.error.code), m = e.message || e.shortMessage || (e.error && e.error.message) || (e.data && e.data.message) || e.reason || "";
  if (code === 4001 || code === 5000 || code === 5001 || /reject|denied|cancel/i.test(m)) return "You cancelled in the wallet. Nothing was " + (what || "sent") + ".";
  if (/expired|timeout|timed out/i.test(m)) return "The wallet did not answer in time. Open your wallet app, then try again.";
  if (!m){ try { m = JSON.stringify(e).slice(0, 200); } catch(x){ m = String(e); } }
  return "Wallet error" + (code != null ? " (" + code + ")" : "") + ": " + m;
}
function hint(t){ var b = $("walletBtn"); if (b && isWC()) b.textContent = t; }
function fire(){ listeners.forEach(function(fn){ try { fn(wallet); } catch(e){} }); }
function paint(){
  var b = $("walletBtn"); if (!b) return;
  b.textContent = auth.token ? short(auth.wallet) + " ▾" : (wallet ? short(wallet) : "Connect wallet");
}
/* a payment sent just before the page was closed: hand it to the server next time */
document.addEventListener("DOMContentLoaded", function(){
  try { var p = JSON.parse(lsGet("numn_ptx") || "null"); } catch(e){ return; }
  if (!p || !p.tx) return; if (Date.now() - p.at > 2 * 86400000){ lsSet("numn_ptx", null); return; }
  (p.esc ? api("/api/shop/drops/fl/orders/" + p.code, {method: "POST", body: {action: "tx", tx_hash: p.tx}}) : api(API + "pay/" + p.code, {method: "POST", body: {tx_hash: p.tx}, noAuth: true})).then(function(s){ if (s.status === "paid") lsSet("numn_ptx", null); }).catch(function(){});
});
async function toBase(){
  await toChain();
  var id = await eth().request({method: "eth_chainId"});
  if (parseInt(id, 16) !== 32026) throw new Error("Your wallet is not on the Numen network. Switch it to Numen (chain 32026) and try again. Nothing was sent.");
}
async function toChain(){
  try { await eth().request({method: "wallet_switchEthereumChain", params: [{chainId: BASE_HEX}]}); }
  catch(e){ if (e && (e.code === 4902 || /Unrecognized/i.test(e.message || ""))) await eth().request({method: "wallet_addEthereumChain", params: [{chainId: BASE_HEX, chainName: "Numen", nativeCurrency: {name: "NUMN", symbol: "NUMN", decimals: 18}, rpcUrls: ["https://rpc.numen-network.org"]}]}); }
}
function openIn(){
  /* no wallet in this browser (WhatsApp, Chrome…): offer to reopen this same page inside a wallet app */
  var here = location.href.replace(/^https?:\/\//, ""), full = location.href, e = encodeURIComponent(full);
  var apps = [["🦊 MetaMask", "https://link.metamask.io/dapp/" + here], ["🛡 Trust Wallet", "https://link.trustwallet.com/open_url?coin_id=60&url=" + e],
              ["🔵 Coinbase Wallet", "https://go.cb-w.com/dapp?cb_url=" + e],
              ["⚫ OKX Wallet", "https://web3.okx.com/download?deeplink=" + encodeURIComponent("okx://wallet/dapp/url?dappUrl=" + e)]];
  var d = document.createElement("div");
  d.style.cssText = "position:fixed;inset:0;background:rgba(5,8,16,.7);display:grid;place-items:center;z-index:330;padding:14px";
  d.innerHTML = '<div style="background:#111827;color:#e5e7eb;border:1px solid #334155;border-radius:16px;padding:18px;max-width:380px;width:100%;font-family:system-ui,sans-serif">'
    + '<h3 style="margin:0 0 6px;font-size:18px">Open in your wallet app</h3>'
    + '<p style="margin:0 0 12px;color:#94a3b8;font-size:14px">This browser has no crypto wallet. Tap your wallet below — this page opens inside it, then tap Connect.</p>'
    + apps.map(function(a){ return '<a href="' + a[1] + '" style="display:block;text-align:center;padding:12px;margin-top:8px;border-radius:10px;background:#1f2937;color:#fff;text-decoration:none;font-weight:700">' + a[0] + "</a>"; }).join("")
    + '<button data-sp style="width:100%;margin-top:8px;padding:12px;border-radius:10px;border:0;background:#4A21EF;color:#fff;font:inherit;font-weight:700;cursor:pointer">🟪 SafePal</button>'
    + '<div data-spx hidden style="margin-top:8px;font-size:13px;color:#cbd5e1;background:#0b1220;border:1px solid #334155;border-radius:10px;padding:10px">Link copied ✅<br>1. Open the <b>SafePal</b> app<br>2. Tap <b>DApps</b> (or Explore) → the search/URL bar at the top<br>3. <b>Paste</b> the link and open it<br>4. Tap <b>Connect wallet</b> on the page</div>'
    + '<button data-cp style="width:100%;margin-top:10px;padding:11px;border-radius:10px;border:1px solid #475569;background:transparent;color:#e5e7eb;font:inherit;cursor:pointer">📋 Copy link (paste it in your wallet\'s browser)</button>'
    + '<button data-x style="width:100%;margin-top:8px;padding:10px;border-radius:10px;border:0;background:transparent;color:#94a3b8;font:inherit;cursor:pointer">Close</button></div>';
  d.onclick = function(ev){ var t = ev.target;
    if (t === d || t.hasAttribute("data-x")) d.remove();
    if (t.hasAttribute("data-sp")) { var box = d.querySelector("[data-spx]"); box.hidden = false;
      (navigator.clipboard ? navigator.clipboard.writeText(full) : Promise.reject()).catch(function(){ box.innerHTML = "Copy this link, then open SafePal → DApps → paste it:<br><code style=\"word-break:break-all\">" + full + "</code>"; }); }
    if (t.hasAttribute("data-cp")) { (navigator.clipboard ? navigator.clipboard.writeText(full) : Promise.reject()).then(function(){ t.textContent = "✅ Copied — open your wallet app's browser and paste it"; }).catch(function(){ prompt("Copy this link:", full); }); } };
  document.body.appendChild(d);
}
var heard = [];
function hear(p){
  if (!p || !p.on || heard.indexOf(p) >= 0) return; heard.push(p);
  p.on("accountsChanged", function(a){ if (p !== inj()) return; wallet = (a && a[0] || "").toLowerCase() || null; paint(); fire(); });
}
function restore(){          /* page opened again: read the account of the wallet that was picked, without a popup */
  var p = inj(); if (!p || !p.request || lsGet("sg_disc") || wallet || (WALLETS.length > 1 && !WALLETS.some(function(x){ return x.info.rdns === PICK; }))) return;
  p.request({method: "eth_accounts"}).then(function(a){ if (a && a[0]){ wallet = a[0].toLowerCase(); paint(); fire(); } }).catch(function(){}); hear(p);
}
async function connect(){
  lsSet("sg_disc", null);
  if (WALLETS.length > 1 && !(PICK === "wc" || WALLETS.some(function(x){ return x.info.rdns === PICK; }))) await choose();
  if (!inj()){
    var p = await loadWC();
    if (!p.session || !(p.accounts && p.accounts[0])) await wcRetry(function(){ return p.connect(); });
    wallet = (p.accounts && p.accounts[0] || "").toLowerCase() || null;
    paint(); fire(); return wallet;
  }
  var a;
  try { a = await eth().request({method: "eth_requestAccounts"}); } catch(e){ if (WALLETS.length > 1){ setPick(""); fresh = 0; } throw e; }     /* refused: ask again which wallet */
  wallet = (a && a[0] || "").toLowerCase() || null; hear(eth());
  paint(); fire(); return wallet;
}
var fresh = 0;          /* the wallet was picked a moment ago */
async function signIn(){
  if (WALLETS.length > 1 && !auth.token && Date.now() - fresh > 120000){ wallet = null; setPick(""); }
  var w = wallet || await connect();
  var q = await api(API + "login", {method: "POST", body: {wallet: w}, noAuth: true}), msg = q.message;
  if (msg.indexOf(location.host + " wants you to sign in") !== 0 || msg.toLowerCase().indexOf("\n" + w + "\n") < 0) throw new Error("The sign-in message is not for this site and wallet. Nothing was signed.");
  var hex = "0x" + Array.from(new TextEncoder().encode(msg)).map(function(b){ return b.toString(16).padStart(2, "0"); }).join("");
  hint("Approve in your wallet app…");
  var sig;
  try { sig = await eth().request({method: "personal_sign", params: [hex, w]}); }
  catch(e){ if (WALLETS.length > 1){ wallet = null; setPick(""); fresh = 0; paint(); } throw e; }      /* refused: next time ask which wallet again */
  var lb = {wallet: w, nonce: q.nonce, signature: sig}, r;
  r = await api(API + "login", {method: "POST", body: lb, noAuth: true});
  auth = {token: r.token, wallet: r.wallet}; lsSet("sg_auth", JSON.stringify(auth)); paint(); fire();
  return auth;
}
/* wallet menu: copy / change / disconnect (WALLET_MENU_V1) */
async function disconnect(){
  signOut(); wallet = null; setPick(""); lsSet("sg_disc", "1"); try { localStorage.removeItem("walletconnect"); } catch(e){}
  paint(); fire(); setTimeout(function(){ location.reload(); }, 150);
}
async function changeWallet(){
  if (WALLETS.length > 1){
    if (isWC()){ try { await wcProv.disconnect(); } catch(e){} }
    await choose(); wallet = null; auth = {token: null, wallet: null}; lsSet("sg_auth", null); paint();
    await connect(); await signIn(); location.reload(); return;
  }
  if (isWC() || (!inj() && wcProv)){
    try { await wcProv.disconnect(); } catch(e){}
    wallet = null; auth = {token: null, wallet: null}; lsSet("sg_auth", null); paint();
    await connect(); await signIn(); location.reload(); return;
  }
  if (!inj()){ await connect(); await signIn(); location.reload(); return; }
  var before = wallet || auth.wallet;
  try { await eth().request({method: "wallet_requestPermissions", params: [{eth_accounts: {}}]}); }
  catch(e){ if (e && e.code === 4001) throw e;
    return ask({title: "Change wallet", alert: true, text: "Switch to the other account inside your wallet app, then come back and tap Connect wallet. (This wallet app does not let the page open its account picker.)"}).then(function(){ wallet = null; auth = {token: null, wallet: null}; lsSet("sg_auth", null); paint(); }); }
  var a = await eth().request({method: "eth_requestAccounts"});
  wallet = (a && a[0] || "").toLowerCase() || null;
  auth = {token: null, wallet: null}; lsSet("sg_auth", null); paint();
  await signIn(); if (wallet !== before) location.reload();
}
function walletMenu(){
  var w = auth.wallet || wallet, d = document.createElement("div");
  d.style.cssText = "position:fixed;inset:0;background:rgba(5,8,16,.6);display:grid;place-items:center;z-index:340;padding:14px";
  var btn = "width:100%;margin-top:8px;padding:12px;border-radius:10px;font:inherit;font-weight:700;cursor:pointer;";
  d.innerHTML = '<div style="background:#111827;color:#e5e7eb;border:1px solid #334155;border-radius:16px;padding:18px;max-width:360px;width:100%;font-family:system-ui,sans-serif">'
    + '<h3 style="margin:0 0 4px;font-size:17px">Your wallet</h3>'
    + '<div style="font-size:12px;color:#94a3b8;word-break:break-all;background:#0b1220;border:1px solid #1f2937;border-radius:10px;padding:9px;margin-top:6px">' + w + '</div>'
    + '<div style="font-size:12px;color:#22c55e;margin-top:6px">● Signed in on Numen' + (isWC() ? " (WalletConnect)" : "") + '</div>'
    + '<button data-cp style="' + btn + 'border:1px solid #475569;background:transparent;color:#e5e7eb">📋 Copy address</button>'
    + '<button data-ch style="' + btn + 'border:0;background:#0ea5e9;color:#fff">🔄 Change wallet</button>'
    + '<button data-dc style="' + btn + 'border:0;background:#dc2626;color:#fff">⏏ Disconnect</button>'
    + '<button data-x style="' + btn + 'border:0;background:transparent;color:#94a3b8;font-weight:400">Close</button></div>';
  d.onclick = async function(ev){ var t = ev.target.closest("button") || ev.target;
    if (t === d || t.hasAttribute("data-x")) return d.remove();
    if (t.hasAttribute("data-cp")) { (navigator.clipboard ? navigator.clipboard.writeText(w) : Promise.reject()).then(function(){ t.textContent = "✅ Copied"; }).catch(function(){ prompt("Your wallet address:", w); }); }
    if (t.hasAttribute("data-dc")) { d.remove(); disconnect(); }
    if (t.hasAttribute("data-ch")) { d.remove();
      try { await changeWallet(); } catch(e){ ask({title: "Wallet", text: errText(e, "changed"), alert: true}); paint(); } }
  };
  document.body.appendChild(d);
}
function signOut(){ if (auth.token) fetch(API + "logout", {method: "POST", keepalive: true, headers: {"Authorization": "Bearer " + auth.token}}).catch(function(){});
  auth = {token: null, wallet: null}; lsSet("sg_auth", null); if (wcProv && wcProv.session){ try { wcProv.disconnect(); } catch(e){} } paint(); }
/* drop the login only when the session itself is dead, never because one module said 401 */
var _sso = 0;
async function checkSession(){
  if (Date.now() - _sso < 15000) return; _sso = Date.now();
  try {
    var r = await fetch("/api/shop/drops/gpx/whoami", {headers: {"Accept": "application/json", "Authorization": "Bearer " + auth.token}});
    var j = await r.json();
    if (j && j.ok === false){ auth = {token: null, wallet: null}; lsSet("sg_auth", null); paint(); fire(); }
  } catch(e){}
}
window.addEventListener("storage", function(e){ if (e.key === "sg_auth"){ try { var s = JSON.parse(e.newValue || "null"); auth = s && s.token ? s : {token: null, wallet: null}; paint(); fire(); } catch(x){} } });
async function api(path, o){
  o = o || {};
  path = path.replace(/^\/api\/v1\/games\//, API).replace(/^\/api\/v1\/pay\/(SG-)/, API + "pay/$1").replace(/^\/api\/v1\//, "/api/shop/drops/card/");
  var h = {"Accept": "application/json"}, b = o.body;
  if (b && !(b instanceof FormData)){ h["Content-Type"] = "application/json"; b = JSON.stringify(b); }
  if (!o.noAuth && auth.token) h["Authorization"] = "Bearer " + auth.token;
  var r = await fetch(path, {method: o.method || "GET", headers: h, body: b});
  var j = null; try { j = await r.json(); } catch(e){}
  if (r.status === 401 && !o.noAuth && auth.token){ await checkSession(); }
  if (!r.ok){ var e = new Error((j && j.detail) || ("Request failed (" + r.status + ")")); e.status = r.status; e.data = j; throw e; }
  return j;
}
function ask(o){
  return new Promise(function(done){
    var d = document.createElement("div");
    d.style.cssText = "position:fixed;inset:0;background:rgba(5,8,16,.6);display:grid;place-items:center;z-index:300;padding:16px";
    d.innerHTML = '<div style="background:#111827;color:#e5e7eb;border:1px solid #334155;border-radius:16px;padding:18px;max-width:360px;width:100%;font-family:inherit">'
      + (o.icon ? '<div style="font-size:28px">' + esc(o.icon) + "</div>" : "")
      + (o.title ? '<h3 style="margin:6px 0 6px;font-size:18px">' + esc(o.title) + "</h3>" : "")
      + '<p style="margin:0 0 14px;color:#cbd5e1">' + esc(o.text || "") + "</p>"
      + '<div style="display:flex;gap:8px;justify-content:flex-end">'
      + (o.alert ? "" : '<button data-a="0" style="padding:9px 14px;border-radius:10px;border:1px solid #475569;background:transparent;color:#e5e7eb;font:inherit;cursor:pointer">Cancel</button>')
      + '<button data-a="1" style="padding:9px 14px;border-radius:10px;border:0;background:#15a9f6;color:#fff;font:inherit;font-weight:700;cursor:pointer">' + esc(o.ok || "OK") + "</button></div></div>";
    d.onclick = function(e){ var a = e.target.getAttribute && e.target.getAttribute("data-a"); if (a !== null && a !== undefined){ d.remove(); done(a === "1"); } };
    document.body.appendChild(d);
  });
}
/* Escrow contract calls. Every step is a transaction that you approve in your own wallet. The source of the contract is in the public repository. */
var ESC = {"open": "0x27cfc888", "deliver": "0x3bd5d173", "sendBack": "0x421b79a6", "accept": "0x19b05f49", "refund": "0x278ecde1", "claim": "0x379607f5", "cancelLate": "0x9e3ab64c", "dispute": "0x86d6282c", "resolve": "0xd1691a6f", "splitStale": "0x62609ac2", "arbiter": "0xfe25e00a", "feeReceiver": "0xb3f00674"};
function word(v){ v = typeof v === "string" && /^0x/.test(v) ? v.slice(2).toLowerCase() : BigInt(v).toString(16); return v.padStart(64, "0"); }
async function escSend(to, fn, args, value){
  if (!eth()) await connect();
  var e = eth(), a = await e.request({method: "eth_requestAccounts"}), user = (a && a[0] || "").toLowerCase();
  if (auth.wallet && user !== auth.wallet) throw new Error("Your wallet is open on " + short(user) + ", but you are signed in as " + short(auth.wallet) + ". Switch the account in your wallet and try again. Nothing was sent.");
  if (!ESC[fn] || !/^0x[0-9a-f]{40}$/i.test(to || "")) throw new Error("Escrow is not open. Nothing was sent.");
  await toBase();
  var t = {from: user, to: to, data: ESC[fn] + args.map(word).join("")}; if (value) t.value = "0x" + BigInt(value).toString(16);
  return e.request({method: "eth_sendTransaction", params: [t]});
}
/* NUMN payment popup: DV.pay.open({title, note, intent: async () => quote, onPaid}) */
var pay = (function(){
  var timer = null, cur = null;
  function modal(){
    var m = $("sgPay"); if (m) return m;
    m = document.createElement("div"); m.id = "sgPay";
    m.style.cssText = "position:fixed;inset:0;background:rgba(5,8,16,.65);display:none;place-items:center;z-index:310;padding:14px";
    m.innerHTML = '<div style="background:#111827;color:#e5e7eb;border:1px solid #334155;border-radius:16px;padding:18px;max-width:380px;width:100%;max-height:92vh;overflow:auto">'
      + '<h3 id="sgPayT" style="margin:0 0 4px;font-size:18px"></h3><p id="sgPayN" style="margin:0 0 12px;color:#94a3b8;font-size:14px"></p><div id="sgPayB"></div>'
      + '<button data-x style="width:100%;margin-top:12px;padding:10px;border-radius:10px;border:1px solid #475569;background:transparent;color:#e5e7eb;font:inherit;cursor:pointer">Close</button></div>';
    document.body.appendChild(m);
    m.addEventListener("click", function(e){ if (e.target === m || (e.target.hasAttribute && e.target.hasAttribute("data-x"))) close(); });
    return m;
  }
  function close(){ var m = $("sgPay"); if (m) m.style.display = "none"; clearInterval(timer); }
  function msg(t, k){ var el = $("sgPayM"); if (!el) return; el.style.color = k === "err" ? "#f87171" : k === "ok" ? "#4ade80" : "#fbbf24"; el.innerHTML = t || ""; }
  var B = "width:100%;margin-top:8px;padding:11px;border-radius:10px;font:inherit;font-weight:700;cursor:pointer;";
  function done(s){ clearInterval(timer); lsSet("numn_ptx", null); msg("✅ Paid — thank you!", "ok"); var cb = cur && cur.onPaid; setTimeout(function(){ close(); if (cb) cb(s); }, 1300); }
  async function check(p, tx){
    if (p.escrow){
      if (!tx) return false;
      var r = await api("/api/shop/drops/fl/orders/" + p.code, {method: "POST", body: {action: "tx", tx_hash: tx}});
      if (r.status === "paid"){ done(r); return true; }
      msg("Payment found — confirming on Numen (" + (r.confirmations || 0) + "/" + (r.need || 6) + ")…"); return false;
    }
    var s = tx ? await api(API + "pay/" + p.code, {method: "POST", body: {tx_hash: tx}, noAuth: true}) : await api(API + "pay/" + p.code, {noAuth: true});
    if (s.status === "paid"){ done(s); return true; }
    if (s.status === "confirming") msg("Payment found — confirming on Numen (" + (s.confirmations || 0) + "/" + (s.need || 5) + ")…");
    else if (s.status === "expired"){ clearInterval(timer); msg("This price quote expired. Close and try again.", "err"); }
    return false;
  }
  async function payWallet(p, btn){
    btn.disabled = true;
    try {
      if (!eth()) await connect();
      var e = eth();
      var a = await e.request({method: "eth_requestAccounts"}), user = (a && a[0] || "").toLowerCase();
      if (auth.wallet && user !== auth.wallet) throw new Error("Your wallet is open on " + short(user) + ", but you are signed in as " + short(auth.wallet) + ". Switch the account in your wallet and try again. Nothing was sent.");
      await toBase();
      var pad = function(h){ return h.replace(/^0x/, "").toLowerCase().padStart(64, "0"); };
      var bal = BigInt(await e.request({method: "eth_getBalance", params: [user, "latest"]}) || "0x0");
      if (bal < BigInt(p.amount_raw)) throw new Error("You need " + esc(p.amount_ui) + " NUMN; this wallet has " + (Number(bal) / 1e18).toFixed(2) + ' NUMN.');
      msg(isWC() ? "Open your wallet app and approve the payment…" : "Approve the payment in your wallet…");
      var tx = p.escrow ? await escSend(p.escrow, "open", [p.ref, p.seller, p.work_days, p.revisions], p.amount_raw)
        : await e.request({method: "eth_sendTransaction", params: [{from: user, to: p.receiver, value: "0x" + BigInt(p.amount_raw).toString(16)}]});
      lsSet("numn_ptx", JSON.stringify({code: p.code, tx: tx, at: Date.now(), esc: !!p.escrow})); msg("Sent — confirming on Numen (about a minute)…");
      for (var k = 0; k < 40; k++){ await new Promise(function(r){ setTimeout(r, 6000); }); try { if (await check(p, tx)) return; } catch(x){ if (p.escrow && x.status === 400) throw x; } }
    } catch(x){ msg(esc(errText(x, "charged")), "err"); }
    btn.disabled = false;
  }
  function render(p){
    $("sgPayB").innerHTML = '<div style="text-align:center;margin:4px 0 12px"><b style="font-size:26px">' + esc(p.amount_ui) + ' NUMN</b><br><small style="color:#94a3b8">= $' + esc(p.usd) + " · price locked 30 min</small></div>"
      + '<button id="sgPW" style="' + B + 'border:0;background:#15a9f6;color:#fff">Pay with my wallet</button>'
      + '<button hidden id="sgPQ" style="' + B + 'border:1px solid #475569;background:transparent;color:#e5e7eb">Pay by QR (any wallet)</button>'
      + '<div id="sgPQB" style="text-align:center;margin-top:10px" hidden></div>'
      + '<input id="sgPTx" placeholder="Or paste the transaction hash 0x…" style="width:100%;box-sizing:border-box;margin-top:10px;padding:10px;border-radius:10px;border:1px solid #334155;background:transparent;color:inherit;font:inherit">'
      + '<button id="sgPC" style="' + B + 'border:1px solid #475569;background:transparent;color:#e5e7eb">✅ I have paid — check now</button>'
      + '<p id="sgPayM" style="min-height:1.2em;margin:10px 0 0;font-size:14px"></p>'
      + '<p style="color:#94a3b8;font-size:12px;margin:8px 0 0">' + (p.escrow ? 'The coins go to the escrow contract <code style="word-break:break-all">' + esc(p.escrow) + '</code>, not to us. <a href="/escrow/" target="_blank" style="color:#7cc8ff">How it works</a>' : 'Pay from the wallet you signed in with, on the Numen network.') + '</p>';
    $("sgPW").onclick = function(){ payWallet(p, this); };
    $("sgPC").onclick = function(){ var tx = ($("sgPTx").value || "").trim(); msg("Checking Numen…"); check(p, tx).then(function(ok){ if (!ok && !tx) msg("Not found yet — it can take a minute. We keep checking."); }).catch(function(x){ msg(esc(x.message), "err"); }); };
    $("sgPQ").onclick = function(){
      var box = $("sgPQB"); box.hidden = false; var img = "";
      try { var q = qrcode(0, "M"); q.addData(p.receiver); q.make(); img = q.createDataURL(5, 2); } catch(x){}
      box.innerHTML = (img ? '<img src="' + img + '" style="width:200px;background:#fff;border-radius:8px;padding:6px" alt="QR">' : "")
        + '<p style="font-size:13px;color:#cbd5e1">Scan, choose <b>NUMN</b>, send <b>' + esc(p.amount_ui) + ' NUMN</b>.<br><code style="word-break:break-all">' + esc(p.receiver) + "</code></p>";
      msg("Waiting for your payment…");
    };
  }
  async function open(o){
    if (!PAY){ soon(); return; }
    cur = o; var m = modal(); m.style.display = "grid";
    $("sgPayT").textContent = o.title || "Pay with NUMN"; $("sgPayN").textContent = o.note || "";
    $("sgPayB").innerHTML = '<p style="color:#94a3b8">Getting the live NUMN price…</p>';
    try {
      var p = typeof o.intent === "function" ? await o.intent() : o.intent;
      if (p && p.pay) p = p.pay;
      if (p && (p.status === "paid" || p.free)){ done(p); return; }
      render(p); clearInterval(timer);
      timer = setInterval(function(){ check(p).catch(function(){}); }, 7000);
    } catch(x){ $("sgPayB").innerHTML = '<p style="color:#f87171">' + esc(x.message) + "</p>"; }
  }
  return {open: open, close: close};
})();
/* payments switch: the server says what is open (btn/config) */
var PAY = false, TIPS = false;
var CONF = fetch("/api/shop/drops/btn/config/").then(function(r){ return r.json(); }).then(function(c){ PAY = !!c.payments; TIPS = !!c.tips; return c; }).catch(function(){ return {}; });
function soon(){ return ask({icon: "⏳", title: "Coming soon", text: "Payments and tips in NUMN are not open yet. Everything else here is free to use.", alert: true}); }
document.addEventListener("click", function(e){
  if (TIPS) return;
  if (e.target.closest && e.target.closest('[data-tip],[data-tipw],#sendBtn,#gpTip,[data-a="btn"]')){ e.preventDefault(); e.stopImmediatePropagation(); soon(); }
}, true);
document.addEventListener("DOMContentLoaded", async function(){       /* honest notice: escrow is not open */
  var m = /^\/(freelance|market)\/$/.exec(location.pathname), w = document.querySelector(".wrap"); if (!m || !w) return;
  if (m[1] === "freelance" && (await CONF).escrow) return;
  var d = document.createElement("div"); d.style.cssText = "border:1px solid #b45309;background:#2a1d08;color:#fde68a;border-radius:12px;padding:10px 14px;margin:0 0 12px;font-size:14px;line-height:1.5";
  d.innerHTML = m[1] === "freelance" ? "<b>Paying for orders in NUMN is not open yet.</b> You can post gigs and jobs and chat for free. Do not send coins to anyone in advance. When escrow opens, the freelancer gets the price minus a <b>10% fee</b>."
    : '<b>Paying for orders in NUMN is not open yet.</b> Cash on delivery works where the shop offers it. A starter shop with 10 products is free, and so is the <a href="/market/brand/" style="color:#fff">brand kit</a>. Supplier plans: Gold $5 for 30 days, 100 products; Platinum $15 for 30 days, 1,000 products. When escrow opens, the seller gets the price minus a <b>10% fee</b>. Do not send coins to anyone in advance.';
  w.insertBefore(d, w.children[1] || null);
});
(function(){ var s = document.createElement("style"); s.textContent = ".sctop>.sccb[title^=Cart],#payQr,#tabs [data-t=cart].btn:not(.shopcart),div:has(>div>#avBbtn),#callA,#callV,.scib[title$=' call']{display:none!important}"; document.head.appendChild(s); })();
function show(el, text, kind){ el = typeof el === "string" ? $(el) : el; if (!el) return; if (!text){ el.className = "msg"; el.innerHTML = ""; return; } el.className = "msg show " + (kind || ""); el.innerHTML = text; }
window.DV = {
  show: show, setProfile: function(){}, waitForWallet: connect,
  $: $, esc: esc, lsGet: lsGet, lsSet: lsSet, short: short, fmtAmt: fmtAmt,
  disconnect: disconnect, changeWallet: changeWallet, walletMenu: walletMenu,
  onChange: function(fn){ listeners.push(fn); if (wallet) fn(wallet); },
  get wallet(){ return wallet; }, get auth(){ return auth; },
  signIn: signIn, signOut: signOut, api: api, pay: pay, openInWallet: openIn,
  provider: async function(){ if (!eth()) await connect(); else if (isWC() && !wallet) await connect(); return eth(); },
  escrow: escSend, isWalletConnect: isWC, toBase: toBase, errText: errText,
  confirm: function(t, o){ o = o || {}; o.text = t; return ask(o); },
  alert: function(t, o){ o = o || {}; o.text = t; o.alert = true; return ask(o); }
};
document.addEventListener("DOMContentLoaded", function(){
  paint();
  var b = $("walletBtn");
  if (b) b.onclick = async function(){
    if (auth.token && (!wallet || auth.wallet === wallet)) return walletMenu();
    try { if (!auth.token && WALLETS.length > 1){ await signIn(); return; } if (!wallet) await connect(); if (!auth.token || auth.wallet !== wallet) await signIn(); }
    catch(e){ ask({title: "Wallet", text: e.code === 4001 ? "You cancelled in the wallet." : (e.message || "Wallet error"), alert: true}); }
  };
  if (!inj() && hasWCSession()) loadWC().catch(function(){});   /* restore a WalletConnect session */
  setTimeout(restore, 60);
});
})();
