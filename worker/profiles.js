const WORSHIP_COOKIE = "__Host-rajab_session";
const WORSHIP_COOKIE_OPTIONS = "; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age=";
const WORSHIP_MONTH_DAYS = 30;
const IMPORT_BATCH = 10;
const worshipBytes = new TextEncoder();

function toHex(bytes) {
  return Array.from(bytes, value => value.toString(16).padStart(2,"0")).join("");
}

async function profileDigest(value) {
  return toHex(new Uint8Array(await crypto.subtle.digest("SHA-256",worshipBytes.encode(value))));
}

async function makeWorshipCode(env, profile) {
  const keyText = env.RAJAB_FIXED_CODE_KEY;
  if (!/^[a-f0-9]{64}$/.test(keyText ?? "")) throw new Error("Worship codes are not configured");
  const key = await crypto.subtle.importKey("raw",worshipBytes.encode(keyText),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
  const tag = await crypto.subtle.sign("HMAC",key,worshipBytes.encode("zad-rajab-fixed-code-v1:" + profile.id));
  return "@" + profile.name + "##" + toHex(new Uint8Array(tag).slice(0,12));
}

function parseWorshipCode(input) {
  if (typeof input !== "string") return null;
  const match = input.trim().normalize("NFC").match(/^@(.{1,60})##([0-9a-f]{24})$/iu);
  return match && "@" + clean(match[1]) + "##" + match[2].toLowerCase();
}

function worshipToken(request) {
  const cookie = request.headers.get("Cookie") ?? "";
  return cookie.match(/(?:^|;\s*)__Host-rajab_session=([a-f0-9]{64})(?:;|$)/)?.[1];
}

function worshipJson(data, status = 200, token) {
  const headers = {...NO_CACHE};
  if (token !== undefined) {
    headers["Set-Cookie"] = WORSHIP_COOKIE + "=" + token + WORSHIP_COOKIE_OPTIONS + (token ? 31536000 : 0);
  }
  return Response.json(data,{status,headers});
}

async function worshipProfile(db,token) {
  if (!token) return null;
  return db.prepare(
    "SELECT p.id,p.name FROM worship_sessions s JOIN worship_profiles p ON p.id=s.profile_id WHERE s.token_digest=?",
  ).bind(await profileDigest(token)).first();
}

function validWorshipDay(day) {
  return Number.isInteger(day) && day >= 1 && day <= WORSHIP_MONTH_DAYS;
}

function validEntryId(id) {
  return typeof id === "string" && /^[a-zA-Z0-9_-]{1,80}$/.test(id);
}

function worshipEntry(task) {
  const name = clean(task?.name);
  if (!validWorshipDay(task?.day) || !validEntryId(task?.id) || !name || name.length > 120 || typeof task.done !== "boolean") return null;
  return {day:task.day,id:task.id,name,done:task.done};
}

async function worshipEntries(db,id,day) {
  const filter = day ? " AND day=?" : "";
  const params = day ? [id,day] : [id];
  const {results} = await db.prepare(
    "SELECT day,id,name,done FROM worship_entries WHERE profile_id=?" + filter + " ORDER BY day,created_at,id",
  ).bind(...params).all();
  return results.map(task => ({...task,done:Boolean(task.done)}));
}

async function addWorshipEntries(db,id,entries) {
  if (!entries.length) return;
  const now = Date.now();
  const values = entries.map(() => "(?,?,?,?,?,?)").join(",");
  const args = entries.flatMap((task,index) => [id,task.day,task.id,task.name,Number(task.done),now+index]);
  await db.prepare(
    "INSERT OR IGNORE INTO worship_entries (profile_id,day,id,name,done,created_at) VALUES " + values,
  ).bind(...args).run();
}

async function openWorshipProfile(db,profile,token) {
  return worshipJson({profile,tasks:await worshipEntries(db,profile.id)},200,token);
}

async function createWorshipProfile(request,env) {
  const data = await readJson(request);
  const name = clean(data?.name).normalize("NFC");
  if (!name || name.length > 60) return error(400,"اكتب اسمك في حدود ٦٠ حرف.");
  const profile = {id:crypto.randomUUID(),name};
  const loginCode = await makeWorshipCode(env,profile);
  const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const db = env.DB;
  await db.batch([
    db.prepare("INSERT INTO worship_profiles (id,name,code_digest) VALUES (?,?,?)")
      .bind(profile.id,profile.name,await profileDigest(loginCode)),
    db.prepare("INSERT INTO worship_sessions (token_digest,profile_id) VALUES (?,?)")
      .bind(await profileDigest(token),profile.id),
  ]);
  return worshipJson({profile,tasks:[],loginCode},201,token);
}

async function loginWorshipProfile(request,db) {
  const code = parseWorshipCode((await readJson(request))?.code);
  if (!code) return error(400,"اكتب كود الدخول كامل زي ما هو.");
  const token = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const session = await db.prepare(
    "INSERT INTO worship_sessions (token_digest,profile_id) " +
    "SELECT ?, id FROM worship_profiles WHERE code_digest=? RETURNING profile_id",
  ).bind(await profileDigest(token),await profileDigest(code)).first();
  if (!session) return error(401,"الكود غير صحيح. انسخ كود ملفك كامل وجرّب تاني.");
  const profile = await db.prepare("SELECT id,name FROM worship_profiles WHERE id=?").bind(session.profile_id).first();
  return openWorshipProfile(db,profile,token);
}

async function changeWorshipEntry(request,db,profile) {
  const data = await readJson(request);
  const day = data?.day;
  if (!validWorshipDay(day) || !validEntryId(data?.id)) return error(400,"بيانات العبادة غير صالحة.");
  if (data.action === "add") {
    const task = worshipEntry({...data,done:false});
    if (!task) return error(400,"اكتب اسم العبادة في حدود ١٢٠ حرف.");
    await addWorshipEntries(db,profile.id,[task]);
  } else if (data.action === "set" && typeof data.done === "boolean") {
    await db.prepare("UPDATE worship_entries SET done=? WHERE profile_id=? AND day=? AND id=?")
      .bind(Number(data.done),profile.id,day,data.id).run();
  } else if (data.action === "delete") {
    await db.prepare("DELETE FROM worship_entries WHERE profile_id=? AND day=? AND id=?")
      .bind(profile.id,day,data.id).run();
  } else return error(400,"اختار إجراء صالح للعبادة.");
  return worshipJson({day,tasks:await worshipEntries(db,profile.id,day)});
}

async function worshipApi(request,env,url) {
  const method = request.method;
  if (method !== "GET" && request.headers.get("Origin") !== url.origin) {
    return error(403,"افتح زاد رجب من رابط الموقع الأصلي.");
  }
  const route = method + " " + url.pathname;
  const db = env.DB;
  const token = worshipToken(request);
  const profile = await worshipProfile(db,token);
  if (route === "POST /api/worship/profile") {
    return profile ? openWorshipProfile(db,profile,token) : createWorshipProfile(request,env);
  }
  if (route === "POST /api/worship/login") {
    return profile ? openWorshipProfile(db,profile,token) : loginWorshipProfile(request,db);
  }
  if (!profile) return error(401,"سجّل اسمك أو ادخل بكود ملفك.");
  if (route === "GET /api/worship/me") return openWorshipProfile(db,profile,token);
  if (route === "POST /api/worship/code") {
    return worshipJson({loginCode:await makeWorshipCode(env,profile)});
  }
  if (route === "POST /api/worship/entries") return changeWorshipEntry(request,db,profile);
  if (route === "POST /api/worship/import") {
    const data = await readJson(request);
    if (!Array.isArray(data?.tasks) || data.tasks.length > IMPORT_BATCH) return error(400,"تعذّر قراءة العبادات القديمة.");
    const tasks = data.tasks.map(worshipEntry);
    if (tasks.some(task => !task)) return error(400,"فيه عبادة قديمة بياناتها غير صالحة.");
    await addWorshipEntries(db,profile.id,tasks);
    return worshipJson({imported:true});
  }
  if (route === "DELETE /api/worship/profile") {
    const data = await readJson(request);
    if (data?.confirm !== "حذف") return error(400,"اكتب كلمة «حذف» للتأكيد.");
    await db.prepare("DELETE FROM worship_profiles WHERE id=?").bind(profile.id).run();
    return worshipJson({deleted:true},200,"");
  }
  return error(404,"الطلب غير متاح.");
}

