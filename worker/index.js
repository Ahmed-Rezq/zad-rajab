const DEFAULT_CONTENT = Object.freeze({
  title:"زاد رجب",
  greeting:"نظّم عباداتك يومًا بيوم، وتابع ما أنجزته طوال الشهر.",
  suggestions:["ورد القرآن", "أذكار الصباح", "أذكار المساء", "صلاة الضحى"],
  hero_label:"شهر من الأشهر الحُرُم", brand_label:"منظّم العبادات",
  profile_hint:"احفظ عباداتك وتقدّمك في ملفك الشخصي.", default_theme:"system",
});
const TOKEN = "[a-f0-9]{32}";
const SHARE_PATH = new RegExp("^/s/(" + TOKEN + ")/?$");
const DELETE_LINK_PATH = new RegExp("^/api/admin/links/(" + TOKEN + ")$");
const OPEN_PATH = new RegExp("^/api/open/(" + TOKEN + ")$");
const CONTENT_TYPE = {
  css:"text/css; charset=utf-8",
  html:"text/html; charset=utf-8",
  js:"application/javascript; charset=utf-8",
  jpg:"image/jpeg",
  png:"image/png",
  ttf:"font/ttf",
  txt:"text/plain; charset=utf-8",
};
const NO_CACHE = {"Cache-Control":"no-store", "X-Content-Type-Options":"nosniff"};

function error(status, message) {
  return Response.json({error:message}, {status, headers:NO_CACHE});
}

function ownerAccess(request, env) {
  const email = request.headers.get("oai-authenticated-user-email")?.trim().toLowerCase();
  if (!email) return "anonymous";
  const owner = env.RAJAB_OWNER_EMAIL?.trim().toLowerCase();
  return owner && email === owner ? "owner" : "forbidden";
}

const DASHBOARD_COOKIE = "__Host-rajab_dashboard";
const DASHBOARD_COOKIE_OPTIONS = "; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=604800";

function equalDashboardSecret(a,b) {
  if (typeof a !== "string" || typeof b !== "string" || a.length !== b.length) return false;
  let difference = 0;
  for (let index=0; index<a.length; index++) difference |= a.charCodeAt(index) ^ b.charCodeAt(index);
  return difference === 0;
}

async function dashboardToken(env) {
  const key = env.RAJAB_DASHBOARD_SHARE_KEY;
  return /^[a-f0-9]{64}$/.test(key ?? "") ? profileDigest("rajab-shared-dashboard-v1:" + key) : null;
}

async function dashboardAccess(request,env) {
  if (ownerAccess(request,env) === "owner") return true;
  const cookie = request.headers.get("Cookie") ?? "";
  const value = cookie.match(/(?:^|;\s*)__Host-rajab_dashboard=([a-f0-9]{64})(?:;|$)/)?.[1];
  return Boolean(value && equalDashboardSecret(value,await dashboardToken(env)));
}

async function grantDashboardAccess(request,env,url) {
  if (request.headers.get("Origin") !== url.origin) return error(403,"افتح لوحة التحكم من رابط الموقع الأصلي.");
  const payload = await readJson(request);
  const token = await dashboardToken(env);
  if (!token || !equalDashboardSecret(payload?.key,env.RAJAB_DASHBOARD_SHARE_KEY)) {
    return error(403,"رابط لوحة التحكم غير صالح.");
  }
  return Response.json({access:true},{
    headers:{...NO_CACHE,"Set-Cookie":DASHBOARD_COOKIE + "=" + token + DASHBOARD_COOKIE_OPTIONS},
  });
}


