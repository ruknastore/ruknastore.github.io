// لوحة إدارة ركنة على GitHub: تحفظ التعديلات في الجهاز، وزر النشر يرفعها لملف المتجر
(() => {
  const REPO = "ruknastore/ruknastore.github.io", API = "https://api.github.com/repos/" + REPO;
  const TK = "rukna-gh", PK = "rukna-admin-pending";
  const ls = {
    get: k => { try { return localStorage.getItem(k); } catch (_) { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); } catch (_) {} },
    del: k => { try { localStorage.removeItem(k); } catch (_) {} },
  };
  let TOKEN = ls.get(TK) || "";
  let P = { docs: {}, assets: [] };
  try { const p = JSON.parse(ls.get(PK) || "null"); if (p && p.docs) P = { docs: p.docs, assets: Array.isArray(p.assets) ? p.assets : [] }; } catch (_) {}
  const persist = () => { ls.set(PK, JSON.stringify(P)); drawBar(); };
  window.__GHADMIN = true;

  // صور مرفوعة تنتظر النشر (محفوظة في الجهاز)
  const idb = () => new Promise((res, rej) => { const r = indexedDB.open("rukna-admin", 1); r.onupgradeneeded = () => r.result.createObjectStore("b"); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const bop = async (mode, fn) => { const d = await idb(); return new Promise((res, rej) => { const t = d.transaction("b", mode); const q = fn(t.objectStore("b")); t.oncomplete = () => res(q && q.result); t.onerror = () => rej(t.error); }); };
  const bput = (k, v) => bop("readwrite", s => s.put(v, k));
  const bget = k => bop("readonly", s => s.get(k)).catch(() => null);
  const bdel = k => bop("readwrite", s => s.delete(k)).catch(() => {});
  const URLS = {};
  window.__blob = id => URLS[id] || null;
  Promise.all(P.assets.map(async id => { const b = await bget(id); if (b) URLS[id] = URL.createObjectURL(b); })).then(() => { try { refresh(); } catch (_) {} });

  // قراءة ملف المتجر الأحدث من GitHub مباشرة
  const of = window.fetch.bind(window);
  const gh = async (path, opt = {}) => {
    const r = await of(API + path, { ...opt, cache: "no-store", headers: { Authorization: "Bearer " + TOKEN, Accept: "application/vnd.github+json", ...(opt.headers || {}) } });
    if (!r.ok) { const e = new Error("GitHub " + r.status); e.status = r.status; throw e; }
    return r.status === 204 ? null : r.json();
  };
  window.fetch = (u, o) => (u === "products.json" && TOKEN)
    ? of(API + "/contents/products.json?ref=main", { cache: "no-store", headers: { Authorization: "Bearer " + TOKEN, Accept: "application/vnd.github.raw" } })
    : of(u, o);

  // نسخة مبسطة من قاعدة البيانات
  const L = [];
  const clone = d => JSON.parse(JSON.stringify(d));
  const sDoc = p => ({ exists: p in P.docs, id: p.split("/")[1], data: () => clone(P.docs[p]) });
  const sCol = c => { const docs = Object.keys(P.docs).filter(k => k.startsWith(c + "/")).map(k => ({ id: k.slice(c.length + 1), data: () => clone(P.docs[k]) })); return { docs, empty: !docs.length, metadata: { fromCache: false } }; };
  const emit = () => L.forEach(l => { try { l.cb(l.c ? sCol(l.p) : sDoc(l.p)); } catch (_) {} });
  const db = {
    doc: p => ({
      set: async d => { if (p.startsWith("orders/")) throw new Error("سجل الطلبات موجود في نسخة Claude"); P.docs[p] = clone(d); persist(); setTimeout(emit); },
      delete: async () => { delete P.docs[p]; persist(); setTimeout(emit); },
      onSnapshot: cb => { L.push({ p, cb }); setTimeout(() => cb(sDoc(p))); return () => {}; },
    }),
    collection: p => ({
      onSnapshot: cb => { if (p === "orders") { setTimeout(() => cb({ docs: [], empty: true, metadata: { fromCache: false } })); return () => {}; } L.push({ p, c: 1, cb }); setTimeout(() => cb(sCol(p))); return () => {}; },
    }),
  };
  const hex = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, "0")).join("");
  const assets = {
    upload: async blob => { const id = hex(); await bput(id, blob); URLS[id] = URL.createObjectURL(blob); P.assets.push(id); persist(); return { id }; },
  };
  const ok = async () => !!TOKEN;
  window.claude = {
    use: async n => {
      if (n === "user") return { isOwner: ok, canEdit: ok };
      if (n === "db" && TOKEN) return db;
      if (n === "assets" && TOKEN) return assets;
      if (n === "downloads") return { save: async (blob, name) => { const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = name || "file"; document.body.appendChild(a); a.click(); a.remove(); } };
      throw new Error("unavailable");
    },
  };

  // دمج التعديلات في ملف المتجر
  const strip = p => { for (const k of ["issue", "img", "t", "hidden", "pr", "pn", "fx", "g", "vl", "sug", "np", "ph"]) if (k in p && (!p[k] || (Array.isArray(p[k]) && !p[k].length))) delete p[k]; return p; };
  const merge = j => {
    const out = [], seen = new Set();
    for (const p of j.products || []) {
      seen.add(p.id); const d = P.docs["items/" + p.id];
      if (d) { if (d.del) continue; out.push(strip({ ...p, ...d, id: p.id })); } else out.push(p);
    }
    for (const k of Object.keys(P.docs)) if (k.startsWith("items/")) { const id = k.slice(6); if (!seen.has(id) && !P.docs[k].del) out.push(strip({ ...P.docs[k], id })); }
    j.products = out;
    if (P.docs["config/store"]) { j.info = { ...(j.info || {}), ...P.docs["config/store"] }; }
    if (j.info) { delete j.info.tgTok; delete j.info.tgChat; }
    if (P.docs["config/cats"] && Array.isArray(P.docs["config/cats"].list) && P.docs["config/cats"].list.length) j.cats = P.docs["config/cats"].list;
    if (P.docs["config/look"]) j.look = { ...(j.look || {}), ...P.docs["config/look"] };
    return j;
  };
  const b64bytes = u8 => { let s = ""; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
  const toWebp = blob => new Promise(res => {
    const im = new Image(); im.onload = () => { const c = document.createElement("canvas"); const k = Math.min(1, 1600 / Math.max(im.naturalWidth, im.naturalHeight)); c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k); c.getContext("2d").drawImage(im, 0, 0, c.width, c.height); c.toBlob(b => res(b || blob), "image/webp", .85); };
    im.onerror = () => res(blob); im.src = URL.createObjectURL(blob);
  });
  const put = async (path, contentB64, msg, sha) => gh("/contents/" + path, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ message: msg, content: contentB64, branch: "main", ...(sha ? { sha } : {}) }) });

  let busy = false;
  async function publish() {
    if (busy) return; busy = true; const b = document.getElementById("ghPub"); const say = t => { b.textContent = t; };
    try {
      const used = new Set(JSON.stringify(P.docs).match(/[0-9a-f]{32}/g) || []);
      const ids = P.assets.filter(id => used.has(id));
      let i = 0;
      for (const id of ids) {
        i++; say(`جاري رفع الصور ${i} من ${ids.length}…`);
        const blob = await bget(id); if (!blob) continue;
        const w = await toWebp(blob);
        try { await put(`img/a_${id}.webp`, b64bytes(new Uint8Array(await w.arrayBuffer())), "صورة منتج"); }
        catch (e) { if (e.status !== 422) throw e; }
      }
      say("جاري نشر التعديلات…");
      const cur = await gh("/contents/products.json?ref=main");
      const raw = new TextDecoder().decode(Uint8Array.from(atob(cur.content.replace(/\n/g, "")), c => c.charCodeAt(0)));
      const j = merge(JSON.parse(raw));
      await put("products.json", b64bytes(new TextEncoder().encode(JSON.stringify(j))), "تحديث المتجر من لوحة الإدارة", cur.sha);
      for (const id of P.assets) await bdel(id);
      P = { docs: {}, assets: [] }; persist();
      say("✅ تم النشر"); try { toast("✅ تم النشر. التحديث يوصل للزبائن خلال دقيقة أو دقيقتين"); } catch (_) {}
      setTimeout(() => location.reload(), 2500);
    } catch (e) {
      say("🚀 نشر التحديثات");
      try { toast(e.status === 401 || e.status === 403 ? "مفتاح GitHub ما يشتغل، سجّل دخول من جديد" : e.status === 409 ? "صار تحديث ثاني بنفس الوقت، جرّب مرة ثانية" : "تعذّر النشر، تأكد من الإنترنت وجرّب مرة ثانية", true); } catch (_) {}
    }
    busy = false; drawBar();
  }

  // شريط النشر وشاشة الدخول
  function drawBar() {
    const bar = document.getElementById("ghBar"); if (!bar || busy) return;
    const n = Object.keys(P.docs).length;
    const b = document.getElementById("ghPub");
    b.textContent = n ? `🚀 نشر التحديثات (${n})` : "✓ كل شي منشور";
    b.disabled = !n; bar.classList.toggle("has", !!n);
  }
  function ui() {
    const css = document.createElement("style");
    css.textContent = `#ghBar{position:fixed;inset-inline:12px;bottom:12px;z-index:200;display:flex;gap:8px;max-width:560px;margin-inline:auto}
#ghBar button{flex:1;font:inherit;font-weight:800;border:0;border-radius:14px;padding:14px;background:#5c6b62;color:#fff;box-shadow:0 8px 24px #0004}
#ghBar.has #ghPub{background:#008043}#ghBar #ghOut{flex:0 0 auto;background:#fff;color:#5c230b}
#adm{padding-bottom:90px}
#ghLogin{position:fixed;inset:0;z-index:300;background:#f6f1ea;overflow:auto;padding:22px 16px;font:16px/1.7 Tajawal,system-ui,sans-serif;color:#2b1a10;direction:rtl}
#ghLogin .w{max-width:520px;margin:auto}#ghLogin h1{font-size:28px;margin:8px 0}#ghLogin ol{padding-inline-start:20px}#ghLogin li{margin:6px 0}
#ghLogin input{width:100%;font:16px monospace;padding:12px;border:1.5px solid #d9cbb8;border-radius:12px;direction:ltr;margin:8px 0}
#ghLogin button{width:100%;font:inherit;font-weight:800;border:0;border-radius:12px;padding:14px;background:#008043;color:#fff}
#ghLogin code{background:#fff;border-radius:6px;padding:1px 6px}#ghLogin .err{color:#c0392b;font-weight:700}`;
    document.head.appendChild(css);
    if (!TOKEN) {
      const d = document.createElement("div"); d.id = "ghLogin";
      d.innerHTML = `<div class="w"><img src="logo.webp" alt="" width="72" height="72"><h1>إدارة متجر ركنة</h1>
<p>عشان تعدّل المتجر وتنشره من هنا، تحتاج مفتاح من GitHub مرة وحدة بس. المفتاح ينحفظ في هذا الجهاز وما يروح لأي مكان ثاني.</p>
<ol><li>ادخل <a href="https://github.com/settings/personal-access-tokens/new" target="_blank" rel="noopener">صفحة المفاتيح في GitHub</a> وأنت مسجّل بحساب <b>ruknastore</b>.</li>
<li>في <b>Token name</b> اكتب <code>rukna admin</code>، وفي <b>Expiration</b> اختر <b>No expiration</b> أو سنة.</li>
<li>في <b>Repository access</b> اختر <b>Only select repositories</b> واختر <code>ruknastore.github.io</code>.</li>
<li>في <b>Permissions</b> افتح <b>Repository permissions</b>، وغيّر <b>Contents</b> إلى <b>Read and write</b>.</li>
<li>اضغط <b>Generate token</b> وانسخ المفتاح (يبدأ بـ <code>github_pat_</code>) والصقه هنا.</li></ol>
<input id="ghTok" type="password" autocomplete="off" spellcheck="false" placeholder="github_pat_..."><button id="ghGo">دخول</button><p class="err" id="ghErr"></p></div>`;
      document.body.appendChild(d);
      document.getElementById("ghGo").onclick = async () => {
        const t = document.getElementById("ghTok").value.trim(), er = document.getElementById("ghErr");
        if (!/^(github_pat_|ghp_)[A-Za-z0-9_]{20,}$/.test(t)) { er.textContent = "المفتاح مو صحيح، تأكد إنك نسخته كامل."; return; }
        er.textContent = "جاري التحقق…";
        try {
          const r = await of(API, { headers: { Authorization: "Bearer " + t, Accept: "application/vnd.github+json" }, cache: "no-store" });
          const j = await r.json();
          if (!r.ok || !j.permissions || !j.permissions.push) { er.textContent = "المفتاح ما عنده صلاحية الكتابة على متجرك. راجع الخطوة 3 و4."; return; }
          ls.set(TK, t); location.reload();
        } catch (_) { er.textContent = "ما قدرنا نتحقق، تأكد من الإنترنت."; }
      };
      return;
    }
    const bar = document.createElement("div"); bar.id = "ghBar";
    bar.innerHTML = `<button id="ghPub">🚀 نشر التحديثات</button><button id="ghOut" title="خروج">خروج</button>`;
    document.body.appendChild(bar);
    document.getElementById("ghPub").onclick = publish;
    document.getElementById("ghOut").onclick = () => { if (Object.keys(P.docs).length && !window.__outArm) { window.__outArm = 1; document.getElementById("ghOut").textContent = "متأكد؟ في تعديلات ما انتشرت"; setTimeout(() => { window.__outArm = 0; const o = document.getElementById("ghOut"); if (o) o.textContent = "خروج"; }, 4000); return; } ls.del(TK); location.reload(); };
    drawBar();
    const ord = document.querySelector('[data-tab="ord"]'); if (ord) ord.hidden = true;
    const t = setInterval(() => { const g = document.getElementById("gear"); if (g && g.classList.contains("on")) { clearInterval(t); try { openAdmin(true); document.querySelector('[data-tab="prod"]')?.click(); } catch (_) {} } }, 300);
    setTimeout(() => clearInterval(t), 15000);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", ui); else ui();
})();
