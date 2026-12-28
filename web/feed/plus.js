/* share icons: Font Awesome Free by @fontawesome, https://fontawesome.com, CC BY 4.0 */
/* NumnSocial extras: editor, @ and # tags, replies, reposts, sharing, CV profile, network, drafts, schedule, auto post.
   Editor, @ list, share row, connections and CV fields come from PenFlow. */
(function(){
"use strict";
var X = null, P = "/api/shop/drops/ns/", F = "/api/shop/drops/fd/";
function esc(s){ return String(s == null ? "" : s).replace(/[&<>"']/g, function(c){ return "&#" + c.charCodeAt(0) + ";"; }); }
function short(w){ return w.slice(0, 6) + "…" + w.slice(-4); }

/* ---- text: headings, bold, lists, links, @ and # ---- */
var RX = /(`[^`\n]+`)|\*\*([^*\n]+)\*\*|\*([^*\s][^*\n]*)\*|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|(https?:\/\/[^\s<]+)|\[\[sticker:([a-z_]+)\]\]|@(0x[0-9a-f]{40})\b|@([a-z0-9_]{3,20})\b|#([^\W\d_][\w\u00C0-\uFFFF]{1,29})/gi;
function inline(t){
  var out = "", last = 0, m; RX.lastIndex = 0;
  while ((m = RX.exec(t))){
    var before = m.index ? t.charAt(m.index - 1) : "";
    if ((m[8] || m[9] || m[10]) && /[\w@#&\/]/.test(before)) continue;
    out += esc(t.slice(last, m.index)); last = m.index + m[0].length;
    if (m[1]) out += "<code>" + esc(m[1].slice(1, -1)) + "</code>";
    else if (m[2]) out += "<strong>" + esc(m[2]) + "</strong>";
    else if (m[3]) out += "<em>" + esc(m[3]) + "</em>";
    else if (m[4]) out += '<a href="' + esc(m[5]) + '" target="_blank" rel="noopener nofollow">' + esc(m[4]) + "</a>";
    else if (m[6]) out += '<a href="' + esc(m[6]) + '" target="_blank" rel="noopener nofollow">' + esc(m[6]) + "</a>";
    else if (m[7]) out += (window.SGStickers && SGStickers.svg(m[7], 88)) || esc(m[0]);
    else if (m[8]) out += '<span class="ment" data-u="' + m[8].toLowerCase() + '">@' + short(m[8]) + "</span>";
    else if (m[9]) out += '<span class="ment" data-u="@' + m[9] + '">@' + m[9] + "</span>";
    else out += '<span class="ht" data-tag="' + esc(m[10]) + '">#' + esc(m[10]) + "</span>";
  }
  return out + esc(t.slice(last));
}
function rich(t){
  var out = "", text = false;
  String(t || "").split("\n").forEach(function(l){
    var m, b = "";
    if ((m = /^#{1,2} (.+)/.exec(l))) b = "<h4>" + inline(m[1]) + "</h4>";
    else if ((m = /^### (.+)/.exec(l))) b = "<h5>" + inline(m[1]) + "</h5>";
    else if ((m = /^> (.+)/.exec(l))) b = "<blockquote>" + inline(m[1]) + "</blockquote>";
    else if ((m = /^[-•] (.+)/.exec(l))) b = '<div class="li">• ' + inline(m[1]) + "</div>";
    else if (l === "---") b = "<hr>";
    if (b){ out += b; text = false; } else { out += (text ? "\n" : "") + inline(l); text = true; }
  });
  return out;
}

/* ---- small windows ---- */
function win(title, html){
  var d = document.createElement("div"); d.className = "modal show"; d.setAttribute("role", "dialog"); d.setAttribute("aria-label", title);
  d.innerHTML = '<div class="box"><div style="display:flex;align-items:center;gap:8px;margin-bottom:8px"><h3 style="flex:1;margin:0">' + esc(title) + '</h3><button class="btn" data-x>Close</button></div><div class="in"></div></div>';
  d.querySelector(".in").innerHTML = html; document.body.appendChild(d);
  d.addEventListener("click", function(e){ if (e.target === d || e.target.closest("[data-x]")) d.remove(); });
  d.close = function(){ d.remove(); }; return d;
}
function say(d, t, bad){ var m = d.querySelector(".msg"); if (m){ m.className = "msg " + (bad ? "err" : "ok"); m.textContent = t; } }
function person(u, right){ return '<div class="pr">' + X.avHtml(u, "s") + '<div class="t"><b data-u="' + u.wallet + '">' + esc(u.label) + "</b>" + X.badge(u) + "<small>" + esc(u.headline || (u.username ? "@" + u.username : short(u.wallet))) + "</small></div>" + (right || "") + "</div>"; }
document.addEventListener("click", function(e){ var u = e.target.closest(".modal [data-u]"); if (u && !u.closest("#mPost")) u.closest(".modal").remove(); }, true);

/* ---- share, likes, repost ---- */
function share(p){
  var url = location.origin + "/feed/?p=" + p.id, t = encodeURIComponent(p.title || (p.body || "").slice(0, 80) || "NumnSocial"), u = encodeURIComponent(url);
  var d = win("Share this post", '<div class="shr"><a target="_blank" rel="noopener" href="https://wa.me/?text=' + t + "%20" + u + '" title="WhatsApp" aria-label="WhatsApp"><svg width="30" height="30" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 448 512"><path fill="currentColor" d="M380.9 97.1c-41.9-42-97.7-65.1-157-65.1-122.4 0-222 99.6-222 222 0 39.1 10.2 77.3 29.6 111L0 480 117.7 449.1c32.4 17.7 68.9 27 106.1 27l.1 0c122.3 0 224.1-99.6 224.1-222 0-59.3-25.2-115-67.1-157zm-157 341.6c-33.2 0-65.7-8.9-94-25.7l-6.7-4-69.8 18.3 18.6-68.1-4.4-7c-18.5-29.4-28.2-63.3-28.2-98.2 0-101.7 82.8-184.5 184.6-184.5 49.3 0 95.6 19.2 130.4 54.1s56.2 81.2 56.1 130.5c0 101.8-84.9 184.6-186.6 184.6zM325.1 300.5c-5.5-2.8-32.8-16.2-37.9-18-5.1-1.9-8.8-2.8-12.5 2.8s-14.3 18-17.6 21.8c-3.2 3.7-6.5 4.2-12 1.4-32.6-16.3-54-29.1-75.5-66-5.7-9.8 5.7-9.1 16.3-30.3 1.8-3.7 .9-6.9-.5-9.7s-12.5-30.1-17.1-41.2c-4.5-10.8-9.1-9.3-12.5-9.5-3.2-.2-6.9-.2-10.6-.2s-9.7 1.4-14.8 6.9c-5.1 5.6-19.4 19-19.4 46.3s19.9 53.7 22.6 57.4c2.8 3.7 39.1 59.7 94.8 83.8 35.2 15.2 49 16.5 66.6 13.9 10.7-1.6 32.8-13.4 37.4-26.4s4.6-24.1 3.2-26.4c-1.3-2.5-5-3.9-10.5-6.6z"/></svg></a><a target="_blank" rel="noopener" href="https://t.me/share/url?url=' + u + "&text=" + t + '" title="Telegram" aria-label="Telegram"><svg width="30" height="30" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path fill="currentColor" d="M256 8a248 248 0 1 0 0 496 248 248 0 1 0 0-496zM371 176.7c-3.7 39.2-19.9 134.4-28.1 178.3-3.5 18.6-10.3 24.8-16.9 25.4-14.4 1.3-25.3-9.5-39.3-18.7-21.8-14.3-34.2-23.2-55.3-37.2-24.5-16.1-8.6-25 5.3-39.5 3.7-3.8 67.1-61.5 68.3-66.7 .2-.7 .3-3.1-1.2-4.4s-3.6-.8-5.1-.5c-2.2 .5-37.1 23.5-104.6 69.1-9.9 6.8-18.9 10.1-26.9 9.9-8.9-.2-25.9-5-38.6-9.1-15.5-5-27.9-7.7-26.8-16.3 .6-4.5 6.7-9 18.4-13.7 72.3-31.5 120.5-52.3 144.6-62.3 68.9-28.6 83.2-33.6 92.5-33.8 2.1 0 6.6 .5 9.6 2.9 2 1.7 3.2 4.1 3.5 6.7 .5 3.2 .6 6.5 .4 9.8z"/></svg></a><a target="_blank" rel="noopener" href="https://twitter.com/intent/tweet?url=' + u + "&text=" + t + '" title="X" aria-label="X"><svg width="30" height="30" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 448 512"><path fill="currentColor" d="M357.2 48L427.8 48 273.6 224.2 455 464 313 464 201.7 318.6 74.5 464 3.8 464 168.7 275.5-5.2 48 140.4 48 240.9 180.9 357.2 48zM332.4 421.8l39.1 0-252.4-333.8-42 0 255.3 333.8z"/></svg></a><a target="_blank" rel="noopener" href="https://www.facebook.com/sharer/sharer.php?u=' + u + '" title="Facebook" aria-label="Facebook"><svg width="30" height="30" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><path fill="currentColor" d="M512 256C512 114.6 397.4 0 256 0S0 114.6 0 256C0 376 82.7 476.8 194.2 504.5l0-170.3-52.8 0 0-78.2 52.8 0 0-33.7c0-87.1 39.4-127.5 125-127.5 16.2 0 44.2 3.2 55.7 6.4l0 70.8c-6-.6-16.5-1-29.6-1-42 0-58.2 15.9-58.2 57.2l0 27.8 83.6 0-14.4 78.2-69.3 0 0 175.9C413.8 494.8 512 386.9 512 256z"/></svg></a><a target="_blank" rel="noopener" href="https://www.linkedin.com/sharing/share-offsite/?url=' + u + '" title="LinkedIn" aria-label="LinkedIn"><svg width="30" height="30" aria-hidden="true" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 448 512"><path fill="currentColor" d="M416 32L31.9 32C14.3 32 0 46.5 0 64.3L0 447.7C0 465.5 14.3 480 31.9 480L416 480c17.6 0 32-14.5 32-32.3l0-383.4C448 46.5 433.6 32 416 32zM135.4 416l-66.4 0 0-213.8 66.5 0 0 213.8-.1 0zM102.2 96a38.5 38.5 0 1 1 0 77 38.5 38.5 0 1 1 0-77zM384.3 416l-66.4 0 0-104c0-24.8-.5-56.7-34.5-56.7-34.6 0-39.9 27-39.9 54.9l0 105.8-66.4 0 0-213.8 63.7 0 0 29.2 .9 0c8.9-16.8 30.6-34.5 62.9-34.5 67.2 0 79.7 44.3 79.7 101.9l0 117.2z"/></svg></a><button data-c title="Copy link" aria-label="Copy link"><svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M9 15l6-6M10.5 6.5l1.8-1.8a4.2 4.2 0 0 1 6 6l-1.8 1.8M13.5 17.5l-1.8 1.8a4.2 4.2 0 0 1-6-6l1.8-1.8"/></svg></button></div><div class="shm" role="status"></div><div hidden></div>');
  d.querySelector("[data-c]").onclick = function(){ var b = this; (navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject()).then(function(){ d.querySelector(".shm").textContent = "✅ Link copied"; }).catch(function(){ prompt("Copy this link:", url); }); };
}
async function likers(p){ var d = win("Liked by", '<p class="empty">Loading…</p>'); try { var r = await X.api(P + "likers/" + p.id); d.querySelector(".in").innerHTML = r.users.map(function(u){ return person(u); }).join("") || '<p class="empty">No likes yet.</p>'; } catch(e){ d.querySelector(".in").textContent = e.message; } }
function quote(o){
  if (o.deleted) return '<div class="qt" style="cursor:default;color:var(--muted)">This post was removed.</div>';
  return '<div class="qt" data-q="' + o.id + '"><b>' + esc(o.author.label) + "</b>" + X.badge(o.author) + ' <small style="color:var(--muted)">' + X.ago(o.created) + "</small>" + (o.title ? '<h3 style="margin:6px 0 2px">' + esc(o.title) + "</h3>" : "") + '<div class="bd">' + rich((o.body || "").slice(0, 500)) + "</div>" + (o.image ? '<img class="pi" src="' + esc(o.image) + '" alt="" loading="lazy">' : "") + "</div>";
}
async function repost(p){
  if (!(await X.needSign())) return;
  var d = win("Repost", '<textarea class="inp" maxlength="2000" placeholder="Add your thoughts (optional)" aria-label="Your thoughts"></textarea>' + quote(p) + '<div class="msg" role="status"></div><button class="btn pri" data-go style="width:100%;margin-top:10px">Repost</button>'); at(d.querySelector("textarea"));
  d.querySelector("[data-go]").onclick = async function(){ this.disabled = true; try { await X.api(F + "posts", {method: "POST", body: {repost_of: p.id, body: d.querySelector("textarea").value.trim()}}); d.close(); X.reload(); } catch(e){ say(d, e.message, 1); this.disabled = false; } };
}
function threads(l){ var kids = {}, out = []; l.forEach(function(c){ if (c.parent) (kids[c.parent] = kids[c.parent] || []).push(c); }); l.forEach(function(c){ if (!c.parent){ out.push(c); (kids[c.id] || []).forEach(function(k){ out.push(k); }); } }); return out; }

/* ---- profile ---- */
function period(r){ return [r.start, r.end].filter(Boolean).join(" – "); }
function items(l){ return l.map(function(r){ return '<div class="it"><b>' + esc(r.title || r.org) + "</b>" + (r.title && r.org ? " · " + esc(r.org) : "") + (period(r) ? "<br><small>" + esc(period(r)) + "</small>" : "") + (r.detail ? "<p>" + esc(r.detail) + "</p>" : "") + "</div>"; }).join(""); }
function cv(u, me){
  var c = u.cv || {}, h = "";
  if (c.headline) h += '<p style="font-weight:600;font-size:16px">' + esc(c.headline) + "</p>";
  var line = [c.place, c.languages].filter(Boolean).map(esc); if (c.website) line.push('<a href="' + esc(c.website) + '" target="_blank" rel="noopener nofollow">' + esc(c.website.replace(/^https?:\/\//, "")) + "</a>"); if (line.length) h += '<p style="color:var(--muted);font-size:14.5px">' + line.join(" · ") + "</p>";
  if (c.about) h += "<h4>About</h4><p>" + esc(c.about) + "</p>";
  if ((c.experience || []).length) h += "<h4>Experience</h4>" + items(c.experience);
  if ((c.education || []).length) h += "<h4>Education</h4>" + items(c.education);
  if ((c.skills || []).length) h += "<h4>Skills</h4>" + c.skills.map(function(s){ return '<span class="sk">' + esc(s) + "</span>"; }).join("");
  if (u.wallet === me) h += '<div style="margin-top:12px"><button class="btn" id="cvEd">' + (h ? "Edit profile" : "Add headline, skills and experience") + '</button> <small style="color:var(--muted)">All optional</small></div>';
  return h ? '<div class="cvb">' + h + "</div>" : "";
}
var CT = {none: "🤝 Connect", sent: "Request sent", received: "Accept request", connected: "🤝 Connected"};
function connBtn(u){ return u.conn && CT[u.conn] ? '<button class="btn" id="cnB">' + CT[u.conn] + "</button>" : ""; }
async function conn(u, action){ return (await X.api(P + "network", {method: "POST", body: {u: u, action: action}})).state; }
function bindProfile(u){
  var b = document.getElementById("cnB"), e = document.getElementById("cvEd"); if (e) e.onclick = function(){ editCv(u.cv); };
  if (b) b.onclick = async function(){
    if (!(await X.needSign())) return;
    if ((u.conn === "connected" || u.conn === "sent") && !(await DV.confirm(u.conn === "sent" ? "Take back your request?" : "Remove this connection?", {ok: "Remove"}))) return;
    try { u.conn = await conn(u.wallet, u.conn === "none" ? "connect" : u.conn === "received" ? "accept" : "remove"); b.textContent = CT[u.conn]; } catch(x){ DV.alert(x.message); } };
}
function editCv(c){
  function rows(k){ return '<div data-k="' + k + '"></div><button class="btn" type="button" data-add="' + k + '" style="margin-top:8px">+ Add</button>'; }
  var d = win("Your profile", '<p style="color:var(--muted);margin:0">Fill in only what you want people to see. Your wallet stays your identity.</p><label>Headline<input class="inp" id="vH" maxlength="160" placeholder="e.g. Web developer and NUMN miner"></label><label>About<textarea class="inp" id="vA" maxlength="3000"></textarea></label><label>Skills, with commas<input class="inp" id="vS" maxlength="400"></label><label>City, country<input class="inp" id="vP" maxlength="80"></label><label>Languages<input class="inp" id="vL" maxlength="160"></label><label>Website<input class="inp" id="vW" maxlength="200" inputmode="url"></label><label>Experience</label>' + rows("experience") + "<label>Education</label>" + rows("education") + '<div class="msg" role="status"></div><button class="btn pri" data-go style="width:100%;margin-top:12px">Save</button>');
  var g = function(i){ return d.querySelector("#" + i); }; g("vH").value = c.headline; g("vA").value = c.about; g("vS").value = c.skills.join(", "); g("vP").value = c.place; g("vL").value = c.languages; g("vW").value = c.website;
  function add(k, r){ var e = document.createElement("div"); e.className = "rw"; r = r || {}; var ed = k === "education";
    e.innerHTML = [["title", ed ? "Degree or course" : "Role", "w"], ["org", ed ? "School" : "Company", "w"], ["start", "From (year)", ""], ["end", "To (year or now)", ""], ["detail", "Details", "w"]].map(function(f){ return '<input class="inp ' + f[2] + '" data-f="' + f[0] + '" maxlength="' + (f[0] === "detail" ? 400 : 100) + '" placeholder="' + f[1] + '" aria-label="' + f[1] + '">'; }).join("") + '<button class="btn w" type="button">Remove</button>';
    e.querySelectorAll("[data-f]").forEach(function(i){ i.value = r[i.dataset.f] || ""; }); e.querySelector("button").onclick = function(){ e.remove(); }; d.querySelector('[data-k="' + k + '"]').appendChild(e); }
  ["experience", "education"].forEach(function(k){ (c[k] || []).forEach(function(r){ add(k, r); }); d.querySelector('[data-add="' + k + '"]').onclick = function(){ add(k); }; });
  function read(k){ return Array.prototype.map.call(d.querySelectorAll('[data-k="' + k + '"] .rw'), function(e){ var r = {}; e.querySelectorAll("[data-f]").forEach(function(i){ r[i.dataset.f] = i.value; }); return r; }); }
  d.querySelector("[data-go]").onclick = async function(){ try { await X.api(P + "profile", {method: "POST", body: {headline: g("vH").value, about: g("vA").value, skills: g("vS").value, place: g("vP").value, languages: g("vL").value, website: g("vW").value, experience: read("experience"), education: read("education")}}); d.close(); X.openUser(X.me()); } catch(e){ say(d, e.message, 1); } };
}

/* ---- network + writers tabs ---- */
async function network(){
  var L = X.list; L.innerHTML = '<p class="empty">Loading…</p>';
  try { var n = await X.api(P + "network"); } catch(e){ L.innerHTML = '<p class="empty">' + (e.status === 401 ? "Connect your wallet to see your network." : esc(e.message)) + "</p>"; return; }
  function sec(t, l, b, none){ return l.length || none ? '<div class="card"><b>' + t + "</b>" + (l.map(function(u){ return person(u, b(u)); }).join("") || '<p class="empty" style="padding:14px 0">' + none + "</p>") + "</div>" : ""; }
  var bt = function(a, t, c){ return function(u){ return a.map(function(x, i){ return '<button class="btn ' + (i ? "" : c || "") + '" data-n="' + x + '" data-w="' + u.wallet + '">' + t[i] + "</button>"; }).join(" "); }; };
  L.innerHTML = sec("Requests for you", n.requests, bt(["accept", "remove"], ["Accept", "Decline"], "pri")) + sec("Your connections (" + n.people.length + ")", n.people, function(u){ return '<a class="btn" style="text-decoration:none" href="/chat/?u=' + u.wallet + '">Message</a>'; }, "No connections yet. Open someone's profile and tap Connect.") + sec("Waiting for an answer", n.sent, bt(["remove"], ["Take back"])) + sec("People who write here", n.suggest, bt(["connect"], ["Connect"], "pri"));
  L.querySelectorAll("[data-n]").forEach(function(b){ b.onclick = async function(){ b.disabled = true; try { await conn(b.dataset.w, b.dataset.n); network(); } catch(e){ DV.alert(e.message); b.disabled = false; } }; });
}
async function writers(){ var L = X.list; L.innerHTML = '<p class="empty">Loading…</p>'; try { var r = await X.api(P + "writers"); L.innerHTML = '<div class="card"><b>Most posts</b>' + (r.writers.map(function(u){ return person(u, '<span style="white-space:nowrap">' + u.posts + " post" + (u.posts === 1 ? "" : "s") + " · ❤️ " + u.likes + "</span>"); }).join("") || '<p class="empty">No posts yet.</p>') + "</div>"; } catch(e){ L.innerHTML = '<p class="empty">' + esc(e.message) + "</p>"; } }
async function tags(){ try { var r = await X.api(P + "tags"); if (!r.tags.length) return; var d = document.createElement("div"); d.className = "chips"; d.innerHTML = r.tags.map(function(t){ return '<button data-tag="' + esc(t.tag) + '">#' + esc(t.tag) + "</button>"; }).join(""); var tb = document.getElementById("tabs"); tb.parentNode.insertBefore(d, tb.nextSibling); } catch(e){} }

/* ---- @ list ---- */
var box = null, sel = 0, found = [], who = null, timer = null;
function shut(){ if (box) box.remove(); box = null; found = []; }
function draw(el, start){
  if (box) box.remove(); box = null; if (!found.length) return;
  box = document.createElement("div"); box.className = "atl"; box.innerHTML = found.map(function(u, i){ return '<button type="button" class="' + (i === sel ? "on" : "") + '">' + esc(u.label) + "<small>" + esc(u.tag.length > 20 ? short(u.tag) : "@" + u.tag) + "</small></button>"; }).join("");
  document.body.appendChild(box); var r = el.getBoundingClientRect(), top = r.bottom + scrollY + 4; if (r.bottom + box.offsetHeight > innerHeight) top = r.top + scrollY - box.offsetHeight - 4; box.style.left = Math.max(6, r.left + scrollX) + "px"; box.style.top = Math.max(scrollY + 6, top) + "px";
  box.querySelectorAll("button").forEach(function(b, i){ b.onmousedown = function(e){ e.preventDefault(); pick(el, i); }; });
}
function pick(el, i){ var c = el.selectionStart, a = el.value.slice(0, c).replace(/@[\w]*$/, "@" + found[i].tag + " "); el.value = a + el.value.slice(c); el.setSelectionRange(a.length, a.length); shut(); el.focus(); }
function at(el){
  if (!el || el._at) return; el._at = 1;
  el.addEventListener("input", function(){ var m = /(?:^|[^\w@])@(\w{0,42})$/.exec(el.value.slice(0, el.selectionStart)); clearTimeout(timer); if (!m || !(window.DV && DV.auth.token)) return shut();
    timer = setTimeout(async function(){ try { found = (await X.api(P + "mention?q=" + encodeURIComponent(m[1]))).users; } catch(e){ found = []; } sel = 0; draw(el); }, 180); });
  el.addEventListener("keydown", function(e){ if (!box) return;
    if (e.key === "ArrowDown" || e.key === "ArrowUp"){ e.preventDefault(); sel = (sel + (e.key === "ArrowDown" ? 1 : found.length - 1)) % found.length; draw(el); }
    else if (e.key === "Enter" || e.key === "Tab"){ e.preventDefault(); var k = sel; setTimeout(function(){ if (found.length) pick(el, k); }, 0); } else if (e.key === "Escape") shut(); });
  el.addEventListener("blur", function(){ setTimeout(shut, 150); });
}

/* ---- editor bar ---- */
function bar(){
  var b = document.getElementById("cBar"), t = document.getElementById("cBody"), st = null;
  function wrap(a, z){ var s = t.selectionStart, e = t.selectionEnd, x = t.value.slice(s, e); t.value = t.value.slice(0, s) + a + x + z + t.value.slice(e); t.focus(); t.setSelectionRange(s + a.length, s + a.length + x.length); }
  function line(a){ var s = t.value.lastIndexOf("\n", t.selectionStart - 1) + 1; t.value = t.value.slice(0, s) + a + t.value.slice(s); t.focus(); }
  [["B", "Bold", function(){ wrap("**", "**"); }], ["I", "Italic", function(){ wrap("*", "*"); }], ["H", "Heading", function(){ line("## "); }], ["❝", "Quote", function(){ line("> "); }], ["•", "List", function(){ line("- "); }], ["🔗", "Link", function(){ var u = prompt("Link address:", "https://"); if (u && /^https?:\/\/\S+$/.test(u)) wrap("[", "](" + u + ")"); }], ["😊", "Stickers", function(){
    if (st){ st.remove(); st = null; return; } st = document.createElement("div"); st.className = "stk"; SGStickers.list.forEach(function(s){ var k = document.createElement("button"); k.type = "button"; k.title = s.label; k.innerHTML = SGStickers.svg(s.key, 50); k.onclick = function(){ wrap("[[sticker:" + s.key + "]]", ""); }; st.appendChild(k); }); b.parentNode.insertBefore(st, t.nextSibling); }]]
  .forEach(function(x){ var k = document.createElement("button"); k.type = "button"; k.textContent = x[0]; k.title = x[1]; k.setAttribute("aria-label", x[1]); k.onclick = x[2]; b.appendChild(k); });
  t.addEventListener("focus", function(){ b.hidden = false; });
}

/* ---- drafts, schedule, auto post ---- */
function localIn(sec){ var d = new Date(sec * 1000 - new Date().getTimezoneOffset() * 60000); return d.toISOString().slice(0, 16); }
async function keep(at_){ var c = X.take(), f = new FormData(); f.append("title", c.title); f.append("body", c.body); if (c.pic) f.append("image", c.pic); else if (c.ai) f.append("ai_image", c.ai); if (at_) f.append("publish_at", at_); var r = await X.api(P + "drafts", {method: "POST", body: f}); X.clear(); return r; }
function menu(){
  var d = win("More ways to post", '<div class="shr"><button data-a="draft">Save as draft</button><button data-a="time">Schedule this post</button><button data-a="list">My drafts</button><button data-a="auto">🤖 Auto post</button></div><div id="when" hidden><label>Publish on<input class="inp" type="datetime-local" id="wT"></label><button class="btn pri" data-a="set" style="width:100%;margin-top:10px">Schedule</button></div><div class="msg" role="status"></div>');
  d.addEventListener("click", async function(e){ var b = e.target.closest("[data-a]"); if (!b) return; var a = b.dataset.a; if (!(await X.needSign())) return;
    try {
      if (a === "list"){ d.close(); return drafts(); } if (a === "auto"){ d.close(); return auto(); }
      if (a === "time"){ d.querySelector("#when").hidden = false; d.querySelector("#wT").value = localIn(Date.now() / 1000 + 3600); return; }
      if (a === "draft"){ await keep(0); say(d, "Saved in your drafts."); }
      if (a === "set"){ var w = Math.floor(new Date(d.querySelector("#wT").value).getTime() / 1000); if (!w) return say(d, "Pick a date and time.", 1); await keep(w); say(d, "Scheduled for " + new Date(w * 1000).toLocaleString() + "."); }
    } catch(x){ say(d, x.message, 1); } });
}
async function drafts(){
  if (!(await X.needSign())) return; var d = win("My drafts", '<p class="empty">Loading…</p>');
  function paint(l){ d.querySelector(".in").innerHTML = (l.map(function(x){ return '<div class="dr"><b>' + esc(x.title || "No title") + "</b>" + (x.ai ? " 🤖" : "") + (x.publish_at ? "<br><small>Goes out " + new Date(x.publish_at * 1000).toLocaleString() + "</small>" : "") + "<p>" + esc((x.body || "").slice(0, 260)) + '</p><button class="btn pri" data-a="publish" data-i="' + x.id + '">Publish now</button> <button class="btn" data-a="edit" data-i="' + x.id + '">Edit</button> <button class="btn red" data-a="delete" data-i="' + x.id + '">Delete</button></div>'; }).join("") || '<p class="empty">No drafts. Write something and tap ⋯ to save it for later.</p>') + '<div class="msg" role="status"></div>';
    d.querySelectorAll("[data-a]").forEach(function(b){ b.onclick = async function(){ var x = l.filter(function(y){ return y.id === +b.dataset.i; })[0], a = b.dataset.a;
      if (a === "edit") return edit(x); b.disabled = true; try { await X.api(P + "drafts", {method: "POST", body: {action: a, id: x.id}}); if (a === "publish"){ d.close(); X.reload(); } else get(); } catch(e){ say(d, e.message, 1); b.disabled = false; } }; }); }
  function edit(x){ d.querySelector(".in").innerHTML = '<label>Title<input class="inp" id="eT" maxlength="200"></label><label>Text<textarea class="inp" id="eB" rows="12" maxlength="10000"></textarea></label><label>Publish on (empty: keep as draft)<input class="inp" type="datetime-local" id="eW"></label><div class="msg" role="status"></div><button class="btn pri" id="eS" style="width:100%;margin-top:10px">Save</button>'; var g = function(i){ return d.querySelector("#" + i); }; g("eT").value = x.title; g("eB").value = x.body; if (x.publish_at) g("eW").value = localIn(x.publish_at); at(g("eB"));
    g("eS").onclick = async function(){ try { paint((await X.api(P + "drafts", {method: "POST", body: {id: x.id, title: g("eT").value, body: g("eB").value, publish_at: g("eW").value ? Math.floor(new Date(g("eW").value).getTime() / 1000) : 0}})).drafts); } catch(e){ say(d, e.message, 1); } }; }
  async function get(){ try { paint((await X.api(P + "drafts")).drafts); } catch(e){ d.querySelector(".in").textContent = e.message; } } get();
}
async function auto(){
  if (!(await X.needSign())) return; var d = win("🤖 Auto post", '<p class="empty">Loading…</p>'), a; try { a = await X.api(P + "auto"); } catch(e){ d.querySelector(".in").textContent = e.message; return; }
  var off = new Date().getTimezoneOffset(), lm = (((a.minute == null ? 540 + off : a.minute) - off) % 1440 + 1440) % 1440, two = function(n){ return ("0" + n).slice(-2); };
  d.querySelector(".in").innerHTML = '<p style="margin:0;color:var(--muted)">Write one topic per line. The AI writes one post a day, from the top of the list.</p>' + (a.ready ? "" : '<p class="msg warn">The AI writer is not set up yet. You can save your topics now.</p>') + (a.allowed ? "" : '<div class="tickcard">Auto post comes with the blue tick. <button class="btn pri" id="aT">Get blue tick</button></div>')
    + '<label>Topics (up to ' + a.max + ')<textarea class="inp" id="aP" rows="6"></textarea></label><div class="rw"><label>Time every day<input class="inp" type="time" id="aH" value="' + two(Math.floor(lm / 60)) + ":" + two(lm % 60) + '"></label><label>Language<select class="inp" id="aL">' + document.getElementById("aiLang").innerHTML + '</select></label><label>Length<select class="inp" id="aN"><option value="short">Short</option><option value="medium">Medium</option><option value="long">Long</option></select></label><label>Picture<select class="inp" id="aI"><option value="1">Yes</option><option value="">No</option></select></label></div><label>When it is ready<select class="inp" id="aC"><option value="1">Put it in my drafts so I can check it</option><option value="">Publish it straight away</option></select></label><p style="font-size:13.5px;color:var(--muted)">AI can get facts wrong. Posts carry the label "written with AI", and you are responsible for what is published.</p><label style="display:flex;gap:8px;align-items:center;color:var(--ink)"><input type="checkbox" id="aO"> Auto post is on</label><div class="msg" role="status"></div><button class="btn pri" data-go style="width:100%;margin-top:10px">Save</button>';
  var g = function(i){ return d.querySelector("#" + i); }; g("aP").value = (a.topics || []).join("\n"); if (a.lang) g("aL").value = a.lang; g("aN").value = a.length || "medium"; g("aI").value = a.image === false ? "" : "1"; g("aC").value = a.check_first === false ? "" : "1"; g("aO").checked = !!a.active; if (g("aT")) g("aT").onclick = function(){ d.close(); X.tick(); };
  d.querySelector("[data-go]").onclick = async function(){ var h = (g("aH").value || "09:00").split(":"), m = ((+h[0] * 60 + +h[1] + off) % 1440 + 1440) % 1440; try { var r = await X.api(P + "auto", {method: "POST", body: {topics: g("aP").value.split("\n").map(function(s){ return s.trim(); }).filter(Boolean), lang: g("aL").value, length: g("aN").value, image: !!g("aI").value, check_first: !!g("aC").value, active: g("aO").checked, minute: m}}); say(d, r.active ? "On. Next post: " + new Date(r.next_at * 1000).toLocaleString() : "Saved. Auto post is off."); } catch(e){ say(d, e.message, 1); } };
}
window.NS = {rich: rich, quote: quote, share: share, likers: likers, repost: repost, threads: threads, cv: cv, connBtn: connBtn, bindProfile: bindProfile, network: network, writers: writers, drafts: drafts, auto: auto, listOpen: function(){ return !!box; },
  init: function(x){ X = x; bar(); ["cBody", "dText", "eBody"].forEach(function(i){ at(document.getElementById(i)); }); document.getElementById("cMore").onclick = menu; tags(); }};
})();