function sendAsset(path, {admin = false, head = false, status = 200} = {}) {
  const bytes = ASSETS[path];
  if (!bytes || typeof bytes !== "string") return new Response("Not Found", {status:404, headers:NO_CACHE});
  const suffix = path.split(".").at(-1);
  const headers = {
    ...NO_CACHE,
    "Content-Type":CONTENT_TYPE[suffix],
    "Referrer-Policy":"no-referrer",
    "Cache-Control":path.startsWith("/assets/") ? "public, max-age=3600" : "no-cache",
  };
  if (suffix === "html") {
    headers["Content-Security-Policy"] = "default-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'self' https://chatgpt.com";
  }
  if (admin) {
    headers["Cache-Control"] = "no-store";
    headers["X-Robots-Tag"] = "noindex";
  }
  return new Response(head ? null : Uint8Array.from(atob(bytes), char => char.charCodeAt(0)), {headers,status});
}

async function readContent(db) {
  const row = await db.prepare("SELECT title, greeting, suggestions, hero_label, brand_label, profile_hint, default_theme FROM public_content WHERE id = 1").first();
  return row ? {...row, suggestions:JSON.parse(row.suggestions)} : DEFAULT_CONTENT;
}

async function readJson(request) {
  if (!request.headers.get("Content-Type")?.toLowerCase().startsWith("application/json")) return null;
  if (Number(request.headers.get("Content-Length")) > 8192) return null;
  return request.json().catch(() => null);
}

function clean(value) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ") : "";
}

async function adminApi(request, env, path, expectedOrigin) {
  const access = ownerAccess(request, env);
  if (!await dashboardAccess(request,env)) return error(access === "anonymous" ? 401 : 403,"افتح اللوحة بحسابك أو برابط مشاركة لوحة التحكم.");
  const method = request.method;
  if (method !== "GET" && request.headers.get("Origin") !== expectedOrigin) {
    return error(403, "افتح لوحة الإدارة من رابط الموقع الأصلي.");
  }
  const db = env.DB;
  if (path === "/api/admin/links" && method === "GET") {
    const {results} = await db.prepare(
      "SELECT token, label, created_at, first_opened_at FROM share_links ORDER BY created_at DESC",
    ).all();
    return Response.json({links:results, canDelete:access === "owner"}, {headers:NO_CACHE});
  }
  const linkToDelete = path.match(DELETE_LINK_PATH);
  if (linkToDelete && method === "DELETE") {
    if (access !== "owner") return error(403,"حذف روابط المشاركة متاح من حساب المالك.");
    await db.prepare("DELETE FROM share_links WHERE token = ?").bind(linkToDelete[1]).run();
    return Response.json({deleted:true},{headers:NO_CACHE});
  }

  if (path === "/api/admin/links" && method === "POST") {
    const data = await readJson(request);
    const label = clean(data?.label);
    if (!label || label.length > 80) return error(400, "اكتب اسم للرابط في حدود ٨٠ حرف.");
    const link = {token:crypto.randomUUID().replaceAll("-", ""), label, created_at:Date.now(), first_opened_at:null};
    await db.prepare("INSERT INTO share_links (token, label, created_at) VALUES (?, ?, ?)")
      .bind(link.token, link.label, link.created_at).run();
    return Response.json({link}, {status:201, headers:NO_CACHE});
  }
  if (path === "/api/admin/settings" && method === "GET") {
    return Response.json(await readContent(db), {headers:NO_CACHE});
  }
  if (path === "/api/admin/settings" && method === "PUT") {
    const data = await readJson(request);
    const title = clean(data?.title);
    const greeting = clean(data?.greeting);
    if (!title || title.length > 42 || !greeting || greeting.length > 180) {
      return error(400,"اكتب اسم في حدود ٤٢ حرف ورسالة ترحيب في حدود ١٨٠ حرف.");
    }
    if (!Array.isArray(data?.suggestions)) return error(400,"اكتب كل اقتراح في سطر.");
    const suggestions = [...new Set(data.suggestions.map(clean).filter(Boolean))];
    if (suggestions.length > 6 || suggestions.some(name => name.length > 60)) {
      return error(400,"تقدر تضيف لحد ٦ اقتراحات، وبحد أقصى ٦٠ حرف لكل اقتراح.");
    }
    const previous = await readContent(db);
    const hero_label = typeof data.hero_label === "string" ? clean(data.hero_label) : previous.hero_label;
    const brand_label = typeof data.brand_label === "string" ? clean(data.brand_label) : previous.brand_label;
    const profile_hint = typeof data.profile_hint === "string" ? clean(data.profile_hint) : previous.profile_hint;
    const default_theme = data.default_theme ?? previous.default_theme;
    if (hero_label.length > 60 || brand_label.length > 45 || profile_hint.length > 140 ||
        !["system","light","dark"].includes(default_theme)) {
      return error(400,"راجع طول النصوص واختار وضع عرض صالح.");
    }
    await db.prepare(
      "INSERT INTO public_content (id,title,greeting,suggestions,hero_label,brand_label,profile_hint,default_theme) VALUES (1,?,?,?,?,?,?,?) " +
      "ON CONFLICT(id) DO UPDATE SET title=excluded.title,greeting=excluded.greeting,suggestions=excluded.suggestions," +
      "hero_label=excluded.hero_label,brand_label=excluded.brand_label,profile_hint=excluded.profile_hint,default_theme=excluded.default_theme",
    ).bind(title,greeting,JSON.stringify(suggestions),hero_label,brand_label,profile_hint,default_theme).run();
    return Response.json({title,greeting,suggestions,hero_label,brand_label,profile_hint,default_theme},{headers:NO_CACHE});
  }
  return error(404, "الطلب غير متاح.");
}

async function handle(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;
  const head = method === "HEAD";

  if (path.startsWith("/api/worship/")) return worshipApi(request,env,url);
  if (path === "/api/admin/share" && method === "POST") return grantDashboardAccess(request,env,url);
  if (path === "/admin/shared" && (method === "GET" || head)) {
    const access = await dashboardAccess(request,env);
    return sendAsset(access ? "/admin.html" : "/admin-share.html",{admin:true,head});
  }
  if (path.startsWith("/api/admin/")) return adminApi(request, env, path, url.origin);
  if (path === "/admin" || path === "/admin/" || path === "/admin.html") {
    if (method !== "GET" && !head) return error(405, "الطلب غير متاح.");
    const access = ownerAccess(request, env);
    if (access === "anonymous") {
      return new Response(null, {
        status:302, headers:{...NO_CACHE, Location:"/signin-with-chatgpt?return_to=%2Fadmin"},
      });
    }
    if (access !== "owner") return error(403, "لوحة الإدارة متاحة لمالك زاد رجب فقط.");
    return sendAsset("/admin.html", {admin:true, head});
  }
  const opening = path.match(OPEN_PATH);
  if (opening && method === "POST") {
    if (request.headers.get("Origin") !== url.origin) return error(403, "الطلب غير متاح.");
    await env.DB.prepare(
      "UPDATE share_links SET first_opened_at = ? WHERE token = ? AND first_opened_at IS NULL",
    ).bind(Date.now(), opening[1]).run();
    return new Response(null, {status:204, headers:NO_CACHE});
  }
  if (path === "/api/content" && method === "GET") {
    return Response.json(await readContent(env.DB), {headers:NO_CACHE});
  }
  if (method !== "GET" && !head) return error(405, "الطلب غير متاح.");
  const sharedLink = path.match(SHARE_PATH);
  if (sharedLink) {
    const active = await env.DB.prepare("SELECT 1 FROM share_links WHERE token = ?").bind(sharedLink[1]).first();
    if (!active) return sendAsset("/link-unavailable.html",{head,status:404});
    return sendAsset("/index.html",{head});
  }
  if (path === "/" || path === "/index.html") return sendAsset("/index.html",{head});
  return sendAsset(path, {head});
}

export default {
  async fetch(request, env) {
    try {
      return await handle(request, env);
    } catch (cause) {
      console.error("Zad Rajab request failed", cause?.name);
      return error(500, "الخدمة غير متاحة مؤقتًا. جرّب مرة تانية.");
    }
  },
};




