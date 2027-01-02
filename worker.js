const encoder = new TextEncoder();

const SESSION_COOKIE = "nx_session";
const STATE_COOKIE = "nx_oauth_state";
const TRANSFER_COOKIE = "nx_admin_transfer";
const SESSION_SECONDS = 8 * 60 * 60;
const IDLE_SECONDS = 2 * 60 * 60;

function reply(data, status = 200, headers = {}) {
  return Response.json(data, {
    status,
    headers: {
      "Cache-Control": "no-store",
      ...headers
    }
  });
}

function getCookie(request, name) {
  const entry = (request.headers.get("Cookie") || "")
    .split(";")
    .map(x => x.trim())
    .find(x => x.startsWith(name + "="));

  return entry ? entry.slice(name.length + 1) : null;
}

function makeCookie(name, value, age) {
  return `${name}=${value}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${age}`;
}

function redirect(location, cookieValues = []) {
  const headers = new Headers({
    Location: location,
    "Cache-Control": "no-store"
  });

  for (const value of cookieValues) {
    headers.append("Set-Cookie", value);
  }

  return new Response(null, {
    status: 302,
    headers
  });
}

function base64url(bytes) {
  let text = "";

  for (const byte of bytes) {
    text += String.fromCharCode(byte);
  }

  return btoa(text)
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

function decode64(value) {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");

  return Uint8Array.from(
    atob(normalized),
    x => x.charCodeAt(0)
  );
}

async function hmacKey(secret) {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    {
      name: "HMAC",
      hash: "SHA-256"
    },
    false,
    ["sign", "verify"]
  );
}

async function createSession(user, secret, previous=null, activityAge=0) {
  const payload = {
    id: user.id,
    sub: user.google_sub,
    exp: Math.min(Math.floor(Date.now()/1000)+SESSION_SECONDS, previous?.absoluteExp||Math.floor(Date.now()/1000)+24*60*60),
    absoluteExp: previous?.absoluteExp||Math.floor(Date.now()/1000)+24*60*60,
    idleExp: Math.floor(Date.now()/1000)+IDLE_SECONDS-activityAge,
    ver: 2,
    jti: previous?.jti||crypto.randomUUID()
  };

  const body = base64url(
    encoder.encode(JSON.stringify(payload))
  );

  const signature = await crypto.subtle.sign(
    "HMAC",
    await hmacKey(secret),
    encoder.encode(body)
  );

  return `${body}.${base64url(new Uint8Array(signature))}`;
}

// NEXURA Stage 15: server-side session revocation
async function readSession(request, secret, db) {
  const token = getCookie(request, SESSION_COOKIE);

  if (!token || !secret || !db) return null;

  let payload;

  try {
    const parts = token.split(".");
    if (parts.length !== 2) return null;

    const [body, signature] = parts;

    const valid = await crypto.subtle.verify(
      "HMAC",
      await hmacKey(secret),
      decode64(signature),
      encoder.encode(body)
    );

    if (!valid) return null;

    payload = JSON.parse(
      new TextDecoder().decode(decode64(body))
    );
  } catch {
    return null;
  }

  const now = Math.floor(Date.now() / 1000);

  if (
    !Number.isSafeInteger(payload.exp) ||
    payload.exp <= now ||
    (payload.idleExp !== undefined && (!Number.isSafeInteger(payload.idleExp)||payload.idleExp<=now)) ||
    payload.ver !== 2 ||
    typeof payload.jti !== "string" ||
    !/^[0-9a-f-]{36}$/i.test(payload.jti)
  ) {
    return null;
  }

  const revoked = await db.prepare(
    `SELECT token_id FROM nx_session_revocations
     WHERE token_id = ? AND expires_at > ?
     UNION ALL SELECT 'identity_changed' AS token_id
     WHERE NOT EXISTS (SELECT 1 FROM users WHERE id=? AND google_sub=? AND status='active')
     LIMIT 1`
  ).bind(payload.jti, now,payload.id,payload.sub).first();

  if (revoked || await nxAccountBlocked(db,payload.id,now)) return null;

  return payload;
}

// Two-account handover: the existing owner authorizes an exact new Google
// email, then Google verifies that account in the same fresh owner session.
// Only the login identity changes; all workspace foreign keys retain owner ID.
const nxAdminTransferSchema="CREATE TABLE IF NOT EXISTS nx_admin_login_transfer(owner_id TEXT PRIMARY KEY REFERENCES users(id),old_sub TEXT NOT NULL,session_id TEXT NOT NULL,new_email TEXT NOT NULL,state_hash TEXT NOT NULL,expires_at INTEGER NOT NULL)";
async function nxTransferStateHash(state){return base64url(new Uint8Array(await crypto.subtle.digest('SHA-256',encoder.encode(state))));}
function nxGoogleAuthorize(env,url,state){
 const google=new URL("https://accounts.google.com/o/oauth2/v2/auth");
 google.searchParams.set("client_id",env.GOOGLE_CLIENT_ID);
 google.searchParams.set("redirect_uri",`${url.origin}/api/auth/google/callback`);
 google.searchParams.set("response_type","code");
 google.searchParams.set("scope","openid email profile");
 google.searchParams.set("state",state);
 google.searchParams.set("prompt","select_account");
 return google.toString();
}
async function nxBeginAdminTransfer(request,env,url){
 if(request.method!=="POST"||request.headers.get("Origin")!==url.origin)return reply({error:"Access denied"},403);
 if(!authConfigured(env))return reply({error:"Authentication not configured"},503);
 const session=await readSession(request,env.SESSION_SECRET,env.DB);
 if(!session)return reply({error:"Sign in as Super Admin first"},401);
 const owner=await env.DB.prepare("SELECT id,email,google_sub,role,status FROM users WHERE id=? AND google_sub=?").bind(session.id,session.sub).first();
 if(owner?.role!=='super_admin'||owner.status!=='active')return reply({error:'Super Admin required'},403);
 // A fresh Google sign-in is required, not an hours-old or refreshed cookie.
 const now=Math.floor(Date.now()/1000),signedInAt=Number(session.absoluteExp)-86400;
 if(!Number.isSafeInteger(signedInAt)||signedInAt>now+30||signedInAt<now-600)return reply({error:"Sign out and sign in again with your current Super Admin Google account, then start the transfer within 10 minutes."},403);
 const raw=await request.text();if(encoder.encode(raw).length>1024)return reply({error:'Request too large'},413);
 let p;try{p=JSON.parse(raw)}catch{return reply({error:'Invalid request'},400);}
 const email=String(p?.email||'').trim().toLowerCase();
 if(email.length>254||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)||email===owner.email.toLowerCase())return reply({error:'Enter a different valid Google email'},400);
 if(await env.DB.prepare("SELECT id FROM users WHERE email=? COLLATE NOCASE").bind(email).first())return reply({error:'This email already belongs to a NEXURA+ account. Contact the administrator before transferring.'},409);
 const state=base64url(crypto.getRandomValues(new Uint8Array(32))),hash=await nxTransferStateHash(state);
 await env.DB.prepare(nxAdminTransferSchema).run();
 const saved=await env.DB.prepare("INSERT INTO nx_admin_login_transfer(owner_id,old_sub,session_id,new_email,state_hash,expires_at) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM users WHERE id=? AND google_sub=? AND role='super_admin' AND status='active') ON CONFLICT(owner_id) DO UPDATE SET old_sub=excluded.old_sub,session_id=excluded.session_id,new_email=excluded.new_email,state_hash=excluded.state_hash,expires_at=excluded.expires_at")
  .bind(owner.id,session.sub,session.jti,email,hash,now+300,owner.id,session.sub).run();
 if(saved.meta?.changes!==1)return reply({error:'Account access changed'},409);
 const headers=new Headers({'Cache-Control':'no-store'});
 headers.append('Set-Cookie',makeCookie(STATE_COOKIE,state,300));headers.append('Set-Cookie',makeCookie(TRANSFER_COOKIE,state,300));
 return Response.json({ok:true,url:nxGoogleAuthorize(env,url,state)},{headers});
}
async function nxFinishAdminTransfer(request,env,identity,email,state){
 const clear=[makeCookie(STATE_COOKIE,'',0),makeCookie(TRANSFER_COOKIE,'',0)];
 const fail=()=>redirect('/?auth_error=login_transfer_failed',clear);
 const session=await readSession(request,env.SESSION_SECRET,env.DB);
 if(!session?.sub||!identity.sub||identity.sub===session.sub)return fail();
 const now=Math.floor(Date.now()/1000),hash=await nxTransferStateHash(state);
 const challenge=await env.DB.prepare("SELECT owner_id,new_email FROM nx_admin_login_transfer WHERE owner_id=? AND old_sub=? AND session_id=? AND state_hash=? AND expires_at>?").bind(session.id,session.sub,session.jti,hash,now).first();
 if(!challenge||challenge.new_email!==email)return fail();
 // The update is guarded by the exact single-use challenge, the same current
 // identity and absence of a different account with this email/Google subject.
 const result=await env.DB.batch([
  env.DB.prepare(`UPDATE users SET email=?,google_sub=?,last_login_at=datetime('now') WHERE id=? AND google_sub=? AND role='super_admin' AND status='active'
   AND EXISTS(SELECT 1 FROM nx_admin_login_transfer WHERE owner_id=? AND old_sub=? AND session_id=? AND new_email=? AND state_hash=? AND expires_at>?)
   AND NOT EXISTS(SELECT 1 FROM users other WHERE other.id<>? AND (other.email=? COLLATE NOCASE OR other.google_sub=?))`)
   .bind(email,identity.sub,session.id,session.sub,session.id,session.sub,session.jti,email,hash,now,session.id,email,identity.sub),
  env.DB.prepare("DELETE FROM nx_admin_login_transfer WHERE owner_id=? AND state_hash=?").bind(session.id,hash)
 ]);
 if(result[0].meta?.changes!==1)return fail();
 // Former Google-sub sessions fail readSession immediately, across devices.
 const token=await createSession({id:session.id,google_sub:identity.sub},env.SESSION_SECRET);
 return redirect('/?login_transfer=complete',[...clear,makeCookie(SESSION_COOKIE,token,SESSION_SECONDS)]);
}

function authConfigured(env) {
  return Boolean(
    env.DB &&
    env.GOOGLE_CLIENT_ID &&
    env.GOOGLE_CLIENT_SECRET &&
    env.SESSION_SECRET
  );
}


// NEXURA Central Database Stage 02
async function nxWorkspaceAPI(request, env, url) {
  if (request.method !== "GET")
    return reply({error:"Method not allowed"},405);

  if (!env.DB || !env.SESSION_SECRET)
    return reply({error:"Service unavailable"},503);

  const session = await readSession(request, env.SESSION_SECRET, env.DB);

  if (!session?.id || !session?.sub)
    return reply({error:"Unauthorized"},401);

  try {
    const user = await env.DB.prepare(
      `SELECT id, role, status FROM users
       WHERE id=? AND google_sub=?`
    ).bind(session.id,session.sub).first();

    if (!user || user.status !== "active" ||
        user.role!=="super_admin")
      return reply({error:"Access denied"},403);

    if (url.pathname === "/api/workspaces") {
      const result = await env.DB.prepare(
        `SELECT w.id,w.name,m.role
         FROM nx_workspaces w
         JOIN nx_workspace_members m
         ON m.workspace_id=w.id
         WHERE m.user_id=?
         AND m.role IN ('owner','admin')
         ORDER BY w.name`
      ).bind(user.id).all();

      return reply({
        ok:true,
        workspaces:result.results
      });
    }

    const workspace =
      url.searchParams.get("workspace") || "";
    const collection =
      url.searchParams.get("collection") || "";
    const after =
      url.searchParams.get("after") || "";

    const allowed = [
      "staff","customers","policies","criteria",
      "targets","cashbooks","transactions","files",
      "movements","renewals","events","attachments",
      "performanceEntries"
    ];

    const validId = v =>
      /^[a-zA-Z0-9_-]{1,100}$/.test(v);

    if (!validId(workspace) ||
        !allowed.includes(collection) ||
        (after && !validId(after)))
      return reply({error:"Invalid parameters"},400);

    const member = await env.DB.prepare(
      `SELECT role FROM nx_workspace_members
       WHERE workspace_id=? AND user_id=?`
    ).bind(workspace,user.id).first();

    if (!member ||
        !["owner","admin"].includes(member.role))
      return reply({error:"Access denied"},403);

    const result = await env.DB.prepare(
      `SELECT record_id,data_json,revision,updated_at
       FROM nx_workspace_records
       WHERE workspace_id=? AND collection=?
       AND record_id>?
       ORDER BY record_id LIMIT 101`
    ).bind(workspace,collection,after).all();

    const rows = result.results.slice(0,100);

    return reply({
      ok:true,
      records:rows.map(row=>({
        id:row.record_id,
        data:JSON.parse(row.data_json),
        revision:row.revision,
        updated_at:row.updated_at
      })),
      next_cursor:result.results.length>100
        ? rows[99].record_id : null
    });

  } catch {
    return reply({error:"Workspace unavailable"},503);
  }
}


// NEXURA Central Database Stage 04
async function nxStaffWriteAPI(request, env, url) {
  const creating = request.method === "POST";

  if (!["POST","PUT"].includes(request.method))
    return reply({error:"Method not allowed"},405);

  if (!env.DB || !env.SESSION_SECRET)
    return reply({error:"Service unavailable"},503);

  if (request.headers.get("Origin") !== url.origin)
    return reply({error:"Invalid origin"},403);

  const session = await readSession(request, env.SESSION_SECRET, env.DB);

  if (!session?.id || !session?.sub)
    return reply({error:"Unauthorized"},401);

  const validId = v =>
    typeof v === "string" &&
    /^[a-zA-Z0-9_-]{1,100}$/.test(v) &&
    !["constructor","prototype","__proto__"].includes(v);

  const plain = v =>
    v !== null && typeof v === "object" &&
    !Array.isArray(v);

  let input;

  try {
    if (Number(request.headers.get("Content-Length") || 0)
        > 16384)
      return reply({error:"Request too large"},413);

    const raw = await request.text();

    if (new TextEncoder().encode(raw).length > 16384)
      return reply({error:"Request too large"},413);

    input = JSON.parse(raw);
  } catch {
    return reply({error:"Invalid JSON"},400);
  }

  if (!plain(input) ||
      !validId(input.workspace) ||
      !plain(input.record))
    return reply({error:"Invalid request"},400);

  const workspace = input.workspace;
  const record = input.record;

  if (!validId(record.id))
    return reply({error:"Invalid record ID"},400);

  const fields = [
    "id","name","code","designation","phone",
    "nationalId","appointment","expiryDate",
    "personalNote"
  ];

  for (const key of Object.keys(record)) {
    if (!fields.includes(key) ||
        typeof record[key] !== "string" ||
        record[key].length > 5000)
      return reply({error:"Invalid staff field"},400);
  }

  if (!record.name?.trim() ||
      record.name.length > 250 ||
      !/^\d{1,30}$/.test(record.code || "") ||
      ![
        "Sales Representative",
        "Sales Manager",
        "Senior Sales Manager",
        "Area Manager"
      ].includes(record.designation))
    return reply({error:"Invalid staff details"},400);

  if (record.phone &&
      !/^\+[1-9]\d{7,14}$/.test(record.phone))
    return reply({error:"Invalid phone number"},400);

  for (const key of ["appointment","expiryDate"]) {
    if (!record[key]) continue;
    const date = new Date(record[key] + "T00:00:00Z");

    if (!/^\d{4}-\d{2}-\d{2}$/.test(record[key]) ||
        !Number.isFinite(date.getTime()) ||
        date.toISOString().slice(0,10) !== record[key])
      return reply({error:"Invalid date"},400);
  }

  const revision = input.revision;

  if (creating ? revision !== 0 :
      (!Number.isSafeInteger(revision) ||
       revision < 1 ||
       revision >= Number.MAX_SAFE_INTEGER))
    return reply({error:"Invalid revision"},400);

  const permitted = `
    EXISTS (
      SELECT 1 FROM users u
      JOIN nx_workspace_members m ON m.user_id=u.id
      WHERE u.id=? AND u.google_sub=?
      AND u.status='active'
      AND u.role='super_admin'
      AND m.workspace_id=?
      AND m.role IN ('owner','admin')
    ) AND COALESCE((SELECT generation FROM nx_business_reset WHERE owner_id=?),0)=?`;

  const auth = [session.id,session.sub,workspace,session.id,nxGenerationHeader(request)];

  try {
    const access = await env.DB.prepare(
      `SELECT 1 AS allowed WHERE ${permitted}`
    ).bind(...auth).first();

    if (!access)
      return reply({error:"Access denied"},403);

    let result;

    if (creating) {
      const data = {
        ...record,
        name:record.name.trim(),
        createdAt:new Date().toISOString()
      };

      result = await env.DB.prepare(`
        INSERT INTO nx_workspace_records (
          workspace_id,collection,record_id,
          data_json,revision,updated_by
        )
        SELECT ?,'staff',?,?,1,?
        WHERE ${permitted}
        AND NOT EXISTS (
          SELECT 1 FROM nx_workspace_records
          WHERE workspace_id=?
          AND collection='staff'
          AND CAST(json_extract(data_json,'$.code')
            AS TEXT)=?
        )
        ON CONFLICT(workspace_id,collection,record_id)
        DO NOTHING
      `).bind(
        workspace,record.id,JSON.stringify(data),
        session.id,...auth,workspace,record.code
      ).run();

    } else {
      const patch = {
        ...record,
        name:record.name.trim()
      };

      result = await env.DB.prepare(`
        UPDATE nx_workspace_records
        SET data_json=json_patch(data_json,?),
            revision=revision+1,
            updated_by=?,
            updated_at=CURRENT_TIMESTAMP
        WHERE workspace_id=?
        AND collection='staff'
        AND record_id=?
        AND revision=?
        AND ${permitted}
        AND NOT EXISTS (
          SELECT 1 FROM nx_workspace_records r
          WHERE r.workspace_id=?
          AND r.collection='staff'
          AND r.record_id<>?
          AND CAST(json_extract(r.data_json,'$.code')
            AS TEXT)=?
        )
      `).bind(
        JSON.stringify(patch),session.id,
        workspace,record.id,revision,...auth,
        workspace,record.id,record.code
      ).run();
    }

    if (result.meta?.changes !== 1)
      return reply({
        error:"Record conflict or access changed"
      },409);

    return reply({
      ok:true,
      id:record.id,
      revision:creating ? 1 : revision+1
    },creating ? 201 : 200);

  } catch {
    return reply({error:"Record saving unavailable"},503);
  }
}


// NEXURA Central Database Stage 09
async function nxTaskSyncAPI(request, env, url) {
  const method = request.method;

  if (!["GET","POST","PUT"].includes(method))
    return reply({error:"Method not allowed"},405);

  if (!env.DB || !env.SESSION_SECRET)
    return reply({error:"Service unavailable"},503);

  const session = await readSession(request, env.SESSION_SECRET, env.DB);

  if (!session?.id || !session?.sub)
    return reply({error:"Unauthorized"},401);

  if (request.headers.get("X-Nexura-User")
      !== String(session.id))
    return reply({error:"Account mismatch"},403);


  const validId = v =>
    typeof v === "string" &&
    /^[a-zA-Z0-9_-]{8,100}$/.test(v) &&
    !["constructor","prototype","__proto__"].includes(v);

  const plain = v =>
    v !== null && typeof v === "object" &&
    !Array.isArray(v);

  function safeObject(v,depth=0) {
    if (depth > 20) return false;
    if (!v || typeof v !== "object") return true;

    return Object.keys(v).every(k =>
      !["__proto__","constructor","prototype"].includes(k)
      && safeObject(v[k],depth+1)
    );
  }

  try {
    const user = await env.DB.prepare(`
      SELECT id,role,status FROM users
      WHERE id=? AND google_sub=?
    `).bind(session.id,session.sub).first();

    if (!user || user.status !== "active" ||
        !["super_admin","admin","manager",
          "staff"].includes(user.role))
      return reply({error:"Access denied"},403);

    const scope=await nxTeamContext(env.DB,user);
    if(scope?.denied||(!scope&&user.role!=='super_admin'))return reply({error:"Staff account must be linked by Super Admin"},403);
    const owner=scope?scope.link.owner_id:user.id;
    const guard=scope?nxTeamScopeGuard(scope):null;
    const visible=scope?" AND json_extract(task_data,'$.staff') IN (SELECT value FROM json_each(?)) AND "+guard.sql:"";
    const visibleArgs=scope?[JSON.stringify([...scope.ids]),...guard.args]:[];
    if (method === "GET") {
      const after = url.searchParams.get("after") || "";
      if(!after)await nxReconcileStaffExpiry(env.DB,owner);

      if (after && !validId(after))
        return reply({error:"Invalid cursor"},400);

      const result = await env.DB.prepare(`
        SELECT id,title,description,status,
          due_date,created_at,updated_at,
          task_data,revision
        FROM tasks
        WHERE owner_id=? AND id>?${visible}
        ORDER BY id LIMIT 101
      `).bind(owner,after,...visibleArgs).all();

      const rows = result.results.slice(0,100);

      return reply({
        ok:true,
        tasks:rows,
        next_cursor:result.results.length>100
          ? rows[99].id : null
      });
    }

    if (user.role === "viewer")
      return reply({error:"Read-only access"},403);

    if (request.headers.get("Origin") !== url.origin)
      return reply({error:"Invalid origin"},403);

    let input;

    try {
      if (Number(request.headers.get(
          "Content-Length") || 0) > 16384)
        return reply({error:"Request too large"},413);

      const raw = await request.text();

      if (new TextEncoder().encode(raw).length > 16384)
        return reply({error:"Request too large"},413);

      input = JSON.parse(raw);

    } catch {
      return reply({error:"Invalid JSON"},400);
    }

    if (!plain(input) || !validId(input.id) ||
        !plain(input.task_data) ||
        input.task_data.id !== input.id ||
        !safeObject(input))
      return reply({error:"Invalid task data"},400);

    const task = input.task_data;

    if (typeof task.title !== "string" ||
        !task.title.trim() ||
        task.title.length > 200)
      return reply({error:"Invalid title"},400);

    if (task.note != null &&
        (typeof task.note !== "string" ||
         task.note.length > 5000))
      return reply({error:"Invalid note"},400);

    if (!["Planned","In process","Completed",
          "open","completed"].includes(task.status))
      return reply({error:"Invalid status"},400);

    if (task.subtasks != null &&
        (!Array.isArray(task.subtasks) ||
         !task.subtasks.every(x =>
           plain(x) &&
           typeof x.text === "string" &&
           typeof x.done === "boolean"
         )))
      return reply({error:"Invalid subtasks"},400);

    const due = task.due || null;

    if (due !== null) {
      const date = new Date(due + "T00:00:00Z");

      if (typeof due !== "string" ||
          !/^\d{4}-\d{2}-\d{2}$/.test(due) ||
          !Number.isFinite(date.getTime()) ||
          date.toISOString().slice(0,10) !== due)
        return reply({error:"Invalid due date"},400);
    }

    const revision = input.revision;

    if (method === "POST" ? revision !== 0 :
        (!Number.isSafeInteger(revision) ||
         revision < 1 ||
         revision >= Number.MAX_SAFE_INTEGER))
      return reply({error:"Invalid revision"},400);

    if(scope){
      if(!scope.ids.has(task.staff)||!nxTeamActive(scope.all.get(task.staff)))return reply({error:"Task must belong to your permitted staff"},403);
      for(const [field,col] of [['customer','customers'],['policy','policies']])if(task[field]){
        const v=nxTeamVisibility(col,scope);
        const row=await env.DB.prepare("SELECT r.data_json FROM nx_account_records r WHERE r.owner_id=? AND r.collection=? AND r.record_id=? AND "+v.sql+" AND "+guard.sql).bind(owner,col,task[field],...v.args,...guard.args).first();
        if(!row||JSON.parse(row.data_json).staff!==task.staff)return reply({error:"Task linkage outside your staff scope"},403);
      }
      {
       const existing=await env.DB.prepare("SELECT task_data FROM tasks WHERE owner_id=? AND id=?"+visible).bind(owner,task.id,...visibleArgs).first();
       if((existing?JSON.parse(existing.task_data).attachmentId||"": "")!==(task.attachmentId||""))return reply({error:"Use the authorized attachment upload endpoint"},403);
      }
    }
    const priorRow=method==="PUT"?await env.DB.prepare("SELECT task_data FROM tasks WHERE owner_id=? AND id=?"+visible).bind(owner,task.id,...visibleArgs).first():null;
    const prior=priorRow&&JSON.parse(priorRow.task_data);
    {const error=await nxValidateCustomValues(env.DB,owner,scope,'tasks',task,prior);if(error)return error;}
    if(prior?.expiryManaged||prior?.expirySuperseded){
      if(['staff','due','reminder','autoKey','expiryManaged','expirySuperseded'].some(k=>String(prior[k]??'')!==String(task[k]??''))||
        prior.expirySuperseded&&task.status!=='Completed'||prior.expiryManaged&&(task.repeatUnit&&task.repeatUnit!=='none'||task.dueTime))return reply({error:"Expiry dates are managed by the staff profile"},403);
    }else if(task.expiryManaged||task.expirySuperseded||String(task.autoKey||'').startsWith('staff-expiry:')){
      return reply({error:"Expiry reminders are managed by the server"},403);
    }
    const rawTask = JSON.stringify(task);

    if (new TextEncoder().encode(rawTask).length > 12000)
      return reply({error:"Task data too large"},413);

    const permission = scope?guard.sql:`
      EXISTS (
        SELECT 1 FROM users
        WHERE id=? AND google_sub=?
        AND status='active'
        AND role IN (
          'super_admin','admin','manager','staff'
        )
      ) AND COALESCE((SELECT generation FROM nx_business_reset WHERE owner_id=?),0)=?`;

    let result;

    if (method === "POST") {
      result = await env.DB.prepare(`
        INSERT INTO tasks (
          id,owner_id,title,description,status,
          due_date,task_data
        )
        SELECT ?,?,?,?,?,?,?
        WHERE ${permission}
        ON CONFLICT(id) DO NOTHING
      `).bind(
        input.id,owner,task.title.trim(),
        task.note || "",task.status,due,rawTask,
        ...(scope?guard.args:[user.id,session.sub,user.id,nxGenerationHeader(request)])
      ).run();

    } else {
      result = await env.DB.prepare(`
        UPDATE tasks SET
          title=?,description=?,status=?,
          due_date=?,task_data=?,
          updated_at=CURRENT_TIMESTAMP
        WHERE id=? AND owner_id=? AND revision=?${scope?visible:" AND "+permission}
      `).bind(
        task.title.trim(),task.note || "",
        task.status,due,rawTask,
        input.id,owner,revision,
        ...(scope?visibleArgs:[user.id,session.sub,user.id,nxGenerationHeader(request)])
      ).run();
    }

    if (result.meta?.changes !== 1)
      return reply({
        error:"Task conflict or access changed"
      },409);

    return reply({
      ok:true,
      id:input.id,
      revision:method === "POST" ? 1 : revision+1
    },method === "POST" ? 201 : 200);

  } catch {
    return reply({error:"Task sync unavailable"},503);
  }
}


/* Staff registration expiry is a D1-managed task, not two device-local
   tasks. Consolidation preserves old task IDs and historical records. */
const nxExpiryAuto=(a)=>`(json_extract(${a}.task_data,'$.autoKey') IN (
 'staff-expiry-'||json_extract(${a}.task_data,'$.staff')||'-warning',
 'staff-expiry-'||json_extract(${a}.task_data,'$.staff')||'-due',
 'staff-expiry:'||json_extract(${a}.task_data,'$.staff')||':'||json_extract(${a}.task_data,'$.due')
 ))`;
const nxExpirySchema=[
 "CREATE TABLE IF NOT EXISTS nx_staff_expiry_state(owner_id TEXT PRIMARY KEY,dirty INTEGER NOT NULL DEFAULT 1)",
 "CREATE INDEX IF NOT EXISTS nx_expiry_task_staff ON tasks(owner_id,json_extract(task_data,'$.staff'))",
 `CREATE VIEW IF NOT EXISTS nx_staff_expiry_current AS
  SELECT owner_id,record_id AS staff_id,json_extract(data_json,'$.expiryDate') AS due,
   date(json_extract(data_json,'$.expiryDate'),'-7 days')||'T09:00' AS reminder,
   'staff-expiry:'||record_id||':'||json_extract(data_json,'$.expiryDate') AS auto_key,
   substr('Renew staff registration / code · '||COALESCE(json_extract(data_json,'$.name'),record_id)||
    CASE WHEN COALESCE(json_extract(data_json,'$.code'),'')<>'' THEN ' ('||json_extract(data_json,'$.code')||')' ELSE '' END,1,200) AS title
  FROM nx_account_records WHERE collection='staff' AND COALESCE(json_extract(data_json,'$.deletedAt'),'')=''
   AND COALESCE(json_extract(data_json,'$.archivedAt'),'')=''
   AND json_extract(data_json,'$.expiryDate') GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'
   AND date(json_extract(data_json,'$.expiryDate'),'+0 days')=json_extract(data_json,'$.expiryDate')`,
 `CREATE VIEW IF NOT EXISTS nx_staff_expiry_winners AS SELECT s.*,(
  SELECT t.id FROM tasks t WHERE t.owner_id=s.owner_id AND json_extract(t.task_data,'$.staff')=s.staff_id
   AND json_extract(t.task_data,'$.due')=s.due AND ${nxExpiryAuto('t')}
   AND COALESCE(json_extract(t.task_data,'$.expirySuperseded'),0)=0
   ORDER BY CASE WHEN t.status IN ('Completed','completed') THEN 0 ELSE 1 END,
    CASE WHEN json_extract(t.task_data,'$.autoKey')=s.auto_key THEN 0 ELSE 1 END,
    CASE WHEN json_extract(t.task_data,'$.autoKey')='staff-expiry-'||s.staff_id||'-warning' THEN 0 ELSE 1 END,t.id LIMIT 1
  ) AS winner_id FROM nx_staff_expiry_current s`,
 ...['INSERT','UPDATE','DELETE'].map(event=>`CREATE TRIGGER IF NOT EXISTS nx_expiry_staff_${event.toLowerCase()} AFTER ${event} ON nx_account_records
  WHEN ${event==='DELETE'?'OLD':'NEW'}.collection='staff' ${event==='UPDATE'?"AND (json_extract(OLD.data_json,'$.expiryDate') IS NOT json_extract(NEW.data_json,'$.expiryDate') OR json_extract(OLD.data_json,'$.archivedAt') IS NOT json_extract(NEW.data_json,'$.archivedAt') OR json_extract(OLD.data_json,'$.deletedAt') IS NOT json_extract(NEW.data_json,'$.deletedAt') OR json_extract(OLD.data_json,'$.name') IS NOT json_extract(NEW.data_json,'$.name') OR json_extract(OLD.data_json,'$.code') IS NOT json_extract(NEW.data_json,'$.code'))":''}
  BEGIN INSERT INTO nx_staff_expiry_state(owner_id,dirty) VALUES(${event==='DELETE'?'OLD':'NEW'}.owner_id,1) ON CONFLICT(owner_id) DO UPDATE SET dirty=1; END`),
 ...['INSERT','UPDATE','DELETE'].map(event=>`CREATE TRIGGER IF NOT EXISTS nx_expiry_task_${event.toLowerCase()} AFTER ${event==='UPDATE'?'UPDATE OF task_data,status,due_date':event} ON tasks
  WHEN ${event==='INSERT'?nxExpiryAuto('NEW'):event==='DELETE'?nxExpiryAuto('OLD'):nxExpiryAuto('OLD')+' OR '+nxExpiryAuto('NEW')}
  BEGIN INSERT INTO nx_staff_expiry_state(owner_id,dirty) VALUES(${event==='DELETE'?'OLD':'NEW'}.owner_id,1) ON CONFLICT(owner_id) DO UPDATE SET dirty=1; END`)
];
const nxExpiryReady=new WeakMap();
async function nxReconcileStaffExpiry(db,owner){
 let ready=nxExpiryReady.get(db);
 if(!ready){ready=db.batch(nxExpirySchema.map(q=>db.prepare(q))).catch(e=>{nxExpiryReady.delete(db);throw e;});nxExpiryReady.set(db,ready);}
 await ready;
 const state=await db.prepare("SELECT dirty FROM nx_staff_expiry_state WHERE owner_id=?").bind(owner).first();
 if(state?.dirty===0)return;
 await db.batch([
 // Existing completion wins over an outstanding duplicate; otherwise the
 // original warning is preferred. Never delete an existing task or its file.
 db.prepare(`UPDATE tasks AS t SET title=w.title,due_date=w.due,status=CASE WHEN t.status IN ('Completed','completed') THEN 'Completed' ELSE t.status END,
  task_data=json_set(t.task_data,'$.title',w.title,'$.due',w.due,'$.reminder',w.reminder,'$.autoKey',w.auto_key,'$.expiryManaged',1,
   '$.status',CASE WHEN t.status IN ('Completed','completed') THEN 'Completed' ELSE t.status END),
  updated_at=datetime('now')
  FROM nx_staff_expiry_winners w WHERE t.owner_id=? AND t.owner_id=w.owner_id AND t.id=w.winner_id
  AND (json_extract(t.task_data,'$.autoKey') IS NOT w.auto_key OR json_extract(t.task_data,'$.expiryManaged') IS NOT 1 OR t.title IS NOT w.title
   OR t.due_date IS NOT w.due OR json_extract(t.task_data,'$.reminder') IS NOT w.reminder OR t.status='completed')`).bind(owner),
 // Retain superseded records in the completed archive. When the expiry
 // date changes, only the new date will have an open reminder.
 db.prepare(`UPDATE tasks AS t SET status='Completed',task_data=json_set(t.task_data,'$.status','Completed','$.expirySuperseded',1,
  '$.expiryCloseReason','Expiry renewed, removed or duplicate reminder consolidated',
  '$.completedAt',COALESCE(json_extract(t.task_data,'$.completedAt'),strftime('%Y-%m-%dT%H:%M:%fZ','now'))),
  updated_at=datetime('now') WHERE t.owner_id=? AND ${nxExpiryAuto('t')}
  AND COALESCE(json_extract(t.task_data,'$.expirySuperseded'),0)=0
  AND NOT EXISTS(SELECT 1 FROM nx_staff_expiry_winners w WHERE w.owner_id=t.owner_id AND w.winner_id=t.id)`).bind(owner),
 // New schedule only when no existing task (including a completed one)
 // represents that staff member and expiry date.
 db.prepare(`WITH pending AS MATERIALIZED (
  SELECT lower(hex(randomblob(16))) AS id,* FROM nx_staff_expiry_winners WHERE owner_id=? AND winner_id IS NULL)
  INSERT INTO tasks(id,owner_id,title,description,status,due_date,task_data)
  SELECT id,owner_id,title,'Renew staff registration by the expiry date.','Planned',due,
   json_object('id',id,'staff',staff_id,'title',title,'due',due,'reminder',reminder,'status','Planned','autoKey',auto_key,
    'expiryManaged',1,'note','Renew staff registration by the expiry date.') FROM pending`).bind(owner),
 db.prepare("INSERT INTO nx_staff_expiry_state(owner_id,dirty) VALUES(?,0) ON CONFLICT(owner_id) DO UPDATE SET dirty=0").bind(owner)
 ]);
}

/* Shared staff records: the signed-in user is never trusted as the owner supplied
   by a client. All scope decisions are derived from the owner's D1 staff hierarchy. */
const nxTeamRanks=['Sales Representative','Sales Manager','Senior Sales Manager','Area Manager'];
const nxTeamRoles={ 'Sales Representative':'staff','Sales Manager':'manager','Senior Sales Manager':'manager','Area Manager':'admin' };
const nxTeamSchema=[
 'CREATE TABLE IF NOT EXISTS nx_team_file_uploads(owner_id TEXT NOT NULL,file_id TEXT NOT NULL,actor_id TEXT NOT NULL,link_version TEXT NOT NULL,collection TEXT NOT NULL,record_id TEXT NOT NULL,revision INTEGER NOT NULL,created_at INTEGER NOT NULL DEFAULT (unixepoch()),PRIMARY KEY(owner_id,file_id))',
 "CREATE TABLE IF NOT EXISTS nx_team_access(user_id TEXT PRIMARY KEY REFERENCES users(id),owner_id TEXT NOT NULL REFERENCES users(id),staff_id TEXT NOT NULL,identifier_kind TEXT NOT NULL CHECK(identifier_kind IN ('code','nationalId')),version TEXT NOT NULL,UNIQUE(owner_id,staff_id))",
 "CREATE TABLE IF NOT EXISTS nx_team_epochs(owner_id TEXT PRIMARY KEY,epoch INTEGER NOT NULL DEFAULT 0)",
 "CREATE TABLE IF NOT EXISTS nx_sync_versions(owner_id TEXT PRIMARY KEY,version INTEGER NOT NULL DEFAULT 0)",
 ...['nx_account_records','nx_workflow_records','tasks'].flatMap(table=>['INSERT','UPDATE','DELETE'].map(event=>`CREATE TRIGGER IF NOT EXISTS nx_version_${table}_${event.toLowerCase()} AFTER ${event==='UPDATE'&&table==='tasks'?'UPDATE OF task_data':event} ON ${table} BEGIN INSERT INTO nx_sync_versions(owner_id,version) VALUES(${event==='DELETE'?'OLD':'NEW'}.owner_id,1) ON CONFLICT(owner_id) DO UPDATE SET version=version+1; END`)),

 "CREATE INDEX IF NOT EXISTS nx_team_manager_idx ON nx_account_records(owner_id,collection,json_extract(data_json,'$.manager')) WHERE collection='staff'",
 "CREATE TRIGGER IF NOT EXISTS nx_team_epoch_insert AFTER INSERT ON nx_account_records WHEN NEW.collection='staff' BEGIN INSERT INTO nx_team_epochs(owner_id,epoch) VALUES(NEW.owner_id,1) ON CONFLICT(owner_id) DO UPDATE SET epoch=epoch+1; END",
 "CREATE TRIGGER IF NOT EXISTS nx_team_epoch_update AFTER UPDATE ON nx_account_records WHEN NEW.collection='staff' BEGIN INSERT INTO nx_team_epochs(owner_id,epoch) VALUES(NEW.owner_id,1) ON CONFLICT(owner_id) DO UPDATE SET epoch=epoch+1; END",
 "CREATE TRIGGER IF NOT EXISTS nx_team_epoch_delete AFTER DELETE ON nx_account_records WHEN OLD.collection='staff' BEGIN INSERT INTO nx_team_epochs(owner_id,epoch) VALUES(OLD.owner_id,1) ON CONFLICT(owner_id) DO UPDATE SET epoch=epoch+1; END"
];
const nxTeamReady=new WeakMap();
function nxPrepareTeam(db){
 let ready=nxTeamReady.get(db);
 if(!ready){ready=db.batch(nxTeamSchema.map(sql=>db.prepare(sql))).catch(error=>{nxTeamReady.delete(db);throw error;});nxTeamReady.set(db,ready);}
 return ready;
}
const nxTeamActive=s=>s&&!s.deletedAt&&!s.archivedAt;
const nxTeamNormalize=(value,kind)=>String(value??'').trim().toLowerCase().replace(kind==='nationalId'?/[\s-]/g:/\s/g,'');
function nxTeamTree(staff,rootId){
 const all=new Map(staff.filter(s=>s&&typeof s.id==='string').map(s=>[s.id,s]));
 const root=all.get(rootId),rank=nxTeamRanks.indexOf(root?.designation);
 if(!nxTeamActive(root)||rank<0)return null;
 const children=new Map();
 for(const s of all.values()){
  if(!s.manager||nxTeamRanks.indexOf(s.designation)<0)continue;
  const parent=all.get(s.manager);
  if(!nxTeamActive(parent)||nxTeamRanks.indexOf(parent.designation)<=nxTeamRanks.indexOf(s.designation))continue;
  if(!children.has(parent.id))children.set(parent.id,[]);
  children.get(parent.id).push(s);
 }
 const ids=new Set([rootId]),queue=[rootId];
 for(let i=0;i<queue.length;i++)for(const child of children.get(queue[i])||[]){
  if(child.deletedAt||ids.has(child.id))continue;
  ids.add(child.id);if(!child.archivedAt)queue.push(child.id);
 }
 let areaId='',current=root;const visited=new Set();
 while(nxTeamActive(current)&&!visited.has(current.id)){
  visited.add(current.id);
  if(current.designation==='Area Manager'){areaId=current.id;break;}
  const next=all.get(current.manager);
  if(!next||nxTeamRanks.indexOf(next.designation)<=nxTeamRanks.indexOf(current.designation))break;
  current=next;
 }
 return {all,root,rank,ids,areaId};
}
async function nxReadSyncVersion(db,userId,ownerId){
 const exists=await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='nx_sync_versions'").first();
 if(!exists)return null;
 const rows=await db.prepare("SELECT owner_id,version FROM nx_sync_versions WHERE owner_id IN (?,?)").bind(userId,ownerId).all();
 const versions=new Map(rows.results.map(r=>[r.owner_id,r.version]));
 // Only an opaque change marker, no other staff IDs, record counts or content.
 const raw=[versions.get(ownerId)||0,versions.get(userId)||0].join(':');
 const digest=await crypto.subtle.digest('SHA-256',encoder.encode(raw));
 return base64url(new Uint8Array(digest));
}
async function nxTeamStaff(db,ownerId){
 const rows=await db.prepare("SELECT data_json FROM nx_account_records WHERE owner_id=? AND collection='staff' LIMIT 5001").bind(ownerId).all();
 if(rows.results.length>5000)throw Error('Staff scope requires pagination');
 return rows.results.map(r=>JSON.parse(r.data_json));
}
async function nxTeamStaffForRoot(db,ownerId,rootId,summary=false){
 const sql=`WITH RECURSIVE
  up(id) AS (SELECT ? UNION SELECT json_extract(r.data_json,'$.manager') FROM nx_account_records r JOIN up ON r.record_id=up.id WHERE r.owner_id=? AND r.collection='staff' AND json_extract(r.data_json,'$.manager') IS NOT NULL),
  down(id) AS (SELECT ? UNION SELECT r.record_id FROM nx_account_records r JOIN down ON json_extract(r.data_json,'$.manager')=down.id WHERE r.owner_id=? AND r.collection='staff')
  SELECT data_json FROM nx_account_records WHERE owner_id=? AND collection='staff' AND record_id IN (SELECT id FROM up ${summary?'':'UNION SELECT id FROM down'}) LIMIT 5001`;
 const rows=await db.prepare(sql).bind(rootId,ownerId,rootId,ownerId,ownerId).all();
 if(rows.results.length>5000)throw Error('Staff scope requires pagination');
 return rows.results.map(r=>JSON.parse(r.data_json));
}
async function nxTeamLink(db,userId){
 // The schema is initialized by Super Admin account management. An older
 // deployment without this table has no shared links, never implicit access.
 const exists=await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='nx_team_access'").first();
 if(!exists)return null;
 return db.prepare("SELECT a.*,u.status AS owner_status,u.role AS owner_role,COALESCE(e.epoch,0) AS epoch FROM nx_team_access a JOIN users u ON u.id=a.owner_id LEFT JOIN nx_team_epochs e ON e.owner_id=a.owner_id WHERE a.user_id=?").bind(userId).first();
}
async function nxTeamContext(db,user,summary=false){
 if(!['admin','manager','staff'].includes(user.role))return null;
 const link=await nxTeamLink(db,user.id);
 if(!link)return null;
 if(link.owner_role!=='super_admin'||link.owner_status!=='active'||await nxAccountBlocked(db,link.owner_id))return {denied:true};
 const tree=nxTeamTree(await nxTeamStaffForRoot(db,link.owner_id,link.staff_id,summary),link.staff_id);
 if(!tree||nxTeamRoles[tree.root.designation]!==user.role)return {denied:true};
 return {...tree,link,user};
}
function nxTeamScopeGuard(scope){
 return {sql:"EXISTS (SELECT 1 FROM nx_team_access a JOIN users u ON u.id=a.user_id JOIN users o ON o.id=a.owner_id LEFT JOIN nx_team_epochs e ON e.owner_id=a.owner_id WHERE a.user_id=? AND a.owner_id=? AND a.staff_id=? AND a.version=? AND COALESCE(e.epoch,0)=? AND u.status='active' AND u.role=? AND o.status='active' AND o.role='super_admin' AND NOT EXISTS(SELECT 1 FROM nx_account_access x WHERE x.user_id IN (u.id,o.id) AND (x.blocked=1 OR x.archived=1 OR x.block_at<=unixepoch())))",args:[scope.user.id,scope.link.owner_id,scope.root.id,scope.link.version,scope.link.epoch,scope.user.role]};
}
// Each expression is parameterized and uses only IDs proven by the server.
// No client-provided owner, code, role, scope list or historical channel is trusted.
function nxTeamVisibility(collection,scope,alias='r'){
 const owner=scope.link.owner_id,ids=JSON.stringify([...scope.ids]),args=[];
 const field=(a,k)=>"json_extract("+a+".data_json,'$."+k+"')";
 const member=(a,k)=>{args.push(ids);return field(a,k)+" IN (SELECT value FROM json_each(?))";};
 const exists=(a,k,col,expression)=>{
  args.push(owner,col);
  return "EXISTS (SELECT 1 FROM nx_account_records "+a+" WHERE "+a+".owner_id=? AND "+a+".collection=? AND "+a+".record_id="+k+" AND ("+expression()+"))";
 };
 const optional=(a,k,condition)=>"("+field(a,k)+" IS NULL OR "+field(a,k)+"='' OR "+condition()+")";
 const customer=(a,k)=>exists('c',field(a,k),'customers',()=>member('c','staff'));
 const policy=(a,k)=>exists('p',field(a,k),'policies',()=>member('p','staff')+" AND "+optional('p','customer',()=>customer('p','customer')));
 const book=(a,k)=>exists('b',field(a,k),'cashbooks',()=>member('b','staffId')+" OR ("+field('b','staffId')+" IS NULL AND "+member('b','nxScopeStaff')+")");
 const file=(a,k)=>exists('f',field(a,k),'files',()=>direct('f')+" AND "+optional('f','customer',()=>customer('f','customer'))+" AND "+optional('f','policy',()=>policy('f','policy')));
 const direct=a=>"("+member(a,'staff')+" OR ("+"COALESCE("+field(a,'staff')+",'')='' AND "+member(a,'nxScopeStaff')+"))";
 let sql='0';
 if(collection==='taskOccurrences'){args.push(owner,ids);sql="EXISTS (SELECT 1 FROM tasks t WHERE t.owner_id=? AND t.id="+field(alias,'taskId')+" AND json_extract(t.task_data,'$.staff') IN (SELECT value FROM json_each(?)))";}
 else if(collection==='staff'){args.push(ids);sql=alias+".record_id IN (SELECT value FROM json_each(?))";}
 else if(collection==='customers'||collection==='performanceEntries')sql=member(alias,'staff');
 else if(collection==='policies')sql=member(alias,'staff')+" AND "+optional(alias,'customer',()=>customer(alias,'customer'));
 else if(collection==='events'||collection==='renewals')sql=policy(alias,'policy')+" AND "+optional(alias,'staff',()=>member(alias,'staff'));
 else if(collection==='customFieldDefs'){args.push(scope.areaId);sql="(COALESCE("+field(alias,'areaId')+",'')='' OR "+field(alias,'areaId')+"=?)";}
 else if(collection==='criteria'){args.push(scope.areaId);sql="("+field(alias,'areaId')+"=? AND "+field(alias,'areaId')+"<>'' OR "+"COALESCE("+field(alias,'areaId')+",'')='')";}
 else if(collection==='targets'){args.push(scope.areaId);sql="(COALESCE("+field(alias,'staff')+",'')='' AND ("+field(alias,'areaId')+"=? OR "+"COALESCE("+field(alias,'areaId')+",'')='') OR "+member(alias,'staff')+")";}
 else if(collection==='cashbooks')sql=member(alias,'staffId')+" OR ("+field(alias,'staffId')+" IS NULL AND "+member(alias,'nxScopeStaff')+")";
 else if(collection==='transactions')sql=book(alias,'book')+" AND ("+field(alias,'personType')+"='Staff' AND "+member(alias,'personId')+" OR "+field(alias,'personType')+"='Customer' AND "+customer(alias,'personId')+" OR COALESCE("+field(alias,'personType')+",'Other')='Other')";
 else if(collection==='files'||collection==='customLists')sql=direct(alias)+" AND "+optional(alias,'customer',()=>customer(alias,'customer'))+" AND "+optional(alias,'policy',()=>policy(alias,'policy'));
 else if(collection==='movements')sql=file(alias,'file')+" AND "+optional(alias,'staff',()=>member(alias,'staff'));
 else if(collection==='dispatches')sql=direct(alias);
 else if(collection==='customRows')sql=exists('l',field(alias,'listId'),'customLists',()=>direct('l')+" AND "+optional('l','customer',()=>customer('l','customer')));
 return {sql:'('+sql+')',args};
}
function nxTeamChannel(scope,id){
 const chain=[],seen=new Set();let current=scope.all.get(id);
 while(nxTeamActive(current)&&!seen.has(current.id)){
  seen.add(current.id);chain.push({id:current.id,name:current.name,code:current.code,designation:current.designation});
  const parent=scope.all.get(current.manager);
  if(!parent||nxTeamRanks.indexOf(parent.designation)<=nxTeamRanks.indexOf(current.designation))break;
  current=parent;
 }
 return chain;
}
// Custom fields are metadata and scalar values, never executable code or SQL identifiers.
const nxCustomKinds=['tasks','staff','customers','proposals','payments','policies','criteria','targets','performanceEntries','cashbooks','transactions','files','movements','dispatches','customLists'];
const nxCustomTypes=['text','longText','number','currency','percent','date','dropdown','yesNo','formula'];
const nxCustomNumeric=['number','currency','percent'];
const nxCustomId=v=>typeof v==='string'&&/^cf_[A-Za-z0-9_-]{1,80}$/.test(v);
const nxCustomPlain=v=>v&&typeof v==='object'&&!Array.isArray(v);
function nxCustomValueValid(def,value){
 if(value==='')return true;
 if(def.type==='text'||def.type==='longText')return typeof value==='string'&&value.length<=(def.type==='text'?250:1500);
 if(nxCustomNumeric.includes(def.type))return typeof value==='number'&&Number.isFinite(value)&&Math.abs(value)<=1e12&&(def.type!=='percent'||value>=0&&value<=100);
 if(def.type==='yesNo')return value==='Yes'||value==='No';
 if(def.type==='dropdown')return Array.isArray(def.options)&&def.options.includes(value);
 if(def.type==='date')return typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value))&&new Date(value).toISOString().slice(0,10)===value;
 return false;
}
async function nxValidateCustomDef(db,owner,record,before,scope){
 const denied=()=>reply({error:'Unauthorized custom field scope'},403);
 if(!nxCustomId(record.id)||!nxCustomKinds.includes(record.kind)||!nxCustomTypes.includes(record.type)||typeof record.label!=='string'||!record.label.trim()||record.label.length>80||typeof record.areaId!=='string'||!Number.isInteger(record.order)||record.order<0||record.order>10000||['required','showTable','archived'].some(k=>typeof record[k]!=='boolean'))return reply({error:'Invalid custom field definition'},400);
 if(scope&&(scope.rank!==3||!scope.areaId||record.areaId!==scope.areaId||before&&before.areaId!==scope.areaId))return denied();
 if(!scope&&record.areaId){const area=await db.prepare("SELECT data_json FROM nx_account_records WHERE owner_id=? AND collection='staff' AND record_id=?").bind(owner,record.areaId).first();const person=area&&JSON.parse(area.data_json);if(!nxTeamActive(person)||person.designation!=='Area Manager')return denied();}
 if(!record.archived&&(!before||before.archived)){
  const count=await db.prepare("SELECT COUNT(*) AS n FROM nx_custom_field_defs WHERE owner_id=? AND json_extract(data_json,'$.kind')=? AND json_extract(data_json,'$.areaId')=? AND json_extract(data_json,'$.archived')=0").bind(owner,record.kind,record.areaId).first();
  if(Number(count?.n)>=30)return reply({error:'Maximum 30 active fields per table and area'},400);
 }
 if(before&&['kind','type','areaId'].some(k=>before[k]!==record[k]))return reply({error:'Field type, table and area cannot be changed. Archive and create a new field instead.'},400);
 if(!Array.isArray(record.options)||record.options.length>30||record.options.some(x=>typeof x!=='string'||!x.trim()||x.length>100)||new Set(record.options).size!==record.options.length||record.type==='dropdown'&&!record.options.length)return reply({error:'Invalid dropdown choices'},400);
 if(before?.type==='dropdown'&&before.options.some(x=>!record.options.includes(x)))return reply({error:'Keep existing choices to preserve historical values'},400);
 if(record.type==='formula'){
  if(!['+','-','*','/'].includes(record.operator)||!nxCustomId(record.left)||!nxCustomId(record.right)||record.left===record.id||record.right===record.id||record.required||record.defaultValue!=='')return reply({error:'Invalid calculated field'},400);
  for(const key of [record.left,record.right]){const row=await db.prepare("SELECT data_json FROM nx_custom_field_defs WHERE owner_id=? AND record_id=?").bind(owner,key).first();const def=row&&JSON.parse(row.data_json);if(!def||def.kind!==record.kind||!nxCustomNumeric.includes(def.type)||def.areaId!==''&&def.areaId!==record.areaId)return reply({error:'Formula operands must be numeric custom fields in the same table and scope'},400);}
 }else if(!nxCustomValueValid(record,record.defaultValue))return reply({error:'Invalid default value'},400);
 const allowed=['id','kind','type','label','areaId','order','required','showTable','archived','options','defaultValue','operator','left','right','createdAt','updatedAt'];
 if(Object.keys(record).some(k=>!allowed.includes(k)))return reply({error:'Invalid definition property'},400);
 return null;
}
async function nxCustomRecordArea(db,owner,kind,record){
 if(kind==='staff'&&record.designation==='Area Manager')return record.id;
 let staff=kind==='staff'?record.manager:record.staff||record.staffId||record.nxScopeStaff;
 if(!staff&&kind==='transactions'&&record.book){const row=await db.prepare("SELECT data_json FROM nx_account_records WHERE owner_id=? AND collection='cashbooks' AND record_id=?").bind(owner,record.book).first();const book=row&&JSON.parse(row.data_json);staff=book?.staffId||book?.nxScopeStaff;}
 if(!staff&&kind==='movements'&&record.file){const row=await db.prepare("SELECT data_json FROM nx_account_records WHERE owner_id=? AND collection='files' AND record_id=?").bind(owner,record.file).first();const f=row&&JSON.parse(row.data_json);staff=f?.staff||f?.nxScopeStaff;}
 if(!staff)return typeof record.areaId==='string'?record.areaId:'';
 const seen=new Set();for(let depth=0;staff&&depth<8&&!seen.has(staff);depth++){seen.add(staff);const row=await db.prepare("SELECT data_json FROM nx_account_records WHERE owner_id=? AND collection='staff' AND record_id=?").bind(owner,staff).first();const p=row&&JSON.parse(row.data_json);if(!p||p.deletedAt)break;if(p.designation==='Area Manager')return p.id;staff=p.manager;}
 return '';
}
async function nxValidateCustomValues(db,owner,scope,kind,record,before){
 if(record.deletedAt)return null;
 const check=async(target,old,k,context)=>{
  const previous=old?.nxCustomValues;
  if(target.nxCustomValues===undefined){if(previous!==undefined)target.nxCustomValues=previous;return null;}
  const values=target.nxCustomValues;if(!nxCustomPlain(values)||Object.keys(values).length>100||Object.keys(values).some(key=>!nxCustomId(key)))return reply({error:'Invalid custom field values'},400);
  // A legacy device or an archived/hidden field must never erase existing values.
  const merged={...(previous||{}),...values};
  if(Object.keys(merged).length>100||encoder.encode(JSON.stringify(merged)).length>(k==='tasks'?4000:10000))return reply({error:'Custom values exceed record limit'},400);
  let area=scope?.areaId;
  for(const [key,value] of Object.entries(values)){
   if(previous&&Object.hasOwn(previous,key)&&previous[key]===value)continue;
   const row=await db.prepare("SELECT data_json FROM nx_custom_field_defs WHERE owner_id=? AND record_id=?").bind(owner,key).first();
   const def=row&&JSON.parse(row.data_json);
   if(!def||def.kind!==k||def.archived||def.type==='formula')return reply({error:'Custom field unavailable or archived'},400);
   if(def.areaId){if(area===undefined)area=await nxCustomRecordArea(db,owner,k,context);if(def.areaId!==area)return reply({error:'Custom field outside permitted area'},403);}
   if(!nxCustomValueValid(def,value)||def.required&&value==='')return reply({error:'Invalid value for '+def.label},400);
  }
  target.nxCustomValues=merged;return null;
 };
 const result=await check(record,before,kind,record);if(result)return result;
 if(kind==='customers')for(const child of ['proposals','payments'])if(Array.isArray(record[child])){
  const old=new Map((Array.isArray(before?.[child])?before[child]:[]).map(r=>[r.id,r]));
  for(const item of record[child])if(nxCustomPlain(item)&&!item.deletedAt){const error=await check(item,old.get(item.id),child,{...record,...item,staff:record.staff});if(error)return error;}
 }
 return null;
}

// Validate new payment metadata in both scoped-staff and super-admin writes.
// Older clients/records without a mode remain valid; do not invent a mode.
function nxClientPaymentDetailsError(record,before){
 const oldPayments=Array.isArray(before?.payments)?before.payments:[];
 const payments=Array.isArray(record?.payments)?record.payments:[];
 const keys=['paymentMode','accountNumber','chequeNumber'];
 const validNumber=value=>typeof value==='string'&&value.trim()===value&&value.length>0&&value.length<=64&&!/[\x00-\x1f\x7f]/.test(value);
 const validDate=value=>typeof value==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(value)&&Number.isFinite(Date.parse(value+'T00:00:00Z'))&&new Date(value+'T00:00:00Z').toISOString().slice(0,10)===value;
 const today=new Date(Date.now()+5*60*60*1000).toISOString().slice(0,10);
 const oldById=new Map(oldPayments.map(p=>[p.id,p]));
 const posted=p=>Boolean(p?.policyId||p?.postedAt);
 const conflict=error=>reply({error},409),invalid=error=>reply({error},400);
 for(const p of payments){
  if(!p||typeof p!=='object')continue;
  const old=oldById.get(p.id),bankChanged=keys.some(k=>old?.[k]!==p[k]),wasPosted=posted(old),isPosted=posted(p);
  const clearance=p.chequeClearanceDate??'',previous=old?.chequeClearanceDate??'';
  const bypass=p.chequeClearanceBypassAt??'',previousBypass=old?.chequeClearanceBypassAt??'';
  const clearedAt=p.chequeClearedAt??'',previousClearedAt=old?.chequeClearedAt??'';
  if(bankChanged&&wasPosted)return conflict('Posted payment details are protected');
  if(p.deletedAt)continue;
  if(bankChanged){
   if(p.paymentMode==='cash'){
    if((p.accountNumber??'')!==''||(p.chequeNumber??'')!=='')return invalid('Cash payments must not contain cheque details');
   }else if(p.paymentMode==='cheque'){
    if(!validNumber(p.accountNumber)||!validNumber(p.chequeNumber))return invalid('Cheque requires a valid account number and cheque number');
   }else return invalid('Invalid payment mode');
  }
  if(p.paymentMode!=='cheque'){
   if(clearance!==''||bypass!==''||clearedAt!=='')return invalid('Only a cheque can have clearance details');
   continue;
  }
  const identityChanged=bankChanged||String(old?.amount??'')!==String(p.amount??'')||String(old?.date??'')!==String(p.date??'');
  if(wasPosted&&identityChanged)return conflict('Posted cheque details are protected');
  // If an unposted cheque was edited then cleared again while offline, a new
  // clearance action timestamp distinguishes that from stale carried evidence.
  if(previous&&identityChanged&&clearance&&(!clearedAt||clearedAt===previousClearedAt))return conflict('Clearance must be reset when cheque details change');
  if(previous&&!identityChanged&&(clearance!==previous||clearedAt!==previousClearedAt))return conflict('Recorded cheque clearance date is protected');
  if(clearedAt!==''&&(!clearance||typeof clearedAt!=='string'||!Number.isFinite(Date.parse(clearedAt))))return invalid('Invalid cheque clearance evidence');
  if(clearance!==''&&(!validDate(clearance)||(validDate(p.date)&&clearance<p.date)||clearance>today))return invalid('Invalid cheque clearance date');
  if(previousBypass&&bypass!==previousBypass)return conflict('Issuance without clearance audit is protected');
  // Only the actual posting can create bypass evidence. A late clearance
  // may be recorded after posting, without changing policy/credit data.
  if(bypass!==''&&(!isPosted||bypass!==p.postedAt||typeof bypass!=='string'||!Number.isFinite(Date.parse(bypass))||wasPosted&&bypass!==previousBypass))return invalid('Invalid proceed-without-clearance record');
  if(isPosted&&!wasPosted&&!clearance&&!bypass)return invalid('Record cheque clearance or explicitly proceed without clearance');
 }
 return null;
}

// Customer removal is a tombstone, not a physical deletion. Enforce the same
// rules for the owner and for linked staff, independently of the browser.
function nxClientRemovalError(record,before){
 const rows=(client,key)=>Array.isArray(client?.[key])?client[key]:[];
 const posted=payment=>Boolean(payment?.policyId||payment?.postedAt);
 const issued=client=>['Policy Records','Policy Issued'].includes(client?.stage)||rows(client,'payments').some(posted);
 const progress=(client,key)=>rows(client,key).some(x=>!x.deletedAt)||
  (!rows(client,key).length&&(key==='proposals'?Boolean(client?.proposalChecked):Boolean(client?.submissionChecked||Number(client?.submissionAmount)>0||client?.submissionDate)));
 const conflict=message=>reply({error:message},409);
 if(before?.deletedAt&&!record.deletedAt)return conflict('Customer was deleted');
 for(const key of ['proposals','payments']){
  for(const old of rows(before,key)){
   const next=rows(record,key).find(x=>x.id===old.id);
   if(!next)return conflict('Retain proposal and submission history; use Delete instead');
   if(old.deletedAt&&!next.deletedAt)return conflict('Proposal or submission was deleted');
   if(key==='payments'&&posted(old)&&(next.deletedAt||next.policyId!==old.policyId||next.postedAt!==old.postedAt))return conflict('Posted submissions are protected');
   if(key==='proposals'&&!old.deletedAt&&next.deletedAt&&rows(record,'payments').some(payment=>payment.proposalId===old.id&&(!payment.deletedAt||posted(payment))))return conflict('Remove the unposted submission before removing its proposal');
  }
 }
 if(record.deletedAt&&(issued(record)||issued(before)||progress(record,'proposals')||progress(record,'payments')))return conflict('Only an expected customer without issued policy, discussion or submission may be deleted');
 return nxClientPaymentDetailsError(record,before);
}
// Cross-record checks must be part of the actual atomic D1 write: a policy
// may have been issued by another user after the confirmation countdown.
function nxClientWriteGuard(collection,record,owner,revision=1){
 if(collection==='customers'&&record.deletedAt)return {sql:" AND NOT EXISTS (SELECT 1 FROM nx_account_records p WHERE p.owner_id=? AND p.collection='policies' AND json_extract(p.data_json,'$.customer')=?)",args:[owner,record.id]};
 if(collection==='customers'){
  const removed=(Array.isArray(record.payments)?record.payments:[]).filter(payment=>payment.deletedAt).map(payment=>payment.id);
  if(removed.length)return {sql:" AND NOT EXISTS (SELECT 1 FROM nx_account_records p WHERE p.owner_id=? AND p.collection='policies' AND json_extract(p.data_json,'$.customer')=? AND json_extract(p.data_json,'$.paymentId') IN (SELECT value FROM json_each(?)))",args:[owner,record.id,JSON.stringify(removed)]};
 }
 const checks=[],args=[];
 if(collection==='policies'&&record.customer&&!record.deletedAt){
  checks.push(" AND NOT EXISTS (SELECT 1 FROM nx_account_records c WHERE c.owner_id=? AND c.collection='customers' AND c.record_id=? AND COALESCE(json_extract(c.data_json,'$.deletedAt'),'')<>'')");args.push(owner,record.customer);
 }
 // Customer records sync before policies/renewals. Enforce the decision at the
 // D1 insertion too, so a rejected/stale customer write cannot post its cheque.
 // Existing policy edits and unlinked direct/cash/legacy entries are unchanged.
 if(revision===0&&record.paymentId&&!record.deletedAt&&['policies','renewals'].includes(collection)){
  const policy=collection==='policies',customer=policy?"c.record_id=?":"c.record_id=(SELECT json_extract(pr.data_json,'$.customer') FROM nx_account_records pr WHERE pr.owner_id=? AND pr.collection='policies' AND pr.record_id=?)";
  const match="SELECT 1 FROM nx_account_records c, json_each(c.data_json,'$.payments') pay WHERE c.owner_id=? AND c.collection='customers' AND "+customer+" AND json_extract(pay.value,'$.id')=? AND json_extract(pay.value,'$.paymentMode')='cheque'";
  const ready="COALESCE(json_extract(c.data_json,'$.deletedAt'),'')='' AND COALESCE(json_extract(pay.value,'$.deletedAt'),'')='' AND COALESCE(json_extract(pay.value,'$.policyId'),'')=? AND COALESCE(json_extract(pay.value,'$.postedAt'),'')<>'' AND (COALESCE(json_extract(pay.value,'$.chequeClearanceDate'),'')<>'' OR json_extract(pay.value,'$.chequeClearanceBypassAt')=json_extract(pay.value,'$.postedAt'))";
  // New clients identify the linked cheque explicitly, so its committed
  // customer evidence must exist. For older clients block known uncleared
  // cheque links while preserving unrelated legacy imports.
  checks.push(record.sourcePaymentMode==='cheque'?" AND EXISTS ("+match+" AND ("+ready+"))":" AND NOT EXISTS ("+match+" AND NOT COALESCE(("+ready+"),0))");
  args.push(owner,...(policy?[record.customer]:[owner,record.policy]),record.paymentId,policy?record.id:record.policy);
 }
 return {sql:checks.join(''),args};
}

async function nxTeamRecordAPI(request,env,url,scope,collection){
 const db=env.DB,owner=scope.link.owner_id,guard=nxTeamScopeGuard(scope),valid=v=>typeof v==='string'&&/^[A-Za-z0-9_-]{1,100}$/.test(v)&&!['constructor','prototype','__proto__'].includes(v);
 const visibility=nxTeamVisibility(collection,scope),table=collection==='customFieldDefs'?'nx_custom_field_defs':collection==='taskOccurrences'?'nx_workflow_records':'nx_account_records';
 if(['attachments','workflowLinks'].includes(collection))return reply({ok:true,records:[],next_cursor:null},request.method==='GET'?200:403);
 if(request.method==='GET'){
  const after=url.searchParams.get('after')||'';
  if(after&&!valid(after))return reply({error:'Invalid cursor'},400);
  const result=await db.prepare("SELECT r.record_id AS id,r.data_json,r.revision FROM "+table+" r WHERE r.owner_id=? AND r.collection=? AND r.record_id>? AND "+visibility.sql+" AND "+guard.sql+" ORDER BY r.record_id LIMIT 101").bind(owner,collection,after,...visibility.args,...guard.args).all();
  return reply({ok:true,records:result.results.slice(0,100),next_cursor:result.results.length>100?result.results[99].id:null});
 }
 if(request.method!=='POST'||request.headers.get('Origin')!==url.origin)return reply({error:'Unauthorized'},403);
 const raw=await request.text();if(encoder.encode(raw).length>65536)return reply({error:'Record too large'},413);
 let input;try{input=JSON.parse(raw)}catch{return reply({error:'Invalid JSON'},400);}
 const record=input?.record,revision=input?.revision;
 const safe=(v,d=0)=>d<=20&&(!v||typeof v!=='object'||Object.keys(v).every(k=>!['__proto__','constructor','prototype'].includes(k)&&safe(v[k],d+1)));
 if(!record||Array.isArray(record)||!valid(record.id)||!safe(record)||!Number.isSafeInteger(revision)||revision<0||revision>=Number.MAX_SAFE_INTEGER)return reply({error:'Invalid record'},400);
 const existing=await db.prepare("SELECT r.data_json,r.revision FROM "+table+" r WHERE r.owner_id=? AND r.collection=? AND r.record_id=? AND "+visibility.sql+" AND "+guard.sql).bind(owner,collection,record.id,...visibility.args,...guard.args).first();
 if(revision>0&&(!existing||existing.revision!==revision))return reply({error:'Record changed or access denied'},409);
 if(revision===0&&existing)return reply({error:'Record already exists'},409);
 const before=existing&&JSON.parse(existing.data_json);
 const denied=()=>reply({error:'Unauthorized: record is outside your permitted team or role'},403);
 const member=id=>scope.ids.has(id)&&nxTeamActive(scope.all.get(id));
 const find=async(col,id)=>{
  if(!valid(id))return null;
  const v=nxTeamVisibility(col,scope);
  const r=await db.prepare("SELECT r.data_json FROM nx_account_records r WHERE r.owner_id=? AND r.collection=? AND r.record_id=? AND "+v.sql+" AND "+guard.sql).bind(owner,col,id,...v.args,...guard.args).first();
  const data=r&&JSON.parse(r.data_json);return data&&!data.deletedAt?data:null;
 };
 // Never allow access to another account by attaching its identifiers or
 // changing the existing record's staff, area, policy or book ownership.
 if(collection==='customFieldDefs'){
  const error=await nxValidateCustomDef(db,owner,record,before,scope);if(error)return error;
 }else if(collection==='staff'){
  if(scope.rank<1||record.id===scope.root.id)return denied();
  const rank=nxTeamRanks.indexOf(record.designation),parent=scope.all.get(record.manager);
  if(rank<0||rank>=scope.rank||!member(record.manager)||nxTeamRanks.indexOf(parent?.designation)<=rank)return denied();
  if(before&&(!scope.ids.has(before.id)||nxTeamRanks.indexOf(before.designation)>=scope.rank))return denied();
 }else if(collection==='criteria'){
  if(scope.rank!==3||!scope.areaId||before&&before.areaId!==scope.areaId)return denied();
  if(record.staff&&!member(record.staff))return denied();
  record.areaId=scope.areaId;
 }else if(collection==='targets'){
  if(!member(record.staff)||before&&before.staff!==record.staff)return denied();
  if(before&&!(before.targetOwner?scope.ids.has(before.targetOwner):scope.rank===3&&before.areaId===scope.areaId))return denied();
  record.targetOwner=before?before.targetOwner||scope.root.id:scope.root.id;
  record.areaId=scope.areaId;record.designation=scope.all.get(record.staff).designation;
 }else if(collection==='performanceEntries'){
  if(scope.rank<1||!member(record.staff)||record.staff===scope.root.id&&scope.rank!==3||before&&before.staff!==record.staff)return denied();
  record.performanceChannel=nxTeamChannel(scope,record.staff).slice(0,1);
 }else if(collection==='customers'){
  if(!member(record.staff)||before&&before.staff!==record.staff)return denied();
  if(Array.isArray(record.pinnedStaffIds)&&record.pinnedStaffIds.some(id=>!member(id)))return denied();
  const error=nxClientRemovalError(record,before);if(error)return error;
 }else if(collection==='policies'){
  const customer=await find('customers',record.customer);
  if(!customer||!member(record.staff)||customer.staff!==record.staff||scope.all.get(record.staff)?.designation!=='Sales Representative'||before&&(before.staff!==record.staff||before.customer!==record.customer))return denied();
  record.channel=before?.channel||nxTeamChannel(scope,record.staff);
  record.hierarchySnapshot=before?.hierarchySnapshot||record.channel.map(s=>s.name+' ('+s.code+')').join(' / ');
 }else if(collection==='events'||collection==='renewals'){
  const policy=await find('policies',record.policy);
  if(!policy||before&&before.policy!==record.policy||!member(policy.staff)||!Number.isFinite(Number(record.amount))||Number(record.amount)<0)return denied();
  record.staff=policy.staff;record.channel=policy.channel||nxTeamChannel(scope,policy.staff);
 }else if(collection==='taskOccurrences'){
  if(!valid(record.taskId)||!/^\d{4}-\d{2}-\d{2}$/.test(record.due||'')||before&&before.taskId!==record.taskId)return denied();
  const task=await db.prepare("SELECT 1 AS visible FROM tasks WHERE owner_id=? AND id=? AND json_extract(task_data,'$.staff') IN (SELECT value FROM json_each(?)) AND "+guard.sql).bind(owner,record.taskId,JSON.stringify([...scope.ids]),...guard.args).first();
  if(!task)return denied();
 }else if(collection==='cashbooks'){
  if(record.staffId&&!member(record.staffId)||before?.staffId&&before.staffId!==record.staffId||!record.staffId&&before?.nxScopeStaff&&!member(before.nxScopeStaff))return denied();
  if(record.staffId){const person=scope.all.get(record.staffId);record.name=person.name+' ('+person.code+')';delete record.nxScopeStaff;}
  else record.nxScopeStaff=before?.nxScopeStaff||scope.root.id;
 }else if(collection==='transactions'){
  const book=await find('cashbooks',record.book);
  if(!book||record.officeSettlement||!['Credit','Debit'].includes(record.type)||!Number.isFinite(Number(record.amount))||Number(record.amount)<=0||before&&before.book!==record.book)return denied();
  if(record.personType==='Staff'&&!member(record.personId)||record.personType==='Customer'&&!await find('customers',record.personId)||!['Staff','Customer','Other',undefined].includes(record.personType))return denied();
  if(book.staffId&&(record.personType!=='Staff'||record.personId!==book.staffId))return denied();
 }else if(['files','customLists','dispatches'].includes(collection)){
  if(record.staff&&!member(record.staff)||before?.staff&&before.staff!==record.staff||record.customer&&!await find('customers',record.customer)||record.policy&&!await find('policies',record.policy))return denied();
  if(record.customer){const customer=await find('customers',record.customer);if(record.staff&&record.staff!==customer.staff)return denied();record.staff=customer.staff;}
  if(record.policy){const policy=await find('policies',record.policy);if(record.staff&&record.staff!==policy.staff)return denied();record.staff=policy.staff;}
  if(!record.staff)record.nxScopeStaff=before?.nxScopeStaff||scope.root.id;
  if(collection==='files'){
   if(before?.number){record.number=before.number;if(before.previousNumber)record.previousNumber=before.previousNumber;}
   else{record.number='';delete record.numberPending;delete record.previousNumber;}
  }
 }else if(collection==='movements'){
  if(!await find('files',record.file)||record.staff&&!member(record.staff)||before&&before.file!==record.file)return denied();
 }else if(collection==='customRows'){
  if(!await find('customLists',record.listId)||before&&before.listId!==record.listId)return denied();
 }else return denied();
 if(collection!=='customFieldDefs'){const error=await nxValidateCustomValues(db,owner,scope,collection,record,before);if(error)return error;}
 // Only the scoped file endpoint may bind or replace an attachment.
 if((record.attachmentId||'')!==(before?.attachmentId||''))return denied();
 if(before?.deletedAt&&!record.deletedAt)return reply({error:'Record was deleted'},409);
 if(collection==='files'&&!record.deletedAt&&!record.number){
  const numbered=`json_set(?, '$.number', CAST((SELECT COALESCE(MAX(CAST(json_extract(data_json,'$.number') AS INTEGER)),0)+1 FROM nx_account_records WHERE owner_id=? AND collection='files' AND CAST(json_extract(data_json,'$.number') AS TEXT) GLOB '[0-9]*' AND CAST(json_extract(data_json,'$.number') AS TEXT) NOT GLOB '*[^0-9]*') AS TEXT))`;
  const row=revision===0?await db.prepare("INSERT INTO nx_account_records(owner_id,collection,record_id,data_json,revision) SELECT ?,'files',?,"+numbered+",1 WHERE "+guard.sql+" ON CONFLICT DO NOTHING RETURNING data_json").bind(owner,record.id,JSON.stringify(record),owner,...guard.args).first():await db.prepare("UPDATE nx_account_records AS r SET data_json="+numbered+",revision=revision+1 WHERE r.owner_id=? AND r.collection='files' AND r.record_id=? AND r.revision=? AND "+visibility.sql+" AND "+guard.sql+" RETURNING data_json").bind(JSON.stringify(record),owner,owner,record.id,revision,...visibility.args,...guard.args).first();
  if(!row)return reply({error:'File changed or access denied'},409);
  const assigned=JSON.parse(row.data_json);return reply({ok:true,id:record.id,revision:revision+1,record:assigned,number:assigned.number,previousNumber:assigned.previousNumber});
 }
 const data=JSON.stringify(record);
 const duplicateField={staff:'nationalId',customers:'nationalId',policies:'number',cashbooks:'staffId'}[collection];
 const duplicateValue=duplicateField&&!record.deletedAt?String(record[duplicateField]??'').trim().toLowerCase().replace(/[ -]/g,''):'';
 const duplicate=duplicateValue?" AND NOT EXISTS(SELECT 1 FROM nx_account_records d WHERE d.owner_id=? AND d.collection=? AND d.record_id<>? AND json_extract(d.data_json,'$.deletedAt') IS NULL AND lower(replace(replace(trim(CAST(json_extract(d.data_json,'$."+duplicateField+"') AS TEXT)),'-',''),' ',''))=?)":"";
 const duplicateArgs=duplicate?[owner,collection,record.id,duplicateValue]:[];
 const clientGuard=nxClientWriteGuard(collection,record,owner,revision);
 let result;
 if(revision===0)result=await db.prepare("INSERT INTO "+table+"(owner_id,collection,record_id,data_json,revision) SELECT ?,?,?,?,1 WHERE "+guard.sql+duplicate+clientGuard.sql+" ON CONFLICT DO NOTHING").bind(owner,collection,record.id,data,...guard.args,...duplicateArgs,...clientGuard.args).run();
 else result=await db.prepare("UPDATE "+table+" AS r SET data_json=?,revision=revision+1 WHERE r.owner_id=? AND r.collection=? AND r.record_id=? AND r.revision=? AND "+visibility.sql+" AND "+guard.sql+duplicate+clientGuard.sql).bind(data,owner,collection,record.id,revision,...visibility.args,...guard.args,...duplicateArgs,...clientGuard.args).run();
 if(result.meta?.changes!==1)return reply({error:'Record changed, duplicate identifier, or access changed'},409);
 return reply({ok:true,id:record.id,revision:revision+1,record});
}

/* Account-scoped record synchronization. Existing workspace tables remain untouched. */
async function nxRecordCloud(request,env,url){
 const session=await readSession(request,env.SESSION_SECRET,env.DB);
 if(!session?.id||!session?.sub)return reply({error:"Unauthorized"},401);
 const user=await env.DB.prepare("SELECT id,role,status FROM users WHERE id=? AND google_sub=?").bind(session.id,session.sub).first();
 if(!user||user.status!=="active"||!["super_admin","admin","manager","staff"].includes(user.role))return reply({error:"Access denied"},403);
 if(request.headers.get("X-Nexura-User")!==String(user.id))return reply({error:"Account mismatch"},403);
 const collection=url.searchParams.get("collection");
 const allowed=["staff","customers","policies","criteria","targets","cashbooks","transactions","files","movements","renewals","events","attachments","performanceEntries","dispatches","customLists","customRows","taskOccurrences","workflowLinks","customFieldDefs"];
 const valid=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(v)&&!["constructor","prototype","__proto__"].includes(v);
 if(!allowed.includes(collection))return reply({error:"Invalid collection"},400);
 const scope=await nxTeamContext(env.DB,user);
 if(scope?.denied)return reply({error:"Staff access not authorized; contact Super Admin"},403);
 if(scope&&collection!=='workflowLinks')return nxTeamRecordAPI(request,env,url,scope,collection);
 if(!scope&&user.role!=='super_admin')return reply({error:"Staff identification must be linked by Super Admin"},403);
 const table=collection==="customFieldDefs"?"nx_custom_field_defs":["taskOccurrences","workflowLinks"].includes(collection)?"nx_workflow_records":"nx_account_records";
 if(request.method==="GET"){
  const after=url.searchParams.get("after")||"";
  if(after&&!valid(after))return reply({error:"Invalid cursor"},400);
  const result=await env.DB.prepare(`SELECT record_id AS id,data_json,revision FROM ${table} WHERE owner_id=? AND collection=? AND record_id>? ORDER BY record_id LIMIT 101`).bind(user.id,collection,after).all();
  const rows=result.results.slice(0,100);
  return reply({ok:true,records:rows,next_cursor:result.results.length>100?rows[99].id:null});
 }
 if(request.method==="POST"&&user.role==="staff"&&["staff","targets"].includes(collection))return reply({error:"Team changes require an admin"},403);
 if(request.method!=="POST")return reply({error:"Method not allowed"},405);
 if(user.role==="viewer"||request.headers.get("Origin")!==url.origin)return reply({error:"Access denied"},403);
 if(Number(request.headers.get("Content-Length")||0)>65536)return reply({error:"Record too large"},413);
 const raw=await request.text();if(encoder.encode(raw).length>65536)return reply({error:"Record too large"},413);
 let input;try{input=JSON.parse(raw);}catch{return reply({error:"Invalid JSON"},400);}
 const {record,revision}=input||{};
 const safe=(v,d=0)=>d<=20&&(!v||typeof v!=="object"||Object.keys(v).every(k=>!["__proto__","constructor","prototype"].includes(k)&&safe(v[k],d+1)));
 if(!record||Array.isArray(record)||!valid(record.id)||!safe(record)||!Number.isSafeInteger(revision)||revision<0||revision>=Number.MAX_SAFE_INTEGER)return reply({error:"Invalid record"},400);
 if(collection==='customers'){
  const prior=revision>0?await env.DB.prepare("SELECT data_json FROM nx_account_records WHERE owner_id=? AND collection='customers' AND record_id=?").bind(user.id,record.id).first():null;
  const error=nxClientRemovalError(record,prior&&JSON.parse(prior.data_json));if(error)return error;
 }
 if(collection==='customFieldDefs'){
  const prior=await env.DB.prepare("SELECT data_json FROM nx_custom_field_defs WHERE owner_id=? AND record_id=?").bind(user.id,record.id).first();
  const error=await nxValidateCustomDef(env.DB,user.id,record,prior&&JSON.parse(prior.data_json),null);if(error)return error;
 }else if(record.nxCustomValues!==undefined||nxCustomKinds.includes(collection)&&revision>0||collection==='customers'&&['proposals','payments'].some(k=>Array.isArray(record[k])&&record[k].some(v=>v?.nxCustomValues!==undefined))){
  const prior=revision>0?await env.DB.prepare("SELECT data_json FROM "+table+" WHERE owner_id=? AND collection=? AND record_id=?").bind(user.id,collection,record.id).first():null;
  const error=await nxValidateCustomValues(env.DB,user.id,null,collection,record,prior&&JSON.parse(prior.data_json));if(error)return error;
 }
 if(collection==='transactions'&&record.officeSettlement)return reply({error:'Use the approved settlement workflow'},403);
 let issueNumber=false;
 if(collection==='files'&&!record.deletedAt){
  const existing=await env.DB.prepare("SELECT data_json FROM nx_account_records WHERE owner_id=? AND collection=? AND record_id=?").bind(user.id,collection,record.id).first();
  const original=existing&&JSON.parse(existing.data_json);
  if(original?.deletedAt)return reply({error:'File was deleted'},409);
  const legacyKey='F-'+record.id;
  if(original?.previousNumber)record.previousNumber=original.previousNumber;
  else delete record.previousNumber;
  if(original?.number)record.number=original.number;
  if(record.number===legacyKey)record.previousNumber=legacyKey;
  issueNumber=record.number===legacyKey||!record.number;
  delete record.numberPending;
  if(!issueNumber&&String(record.number).startsWith('F-')&&!original?.number)
   return reply({error:'Invalid issued file number'},400);
 }
 if(issueNumber){
  // D1 runs each write atomically. Compute the number within the write so
  // concurrent devices cannot reserve the same value.
  const numbered=`json_set(?, '$.number', CAST((
   SELECT COALESCE(MAX(CAST(json_extract(data_json,'$.number') AS INTEGER)),0)+1
   FROM nx_account_records WHERE owner_id=? AND collection='files'
    AND CAST(json_extract(data_json,'$.number') AS TEXT) GLOB '[0-9]*'
    AND CAST(json_extract(data_json,'$.number') AS TEXT) NOT GLOB '*[^0-9]*'
  ) AS TEXT))`;
  const generation=nxGenerationHeader(request);
  const result=revision===0?
   await env.DB.prepare(`INSERT INTO nx_account_records(owner_id,collection,record_id,data_json,revision)
    SELECT ?,'files',?,${numbered},1 WHERE COALESCE((SELECT generation FROM nx_business_reset WHERE owner_id=?),0)=?
    ON CONFLICT DO NOTHING RETURNING data_json`).bind(user.id,record.id,JSON.stringify(record),user.id,user.id,generation).first():
   await env.DB.prepare(`UPDATE nx_account_records SET data_json=${numbered},revision=revision+1
    WHERE owner_id=? AND collection='files' AND record_id=? AND revision=?
    AND COALESCE((SELECT generation FROM nx_business_reset WHERE owner_id=?),0)=?
    AND json_extract(data_json,'$.deletedAt') IS NULL RETURNING data_json`).bind(JSON.stringify(record),user.id,user.id,record.id,revision,user.id,generation).first();
  if(!result)return reply({error:"Record conflict"},409);
  const assigned=JSON.parse(result.data_json);
  return reply({ok:true,id:record.id,revision:revision+1,number:assigned.number,previousNumber:assigned.previousNumber});
 }
 if(collection==='dispatches'&&record.deletedAt&&!record.archivedAt)return reply({error:'Archive the dispatch before deleting it'},400);
 const data=JSON.stringify(record);
 if(['customLists','customRows'].includes(collection)&&!record.deletedAt){const existing=await env.DB.prepare("SELECT data_json FROM nx_account_records WHERE owner_id=? AND collection=? AND record_id=?").bind(user.id,collection,record.id).first();if(existing&&JSON.parse(existing.data_json).deletedAt)return reply({error:'File was deleted'},409);}
 const identifier=({staff:'nationalId',customers:'nationalId',policies:'number',files:'number',cashbooks:'staffId'})[collection];
 const normalize=value=>String(value??'').trim().toLowerCase().replace(/[ -]/g,'');
 const normalized=record.deletedAt||!identifier?'':normalize(record[identifier]);
 const identifierExpr=identifier?"lower(replace(replace(trim(CAST(json_extract(data_json,'$."+identifier+"') AS TEXT)),'-',''),' ',''))":'';
 const duplicate=normalized?` AND NOT EXISTS (SELECT 1 FROM nx_account_records AS other
  WHERE other.owner_id=? AND other.collection=? AND other.record_id<>?
   AND json_extract(other.data_json,'$.deletedAt') IS NULL AND ${identifierExpr}=?)`:'';
 const duplicateArgs=duplicate?[user.id,collection,record.id,normalized]:[];
 const clientGuard=nxClientWriteGuard(collection,record,user.id,revision);
 const result=revision===0?
  await env.DB.prepare(`INSERT INTO ${table}(owner_id,collection,record_id,data_json,revision)
   SELECT ?,?,?,?,1 WHERE COALESCE((SELECT generation FROM nx_business_reset WHERE owner_id=?),0)=?${duplicate}${clientGuard.sql}
   ON CONFLICT DO NOTHING`).bind(user.id,collection,record.id,data,user.id,nxGenerationHeader(request),...duplicateArgs,...clientGuard.args).run():
  await env.DB.prepare(`UPDATE ${table} SET data_json=?,revision=revision+1
   WHERE owner_id=? AND collection=? AND record_id=? AND revision=?
   AND COALESCE((SELECT generation FROM nx_business_reset WHERE owner_id=?),0)=?
   AND (collection<>'transactions' OR json_extract(data_json,'$.officeSettlement') IS NULL)
   AND (collection NOT IN ('files','customLists','customRows','dispatches') OR json_extract(data_json,'$.deletedAt') IS NULL OR json_extract(?,'$.deletedAt') IS NOT NULL)
   ${duplicate?`AND (${identifierExpr}=? OR (1=1${duplicate}))`:''}${clientGuard.sql}`)
    .bind(data,user.id,collection,record.id,revision,user.id,nxGenerationHeader(request),data,...(duplicate?[normalized,...duplicateArgs]:[]),...clientGuard.args).run();
 if(!result.meta?.changes){
  if(duplicate){
   const match=await env.DB.prepare(`SELECT 1 AS found FROM nx_account_records
    WHERE owner_id=? AND collection=? AND record_id<>? AND json_extract(data_json,'$.deletedAt') IS NULL AND ${identifierExpr}=? LIMIT 1`).bind(...duplicateArgs).first();
   if(match)return reply({error:collection==='staff'?'Staff registration number already in use':'Record identifier already in use'},409);
  }
  return reply({error:"Record conflict"},409);
 }
 return reply({ok:true,id:record.id,revision:revision+1,...(collection==='files'?{number:record.number,previousNumber:record.previousNumber}:{})});
}


// A scoped attachment is reserved for an existing, visible record. Only this
// endpoint can bind a new file ID; all parts are private to the workspace.
const nxAttachmentCollections=['staff','customers','policies','transactions','files','tasks'];
function nxAttachmentRecord(collection,scope){
 if(collection==='tasks')return {table:'tasks',key:'id',data:'task_data',prefix:'',args:[],visibility:{sql:"json_extract(r.task_data,'$.staff') IN (SELECT value FROM json_each(?))",args:[JSON.stringify([...scope.ids])]}};
 return {table:'nx_account_records',key:'record_id',data:'data_json',prefix:'r.collection=? AND ',args:[collection],visibility:nxTeamVisibility(collection,scope)};
}
async function nxTeamCloudFile(request,env,url,scope,id,max,chunkSize){
 const db=env.DB,owner=scope.link.owner_id,guard=nxTeamScopeGuard(scope),denied=()=>reply({error:'Attachment unavailable or access changed'},404);
 await nxPrepareTeam(db);
 const recordWhere=(collection,recordId,revision,includeGuard=true)=>{
  const x=nxAttachmentRecord(collection,scope);
  return {...x,sql:"r.owner_id=? AND "+x.prefix+(recordId===null?"json_extract(r."+x.data+",'$.attachmentId')=?":"r."+x.key+"=?")+
   " AND json_extract(r."+x.data+",'$.deletedAt') IS NULL AND "+x.visibility.sql+(includeGuard?" AND "+guard.sql:"")+(revision===undefined?'':' AND r.revision=?'),
   binds:[owner,...x.args,recordId===null?id:recordId,...x.visibility.args,...(includeGuard?guard.args:[]),...(revision===undefined?[]:[revision])]};
 };
 const readChecks=nxAttachmentCollections.map(c=>recordWhere(c,null,undefined,false));
 const readWhere=guard.sql+" AND ("+readChecks.map(x=>"EXISTS (SELECT 1 FROM "+x.table+" r WHERE "+x.sql+")").join(' OR ')+")";
 const readArgs=[...guard.args,...readChecks.flatMap(x=>x.binds)];
 if(request.method==='GET'){
  const meta=await db.prepare("SELECT name,mime,size,digest FROM nx_cloud_files WHERE owner_id=? AND file_id=? AND complete=1 AND ("+readWhere+")").bind(owner,id,...readArgs).first();
  if(!meta)return denied();
  const part=url.searchParams.get('part');
  if(part===null)return reply({ok:true,...meta});
  if(!/^\d{1,3}$/.test(part)||Number(part)>=Math.ceil(meta.size/chunkSize))return reply({error:'Invalid part'},400);
  const row=await db.prepare("SELECT bytes FROM nx_cloud_file_parts WHERE owner_id=? AND file_id=? AND part=? AND ("+readWhere+")").bind(owner,id,Number(part),...readArgs).first();
  return row?new Response(new Uint8Array(row.bytes),{headers:{'Content-Type':'application/octet-stream','Cache-Control':'no-store','Content-Disposition':'attachment'}}):denied();
 }
 if(request.headers.get('Origin')!==url.origin)return reply({error:'Access denied'},403);
 const receipt=await db.prepare("SELECT * FROM nx_team_file_uploads WHERE owner_id=? AND file_id=? AND actor_id=? AND link_version=?").bind(owner,id,scope.user.id,scope.link.version).first();
 let data;
 if(request.method==='POST'){
  if(Number(request.headers.get('Content-Length')||0)>4096)return reply({error:'Too large'},413);
  const raw=await request.text();if(encoder.encode(raw).length>4096)return reply({error:'Too large'},413);
  try{data=JSON.parse(raw)}catch{return reply({error:'Invalid JSON'},400);}
  if(!data||typeof data!=='object')return reply({error:'Invalid JSON'},400);
  if(data.finish!==true){
   const {name,mime,size,digest,collection,recordId}=data;
   if(!nxAttachmentCollections.includes(collection)||typeof recordId!=='string'||!/^[A-Za-z0-9_-]{1,100}$/.test(recordId)||typeof name!=='string'||!name||name.length>255||/[\x00-\x1f]/.test(name)||!['application/pdf','image/jpeg','image/png','image/gif','image/webp'].includes(mime)||collection==='staff'&&mime!=='application/pdf'||!Number.isSafeInteger(size)||size<1||size>max||typeof digest!=='string'||!/^[a-f0-9]{64}$/.test(digest))return reply({error:'Invalid file metadata'},400);
   const x=recordWhere(collection,recordId),record=await db.prepare("SELECT r.revision FROM "+x.table+" r WHERE "+x.sql).bind(...x.binds).first();
   if(!record)return denied();
   if(receipt){
    const meta=await db.prepare("SELECT * FROM nx_cloud_files WHERE owner_id=? AND file_id=?").bind(owner,id).first();
    if(receipt.collection!==collection||receipt.record_id!==recordId||!meta||meta.digest!==digest||meta.name!==name||meta.mime!==mime||meta.size!==size)return reply({error:'File ID conflict'},409);
    return reply({ok:true,complete:!!meta.complete});
   }
   // Expire abandoned reservations. Completed files are never removed here.
   const stale="SELECT u.file_id FROM nx_team_file_uploads u JOIN nx_cloud_files f ON f.owner_id=u.owner_id AND f.file_id=u.file_id WHERE u.owner_id=? AND u.actor_id=? AND u.created_at<unixepoch()-86400 AND f.complete=0";
   await db.batch([
    db.prepare("DELETE FROM nx_cloud_file_parts WHERE owner_id=? AND file_id IN ("+stale+") AND "+guard.sql).bind(owner,owner,scope.user.id,...guard.args),
    db.prepare("DELETE FROM nx_cloud_files WHERE owner_id=? AND file_id IN ("+stale+") AND "+guard.sql).bind(owner,owner,scope.user.id,...guard.args),
    db.prepare("DELETE FROM nx_team_file_uploads WHERE owner_id=? AND actor_id=? AND created_at<unixepoch()-86400 AND NOT EXISTS(SELECT 1 FROM nx_cloud_files f WHERE f.owner_id=nx_team_file_uploads.owner_id AND f.file_id=nx_team_file_uploads.file_id) AND "+guard.sql).bind(owner,scope.user.id,...guard.args)
   ]);
   // A reservation may not collide with another person's existing file.
   const insert=await db.batch([
    db.prepare("INSERT INTO nx_team_file_uploads(owner_id,file_id,actor_id,link_version,collection,record_id,revision) SELECT ?,?,?,?,?,?,? WHERE NOT EXISTS(SELECT 1 FROM nx_cloud_files WHERE owner_id=? AND file_id=?) AND EXISTS(SELECT 1 FROM "+x.table+" r WHERE "+x.sql+" AND r.revision=?) AND (SELECT COUNT(*) FROM nx_team_file_uploads u JOIN nx_cloud_files f ON f.owner_id=u.owner_id AND f.file_id=u.file_id WHERE u.owner_id=? AND u.actor_id=? AND f.complete=0 AND u.created_at>=unixepoch()-86400)<8 ON CONFLICT DO NOTHING").bind(owner,id,scope.user.id,scope.link.version,collection,recordId,record.revision,owner,id,...x.binds,record.revision,owner,scope.user.id),
    db.prepare("INSERT INTO nx_cloud_files(owner_id,file_id,name,mime,size,digest) SELECT ?,?,?,?,?,? WHERE EXISTS(SELECT 1 FROM nx_team_file_uploads WHERE owner_id=? AND file_id=? AND actor_id=? AND link_version=? AND collection=? AND record_id=? AND revision=?) AND "+guard.sql+" ON CONFLICT DO NOTHING").bind(owner,id,name,mime,size,digest,owner,id,scope.user.id,scope.link.version,collection,recordId,record.revision,...guard.args)
   ]);
   if(insert[0].meta?.changes!==1||insert[1].meta?.changes!==1)return reply({error:'Upload unavailable; retry with a new file or wait for pending uploads to expire'},409);
   return reply({ok:true,complete:false});
  }
 }
 if(!receipt)return denied();
 const x=recordWhere(receipt.collection,receipt.record_id,receipt.revision);
 const meta=await db.prepare("SELECT * FROM nx_cloud_files WHERE owner_id=? AND file_id=?").bind(owner,id).first();
 if(!meta)return denied();
 if(meta.complete){
  const check=recordWhere(receipt.collection,receipt.record_id);
  const attached=await db.prepare("SELECT 1 AS ok FROM "+check.table+" r WHERE "+check.sql+" AND json_extract(r."+check.data+",'$.attachmentId')=?").bind(...check.binds,id).first();
  return attached&&data?.finish===true?reply({ok:true}):reply({error:'File immutable'},409);
 }
 const check=await db.prepare("SELECT 1 AS ok FROM "+x.table+" r WHERE "+x.sql).bind(...x.binds).first();
 if(!check)return reply({error:'Record changed or access denied; reopen record and retry'},409);
 const condition="EXISTS (SELECT 1 FROM "+x.table+" r WHERE "+x.sql+") AND EXISTS(SELECT 1 FROM nx_team_file_uploads WHERE owner_id=? AND file_id=? AND actor_id=? AND link_version=?)";
 const bindings=[...x.binds,owner,id,scope.user.id,scope.link.version];
 if(request.method==='PUT'){
  const part=url.searchParams.get('part')||'';
  if(!/^\d{1,3}$/.test(part)||Number(part)>=Math.ceil(meta.size/chunkSize))return reply({error:'Invalid part'},400);
  const expected=Math.min(chunkSize,meta.size-Number(part)*chunkSize);
  if(Number(request.headers.get('Content-Length')||0)>expected)return reply({error:'Too large'},413);
  const bytes=await request.arrayBuffer();if(bytes.byteLength!==expected)return reply({error:'Invalid part size'},400);
  const old=await db.prepare("SELECT bytes FROM nx_cloud_file_parts WHERE owner_id=? AND file_id=? AND part=? AND "+condition).bind(owner,id,Number(part),...bindings).first();
  if(old){const a=new Uint8Array(old.bytes),b=new Uint8Array(bytes);return a.length===b.length&&!a.some((v,i)=>v!==b[i])?reply({ok:true}):reply({error:'Part conflict'},409);}
  const saved=await db.prepare("INSERT INTO nx_cloud_file_parts(owner_id,file_id,part,bytes) SELECT ?,?,?,? WHERE "+condition+" AND EXISTS(SELECT 1 FROM nx_cloud_files WHERE owner_id=? AND file_id=? AND complete=0) ON CONFLICT DO NOTHING").bind(owner,id,Number(part),bytes,...bindings,owner,id).run();
  return saved.meta?.changes===1?reply({ok:true}):reply({error:'Upload changed'},409);
 }
 if(request.method==='POST'&&data.finish===true){
  const counts=await db.prepare("SELECT COUNT(*) AS n,COALESCE(SUM(length(bytes)),0) AS size FROM nx_cloud_file_parts WHERE owner_id=? AND file_id=?").bind(owner,id).first();
  if(counts.n!==Math.ceil(meta.size/chunkSize)||counts.size!==meta.size)return reply({error:'Incomplete file'},409);
  // Complete and attach in a single D1 batch. The two statements use the
  // same record revision and permission predicate; staff epoch changes only
  // after the last statement, preventing stale-hierarchy writes.
  const results=await db.batch([
   db.prepare("UPDATE nx_cloud_files SET complete=1 WHERE owner_id=? AND file_id=? AND complete=0 AND "+condition).bind(owner,id,...bindings),
   db.prepare("UPDATE "+x.table+" AS r SET "+x.data+"=json_set("+x.data+",'$.attachmentId',?,'$.attachmentName',?,'$.attachment',?)"+(receipt.collection==='tasks'?'':',revision=revision+1')+" WHERE "+x.sql+" AND EXISTS(SELECT 1 FROM nx_cloud_files WHERE owner_id=? AND file_id=? AND complete=1) AND EXISTS(SELECT 1 FROM nx_team_file_uploads WHERE owner_id=? AND file_id=? AND actor_id=? AND link_version=?)").bind(id,meta.name,meta.name,...x.binds,owner,id,owner,id,scope.user.id,scope.link.version)
  ]);
  return results.every(r=>r.meta?.changes===1)?reply({ok:true}):reply({error:'Record changed or access denied'},409);
 }
 return reply({error:'Method not allowed'},405);
}

/* Immutable private attachment chunks in D1; no public bucket or new binding needed. */
async function nxCloudFile(request,env,url){
 const session=await readSession(request,env.SESSION_SECRET,env.DB);
 if(!session?.id||!session?.sub)return reply({error:"Unauthorized"},401);
 const user=await env.DB.prepare("SELECT id,role,status FROM users WHERE id=? AND google_sub=?").bind(session.id,session.sub).first();
 if(!user||user.status!=="active"||!["super_admin","admin","manager","staff"].includes(user.role)||request.headers.get("X-Nexura-User")!==String(user.id))return reply({error:"Access denied"},403);
 const scope=await nxTeamContext(env.DB,user);
 if(scope?.denied)return reply({error:"Unauthorized"},403);
 if(!scope&&user.role!=="super_admin")return reply({error:"Access denied"},403);
 if(request.method!=="GET"&&nxGenerationHeader(request)!==await nxGeneration(env.DB,user.id))return reply({error:"Workspace changed; reload"},409);
 const id=url.searchParams.get("id")||"";
 if(!/^[A-Za-z0-9_-]{8,100}$/.test(id))return reply({error:"Invalid ID"},400);
 const max=50*1024*1024, chunkSize=256*1024;
 if(scope)return nxTeamCloudFile(request,env,url,scope,id,20*1024*1024,chunkSize);
 let fileOwner=user.id;
 const meta=await env.DB.prepare("SELECT name,mime,size,digest,complete FROM nx_cloud_files WHERE owner_id=? AND file_id=?").bind(fileOwner,id).first();
 if(request.method==="GET"){
  if(!meta?.complete)return reply({error:"File unavailable"},404);
  const part=url.searchParams.get("part");
  if(part===null)return reply({ok:true,name:meta.name,mime:meta.mime,size:meta.size,digest:meta.digest});
  if(!/^\d{1,3}$/.test(part)||Number(part)>=Math.ceil(meta.size/chunkSize))return reply({error:"Invalid part"},400);
  const row=await env.DB.prepare("SELECT bytes FROM nx_cloud_file_parts WHERE owner_id=? AND file_id=? AND part=?").bind(fileOwner,id,Number(part)).first();
  if(!row)return reply({error:"Missing part"},503);
  return new Response(new Uint8Array(row.bytes),{headers:{"Content-Type":"application/octet-stream","Cache-Control":"no-store","Content-Disposition":"attachment"}});
 }
 if(user.role==="viewer"||request.headers.get("Origin")!==url.origin)return reply({error:"Access denied"},403);
 if(request.method==="POST"){
  if(Number(request.headers.get("Content-Length")||0)>4096)return reply({error:"Too large"},413);
  const raw=await request.text();if(encoder.encode(raw).length>4096)return reply({error:"Too large"},413);
  const data=JSON.parse(raw);
  if(data.finish===true){
   if(!meta)return reply({error:"Missing metadata"},409);
   const counts=await env.DB.prepare("SELECT COUNT(*) AS n,COALESCE(SUM(length(bytes)),0) AS size FROM nx_cloud_file_parts WHERE owner_id=? AND file_id=?").bind(user.id,id).first();
   if(counts.n!==Math.ceil(meta.size/chunkSize)||counts.size!==meta.size)return reply({error:"Incomplete file"},409);
   const done=await env.DB.prepare("UPDATE nx_cloud_files SET complete=1 WHERE owner_id=? AND file_id=? AND COALESCE((SELECT generation FROM nx_business_reset WHERE owner_id=?),0)=?").bind(user.id,id,user.id,nxGenerationHeader(request)).run();
   if(done.meta?.changes!==1)return reply({error:"Workspace changed"},409);
   return reply({ok:true});
  }
  const {name,mime,size,digest}=data;
  if(typeof name!=="string"||!name||name.length>255||/[\x00-\x1f]/.test(name)||!["application/pdf","image/jpeg","image/png","image/gif","image/webp"].includes(mime)||!Number.isSafeInteger(size)||size<1||size>max||typeof digest!=="string"||! /^[a-f0-9]{64}$/.test(digest))return reply({error:"Invalid metadata"},400);
  if(meta&&(meta.digest!==digest||meta.size!==size||meta.mime!==mime))return reply({error:"File ID conflict"},409);
  const created=await env.DB.prepare("INSERT INTO nx_cloud_files(owner_id,file_id,name,mime,size,digest) SELECT ?,?,?,?,?,? WHERE COALESCE((SELECT generation FROM nx_business_reset WHERE owner_id=?),0)=? ON CONFLICT DO NOTHING").bind(user.id,id,name,mime,size,digest,user.id,nxGenerationHeader(request)).run();
  if(!meta&&created.meta?.changes!==1)return reply({error:"Workspace or attachment changed"},409);
  return reply({ok:true,complete:!!meta?.complete});
 }
 if(request.method==="PUT"){
  if(!meta)return reply({error:"Missing metadata"},409);
  const part=url.searchParams.get("part")||"";
  if(!/^\d{1,3}$/.test(part)||Number(part)>=Math.ceil(meta.size/chunkSize))return reply({error:"Invalid part"},400);
  const expected=Math.min(chunkSize,meta.size-Number(part)*chunkSize);
  if(Number(request.headers.get("Content-Length")||0)>expected)return reply({error:"Too large"},413);
  const bytes=await request.arrayBuffer();if(bytes.byteLength!==expected)return reply({error:"Invalid part size"},400);
  const old=await env.DB.prepare("SELECT bytes FROM nx_cloud_file_parts WHERE owner_id=? AND file_id=? AND part=?").bind(user.id,id,Number(part)).first();
  if(old){const a=new Uint8Array(old.bytes),b=new Uint8Array(bytes);if(a.length!==b.length||a.some((v,i)=>v!==b[i]))return reply({error:"Part conflict"},409);return reply({ok:true});}
  if(meta.complete)return reply({error:"File immutable"},409);
  const saved=await env.DB.prepare("INSERT INTO nx_cloud_file_parts(owner_id,file_id,part,bytes) SELECT ?,?,?,? WHERE COALESCE((SELECT generation FROM nx_business_reset WHERE owner_id=?),0)=? ON CONFLICT DO NOTHING").bind(user.id,id,Number(part),bytes,user.id,nxGenerationHeader(request)).run();
  if(saved.meta?.changes!==1)return reply({error:"Workspace or attachment changed"},409);
  return reply({ok:true});
 }
 return reply({error:"Method not allowed"},405);
}


async function nxGeneration(db,id){
 const row=await db.prepare("SELECT generation FROM nx_business_reset WHERE owner_id=?").bind(id).first();
 return row?.generation||0;
}
const nxGenerationHeader=request=>{const v=request.headers.get("X-Nexura-Generation")||"0";return /^[0-9]{1,12}$/.test(v)?Number(v):-1;};
async function nxResetBusiness(request,env,url){
 if(request.method!=="POST")return reply({error:"Method not allowed"},405);
 if(request.headers.get("Origin")!==url.origin)return reply({error:"Invalid origin"},403);
 const session=await readSession(request,env.SESSION_SECRET,env.DB);
 if(!session?.id||!session?.sub)return reply({error:"Unauthorized"},401);
 const user=await env.DB.prepare("SELECT id,role,status FROM users WHERE id=? AND google_sub=?").bind(session.id,session.sub).first();
 if(user?.role!=="super_admin"||user.status!=="active")return reply({error:"Super Admin required"},403);
 const generation=await nxGeneration(env.DB,user.id);
 if(nxGenerationHeader(request)!==generation)return reply({error:"Workspace changed; reload"},409);
 await nxPrepareTeam(env.DB);
 const linked=await env.DB.prepare("SELECT 1 AS linked FROM nx_team_access WHERE owner_id=? LIMIT 1").bind(user.id).first();
 if(linked)return reply({error:"Business reset is disabled while staff accounts are linked"},409);
 const shared=await env.DB.prepare("SELECT 1 AS shared FROM nx_workspaces w JOIN nx_workspace_members m ON m.workspace_id=w.id WHERE w.created_by=? AND m.user_id<>? LIMIT 1").bind(user.id,user.id).first();
 if(shared)return reply({error:"Shared workspace reset requires separate review"},409);
 if(Number(request.headers.get("Content-Length")||0)>2048)return reply({error:"Too large"},413);
 const raw=await request.text();if(encoder.encode(raw).length>2048)return reply({error:"Too large"},413);
 let input;try{input=JSON.parse(raw)}catch{return reply({error:"Invalid JSON"},400);}
 const now=Date.now();
 if(input?.action==="prepare"){
  const challenge=crypto.randomUUID();
  const result=await env.DB.prepare("INSERT INTO nx_business_reset(owner_id,generation,challenge,session_id,ready_at,expires_at) VALUES(?,0,?,?,?,?) ON CONFLICT(owner_id) DO UPDATE SET challenge=excluded.challenge,session_id=excluded.session_id,ready_at=excluded.ready_at,expires_at=excluded.expires_at WHERE generation=?").bind(user.id,challenge,session.jti,now+10000,now+120000,generation).run();
  if(result.meta?.changes!==1)return reply({error:"Workspace changed; reload"},409);
  return reply({ok:true,challenge,waitSeconds:10});
 }
 if(input?.action!=="confirm"||input.confirmation!=="RESET ALL BUSINESS DATA"||typeof input.challenge!=="string")return reply({error:"Confirmation required"},400);
 const execution=crypto.randomUUID();
 const guard="EXISTS (SELECT 1 FROM nx_business_reset WHERE owner_id=? AND execution_id=?)";
 const statements=[env.DB.prepare(`UPDATE nx_business_reset SET generation=generation+1,challenge=NULL,session_id=NULL,ready_at=NULL,expires_at=NULL,execution_id=? WHERE owner_id=? AND generation=? AND challenge=? AND session_id=? AND ready_at<=? AND expires_at>=? AND NOT EXISTS(SELECT 1 FROM nx_workspaces w JOIN nx_workspace_members m ON m.workspace_id=w.id WHERE w.created_by=? AND m.user_id<>?) AND NOT EXISTS(SELECT 1 FROM nx_team_access WHERE owner_id=nx_business_reset.owner_id) AND EXISTS(SELECT 1 FROM users WHERE id=? AND role='super_admin' AND status='active')`).bind(execution,user.id,generation,input.challenge,session.jti,now,now,user.id,user.id,user.id)];
 for(const table of ["nx_team_file_uploads","nx_cloud_file_parts","nx_cloud_files","nx_account_records","nx_workflow_records","tasks"])statements.push(env.DB.prepare(`DELETE FROM ${table} WHERE owner_id=? AND ${guard}`).bind(user.id,user.id,execution));
 const extra=await env.DB.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name IN ('nx_office_items','nx_finance_audit')").all();
 for(const {name} of extra.results){
  if(!['nx_office_items','nx_finance_audit'].includes(name))continue;
  statements.push(env.DB.prepare(`DELETE FROM ${name} WHERE owner_id=? AND ${guard}`).bind(user.id,user.id,execution));
 }
 statements.push(env.DB.prepare(`DELETE FROM nx_workspace_records WHERE workspace_id IN (SELECT id FROM nx_workspaces WHERE created_by=?) AND ${guard}`).bind(user.id,user.id,execution));
 const results=await env.DB.batch(statements);
 if(results[0].meta?.changes!==1)return reply({error:"Confirmation expired, too early, or already used"},409);
 return reply({ok:true,generation:generation+1,deleted:results.slice(1).reduce((n,r)=>n+(r.meta?.changes||0),0)});
}


async function nxAccountBlocked(db,id,now=Math.floor(Date.now()/1000)){
 const access=await db.prepare("SELECT blocked,archived,block_at FROM nx_account_access WHERE user_id=?").bind(id).first();
 return Boolean(access&&(access.blocked||access.archived||(access.block_at!==null&&access.block_at<=now)));
}

const nxOfficeDelegationSchema = `CREATE TABLE IF NOT EXISTS nx_office_delegations (
 assistant_id TEXT PRIMARY KEY REFERENCES users(id),
 owner_id TEXT NOT NULL REFERENCES users(id),
 code TEXT NOT NULL UNIQUE,
 CHECK (assistant_id<>owner_id)
)`;
async function nxHasOfficeDelegations(db){
 return Boolean(await db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='nx_office_delegations'").first());
}
async function nxOfficeDelegation(request,env,url){
 const session=await readSession(request,env.SESSION_SECRET,env.DB);
 if(!session)return reply({error:"Unauthorized"},401);
 const actor=await env.DB.prepare("SELECT id,role,status FROM users WHERE id=? AND google_sub=?").bind(session.id,session.sub).first();
 if(actor?.status!=='active'||!['super_admin','admin','manager','staff'].includes(actor.role))return reply({error:"Access denied"},403);
 if(request.method==='GET'){
  if(!await nxHasOfficeDelegations(env.DB))return reply({ok:true,assistants:[]});
  const active=await env.DB.prepare(`SELECT d.assistant_id AS id,d.owner_id,d.code,u.name FROM nx_office_delegations d
   JOIN users u ON u.id=d.assistant_id JOIN users o ON o.id=d.owner_id
   LEFT JOIN nx_account_access a ON a.user_id=u.id
   WHERE (d.owner_id=? OR ?='super_admin') AND u.role='viewer' AND u.status='active' AND o.status='active'
   AND COALESCE(a.blocked,0)=0 AND COALESCE(a.archived,0)=0 AND (a.block_at IS NULL OR a.block_at>?)
   ORDER BY d.code`).bind(actor.id,actor.role,Math.floor(Date.now()/1000)).all();
  return reply({ok:true,assistants:active.results});
 }
 if(actor.role!=='super_admin'||request.method!=='POST'||request.headers.get('Origin')!==url.origin)return reply({error:"Access denied"},403);
 const raw=await request.text();if(raw.length>4096)return reply({error:"Request too large"},413);
 let data;try{data=JSON.parse(raw);}catch{return reply({error:"Invalid JSON"},400);}
 const code=String(data?.code||'').trim().toUpperCase();
 if(!/^A[0-9]{1,30}$/.test(code)||typeof data?.assistantId!=='string'||typeof data?.ownerId!=='string')return reply({error:"Enter an assistant code such as A208285 and select a supervisor."},400);
 await env.DB.prepare(nxOfficeDelegationSchema).run();
 const result=await env.DB.prepare(`INSERT INTO nx_office_delegations(assistant_id,owner_id,code)
  SELECT assistant.id,owner.id,? FROM users assistant JOIN users owner
  WHERE assistant.id=? AND assistant.role='viewer' AND assistant.status='active'
   AND owner.id=? AND owner.role IN ('super_admin','admin','manager','staff') AND owner.status='active'
   AND NOT EXISTS(SELECT 1 FROM nx_office_delegations WHERE code=? AND assistant_id<>assistant.id)
  ON CONFLICT(assistant_id) DO UPDATE SET owner_id=excluded.owner_id,code=excluded.code`)
  .bind(code,data.assistantId,data.ownerId,code).run();
 return result.meta?.changes===1?reply({ok:true}):reply({error:"Assistant code already used or account unavailable"},409);
}

async function nxOfficeAssignments(request,env,url){
 const session=await readSession(request,env.SESSION_SECRET,env.DB);
 if(!session)return reply({error:"Unauthorized"},401);
 const user=await env.DB.prepare("SELECT id,role,status FROM users WHERE id=? AND google_sub=?").bind(session.id,session.sub).first();
 if(user?.status!=="active")return reply({error:"Access denied"},403);
 const delegationExists=(user.role==='viewer'||request.method==='POST')&&await nxHasOfficeDelegations(env.DB);
 const delegation=delegationExists&&user.role==='viewer'?await env.DB.prepare("SELECT owner_id FROM nx_office_delegations WHERE assistant_id=?").bind(user.id).first():null;
 if(user.role==='viewer'&&!delegation)return request.method==='GET'?reply({ok:true,records:[]}):reply({error:"Supervisor assignment required"},403);
 if(request.method==="GET"){
  if(delegation){
   if(await nxAccountBlocked(env.DB,delegation.owner_id))return reply({ok:true,records:[]});
   const records=await env.DB.prepare(`SELECT a.*,u.name AS assignee_name FROM nx_office_assignments a JOIN users u ON u.id=a.assignee_id
    JOIN users o ON o.id=a.owner_id WHERE a.assignee_id=? AND a.owner_id=? AND o.status='active' AND o.role IN ('super_admin','admin','manager','staff')
    AND a.kind IN ('task','dispatch') ORDER BY a.created_at DESC LIMIT 500`).bind(user.id,delegation.owner_id).all();
   return reply({ok:true,records:records.results});
  }
  const rows=await env.DB.prepare("SELECT a.*,u.name AS assignee_name FROM nx_office_assignments a JOIN users u ON u.id=a.assignee_id WHERE a.assignee_id=? OR a.owner_id=? ORDER BY a.created_at DESC LIMIT 500").bind(user.id,user.id).all();
  return reply({ok:true,records:rows.results});
 }
 if(request.method!=="POST"||request.headers.get("Origin")!==url.origin)return reply({error:"Access denied"},403);
 const raw=await request.text();if(raw.length>12000)return reply({error:"Request too large"},413);
 let p;try{p=JSON.parse(raw)}catch{return reply({error:"Invalid JSON"},400);}
 const stamp=Math.floor(Date.now()/1000);
 if(p?.action==="assign"&&["super_admin","admin","manager","staff"].includes(user.role)){
  const title=typeof p.title==="string"?p.title.trim():"";
  const instructions=typeof p.instructions==="string"?p.instructions.trim():"";
  const due=typeof p.due==="string"?p.due:"";
  if(!title||title.length>200||instructions.length>4000||(due&&!/^\d{4}-\d{2}-\d{2}$/.test(due))||!["dispatch","task","policy"].includes(p.kind))
   return reply({error:"Invalid assignment"},400);
  if(delegationExists&&['task','dispatch'].includes(p.kind)){
   const assigned=await env.DB.prepare(`INSERT INTO nx_office_assignments(id,owner_id,assignee_id,kind,title,instructions,due_date,created_at)
    SELECT ?,?,?,?,?,?,?,? FROM nx_office_delegations d JOIN users u ON u.id=d.assistant_id
    LEFT JOIN nx_account_access a ON a.user_id=u.id
    WHERE d.owner_id=? AND d.assistant_id=? AND u.role='viewer' AND u.status='active'
     AND COALESCE(a.blocked,0)=0 AND COALESCE(a.archived,0)=0 AND (a.block_at IS NULL OR a.block_at>?)`)
    .bind(crypto.randomUUID(),user.id,p.assignee,p.kind,title,instructions,due,stamp,user.id,p.assignee,stamp).run();
   if(assigned.meta?.changes===1)return reply({ok:true});
  }
  if(user.role!=='super_admin')return reply({error:"Select an assistant linked to your account"},403);
  const result=await env.DB.prepare(`INSERT INTO nx_office_assignments(id,owner_id,assignee_id,kind,title,instructions,due_date,created_at)
   SELECT ?,?,?,?,?,?,?,? FROM users u JOIN nx_account_access a ON a.user_id=u.id
   WHERE u.id=? AND u.role<>'viewer' AND u.status='active' AND a.office_role IS NOT NULL AND a.blocked=0 AND a.archived=0 AND (a.block_at IS NULL OR a.block_at>?)`)
   .bind(crypto.randomUUID(),user.id,p.assignee,p.kind,title,instructions,due,stamp,p.assignee,stamp).run();
  return result.meta?.changes===1?reply({ok:true}):reply({error:"Assignee is unavailable"},409);
 }
 if(p?.action==="progress"&&Number.isSafeInteger(p.revision)&&typeof p.id==="string"){
  const response=typeof p.response==="string"?p.response.trim():"";
  if(response.length>4000)return reply({error:"Response too long"},400);
  let result;
  if(delegation){
   if(!['In progress','Submitted'].includes(p.status)||await nxAccountBlocked(env.DB,delegation.owner_id))return reply({error:"Approval is required"},403);
   result=await env.DB.prepare(`UPDATE nx_office_assignments SET status=?,response=?,revision=revision+1
    WHERE id=? AND assignee_id=? AND revision=? AND status IN ('Assigned','In progress') AND kind IN ('task','dispatch')
     AND owner_id=(SELECT d.owner_id FROM nx_office_delegations d JOIN users o ON o.id=d.owner_id
      WHERE d.assistant_id=? AND o.status='active' AND o.role IN ('super_admin','admin','manager','staff'))`)
    .bind(p.status,response,p.id,user.id,p.revision,user.id).run();
  }else if(["In progress","Submitted"].includes(p.status)){
   result=await env.DB.prepare(`UPDATE nx_office_assignments SET status=?,response=?,revision=revision+1
    WHERE id=? AND assignee_id=? AND revision=? AND status IN ('Assigned','In progress')`).bind(p.status,response,p.id,user.id,p.revision).run();
  }else if(p.status==="Closed"&&["super_admin","admin","manager","staff"].includes(user.role)){
   result=await env.DB.prepare("UPDATE nx_office_assignments SET status='Closed',revision=revision+1 WHERE id=? AND owner_id=? AND revision=? AND status='Submitted'").bind(p.id,user.id,p.revision).run();
  }
  return result?.meta?.changes===1?reply({ok:true}):reply({error:"Assignment changed or access denied"},409);
 }
 return reply({error:"Invalid action"},400);
}

async function nxManageAccounts(request,env,url){
 const session=await readSession(request,env.SESSION_SECRET,env.DB);
 if(!session?.id||!session?.sub)return reply({error:"Unauthorized"},401);
 const admin=await env.DB.prepare("SELECT id,role,status FROM users WHERE id=? AND google_sub=?").bind(session.id,session.sub).first();
 if(admin?.role!=="super_admin"||admin.status!=="active")return reply({error:"Super Admin required"},403);
 await nxPrepareTeam(env.DB);
 if(request.method==="GET"){
  const rows=await env.DB.prepare("SELECT u.id,u.email,u.name,u.role,u.status,a.office_role,a.archived,a.blocked,a.block_at,t.staff_id,t.identifier_kind FROM users u LEFT JOIN nx_account_access a ON a.user_id=u.id LEFT JOIN nx_team_access t ON t.user_id=u.id ORDER BY u.email LIMIT 501").all();
  return reply({ok:true,users:rows.results.slice(0,500),truncated:rows.results.length>500});
 }
 if(request.method!=="POST"||request.headers.get("Origin")!==url.origin)return reply({error:"Access denied"},403);
 const raw=await request.text();if(raw.length>4096)return reply({error:"Request too large"},413);
 let p;try{p=JSON.parse(raw)}catch{return reply({error:"Invalid JSON"},400);}
 const roles=["admin","manager","staff","viewer"];
 async function matchStaff(){
  if(!['code','nationalId'].includes(p.identifierKind)||typeof p.identifierValue!=='string'||!p.identifierValue.trim()||p.identifierValue.length>100)return null;
  const value=nxTeamNormalize(p.identifierValue,p.identifierKind);
  if(!value)return null;
  const matches=(await nxTeamStaff(env.DB,admin.id)).filter(person=>nxTeamActive(person)&&nxTeamNormalize(person[p.identifierKind],p.identifierKind)===value&&nxTeamRoles[person.designation]===p.role&&(!p.designation||p.designation===person.designation));
  return matches.length===1?matches[0]:null;
 }

 if(p?.action==="invite"){
  const email=String(p.email||"").trim().toLowerCase();
  if(email.length>254||!(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))||!roles.includes(p.role))return reply({error:"Invalid email or role"},400);
  const existing=await env.DB.prepare("SELECT id FROM users WHERE email=? COLLATE NOCASE").bind(email).first();
  if(existing)return reply({error:"Account already exists"},409);
  const member=p.role==='viewer'?null:await matchStaff();
  if(p.role!=='viewer'&&!member)return reply({error:"Select a unique active staff registration/National ID or code matching the requested designation. Sync the staff record first."},400);
  if(member&&await env.DB.prepare("SELECT user_id FROM nx_team_access WHERE owner_id=? AND staff_id=?").bind(admin.id,member.id).first())return reply({error:"This staff profile already has a linked account"},409);
  const userId=crypto.randomUUID();
  const statements=[env.DB.prepare("INSERT INTO users(id,email,name,role,status) SELECT ?,?,?,?,'active' WHERE EXISTS(SELECT 1 FROM users WHERE id=? AND google_sub=? AND role='super_admin' AND status='active')").bind(userId,email,email,p.role,session.id,session.sub)];
  if(member)statements.push(env.DB.prepare("INSERT INTO nx_team_access(user_id,owner_id,staff_id,identifier_kind,version) VALUES(?,?,?,?,?)").bind(userId,admin.id,member.id,p.identifierKind,crypto.randomUUID()));
  const results=await env.DB.batch(statements);
  return results[0].meta?.changes===1?reply({ok:true}):reply({error:"Access changed"},403);
 }
 if(p?.action==="access"&&typeof p.id==="string"&&p.id!==session.id){
  const officeRole=p.officeRole||null;
  const blockAt=p.blockAt??null;
  if((officeRole!==null&&!["assistant","representative"].includes(officeRole))||
   (blockAt!==null&&(!Number.isSafeInteger(blockAt)||blockAt<1))||
   typeof p.blocked!=="boolean"||typeof p.archived!=="boolean")return reply({error:"Invalid access settings"},400);
  const result=await env.DB.prepare(`INSERT INTO nx_account_access(user_id,office_role,blocked,archived,block_at,updated_at)
   SELECT id,?,?,?,?,? FROM users WHERE id=? AND role<>'super_admin'
   ON CONFLICT(user_id) DO UPDATE SET office_role=excluded.office_role,blocked=excluded.blocked,archived=excluded.archived,
   block_at=excluded.block_at,updated_at=excluded.updated_at`)
   .bind(officeRole,Number(p.blocked),Number(p.archived),blockAt,Math.floor(Date.now()/1000),p.id).run();
  return result.meta?.changes===1?reply({ok:true}):reply({error:"Account not updated"},409);
 }
 if(p?.action==="linkStaff"&&roles.includes(p.role)&&p.role!=='viewer'&&typeof p.id==="string"&&p.id!==session.id){
  const member=await matchStaff();
  if(!member)return reply({error:"Unique active staff identification and matching designation required"},400);
  const target=await env.DB.prepare("SELECT id,role,status FROM users WHERE id=? AND role<>'super_admin'").bind(p.id).first();
  if(!target||target.role==='viewer')return reply({error:"Select a staff account, not an assistant"},403);
  const conflict=await env.DB.prepare("SELECT user_id FROM nx_team_access WHERE owner_id=? AND staff_id=? AND user_id<>?").bind(admin.id,member.id,p.id).first();
  if(conflict)return reply({error:"This staff profile already has a linked account"},409);
  const result=await env.DB.batch([
   env.DB.prepare("UPDATE users SET role=? WHERE id=? AND role<>'super_admin'").bind(p.role,p.id),
   env.DB.prepare("INSERT INTO nx_team_access(user_id,owner_id,staff_id,identifier_kind,version) VALUES(?,?,?,?,?) ON CONFLICT(user_id) DO UPDATE SET owner_id=excluded.owner_id,staff_id=excluded.staff_id,identifier_kind=excluded.identifier_kind,version=excluded.version").bind(p.id,admin.id,member.id,p.identifierKind,crypto.randomUUID())
  ]);
  return result[0].meta?.changes===1?reply({ok:true}):reply({error:"Account not updated"},409);
 }
 if(p?.action==="role"&&roles.includes(p.role)&&typeof p.id==="string"&&p.id!==session.id){
  if(p.role!=='viewer'||await nxTeamLink(env.DB,p.id))return reply({error:"Use Link Staff Profile to change a staff account designation"},403);
  const result=await env.DB.prepare("UPDATE users SET role=? WHERE id=? AND role<>'super_admin' AND EXISTS(SELECT 1 FROM users WHERE id=? AND google_sub=? AND role='super_admin' AND status='active')").bind(p.role,p.id,session.id,session.sub).run();
  return result.meta?.changes===1?reply({ok:true}):reply({error:"Account not updated"},409);
 }
 return reply({error:"Invalid action"},400);
}

/* Account-scoped office operations, report history and private report delivery. */
const nxOfficeSchema = [
 'CREATE TABLE IF NOT EXISTS nx_office_scheduler(id INTEGER PRIMARY KEY CHECK(id=1), last_tick INTEGER NOT NULL)',
 `CREATE TABLE IF NOT EXISTS nx_office_items(
   owner_id TEXT NOT NULL, generation INTEGER NOT NULL, id TEXT NOT NULL, kind TEXT NOT NULL,
   state TEXT NOT NULL, data_json TEXT NOT NULL CHECK(json_valid(data_json)),
   next_day TEXT, revision INTEGER NOT NULL DEFAULT 1, updated_at INTEGER NOT NULL,
   PRIMARY KEY(owner_id,generation,id))`,
 `CREATE INDEX IF NOT EXISTS nx_office_schedule ON nx_office_items(next_day) WHERE state='active' AND next_day IS NOT NULL`,
 `CREATE TABLE IF NOT EXISTS nx_finance_audit(
   seq INTEGER PRIMARY KEY AUTOINCREMENT, owner_id TEXT NOT NULL, generation INTEGER NOT NULL,
   item_id TEXT NOT NULL, kind TEXT NOT NULL, event TEXT NOT NULL, at INTEGER NOT NULL, data_json TEXT NOT NULL)`,
 `CREATE INDEX IF NOT EXISTS nx_finance_audit_owner ON nx_finance_audit(owner_id,generation,seq)`,
 ...['INSERT','UPDATE'].map(operation=>`CREATE TRIGGER IF NOT EXISTS nx_office_audit_${operation.toLowerCase()}
   AFTER ${operation} ON nx_office_items WHEN NEW.kind IN ('receivable','payable','budget','recurring')
   BEGIN INSERT INTO nx_finance_audit(owner_id,generation,item_id,kind,event,at,data_json)
   VALUES(NEW.owner_id,NEW.generation,NEW.id,NEW.kind,NEW.state,NEW.updated_at,NEW.data_json); END`),
 ...['INSERT','UPDATE'].map(operation=>`CREATE TRIGGER IF NOT EXISTS nx_cashbook_audit_${operation.toLowerCase()}
   AFTER ${operation} ON nx_account_records WHEN NEW.collection IN ('transactions','cashbooks')
   BEGIN INSERT INTO nx_finance_audit(owner_id,generation,item_id,kind,event,at,data_json)
   VALUES(NEW.owner_id,COALESCE((SELECT generation FROM nx_business_reset WHERE owner_id=NEW.owner_id),0),
   NEW.record_id,NEW.collection,'${operation==='INSERT'?'created':'updated'}',unixepoch(),NEW.data_json); END`)
];
const nxOfficeReady = new WeakMap();
function nxPrepareOffice(db){
 if(!nxOfficeReady.has(db))nxOfficeReady.set(db,db.batch(nxOfficeSchema.map(sql=>db.prepare(sql))).catch(error=>{
  nxOfficeReady.delete(db);throw error;
 }));
 return nxOfficeReady.get(db);
}
const nxOfficeGuard="COALESCE((SELECT generation FROM nx_business_reset WHERE owner_id=?),0)=?";
const nxOfficeDateFormat=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Karachi',year:'numeric',month:'2-digit',day:'2-digit'});
function nxOfficeDate(timestamp){
 return nxOfficeDateFormat.format(new Date(timestamp)).split('/').reverse().join('-');
}
function nxOfficeValidDay(value){
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
 const time=Date.parse(value+'T00:00:00Z');
 return Number.isFinite(time)&&new Date(time).toISOString().slice(0,10)===value;
}
function nxOfficeNext(day,frequency,anchor){
 const date=new Date(day+'T00:00:00Z');
 if(frequency==='monthly'){
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth()+1);
  const days=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate();
  date.setUTCDate(Math.min(anchor,days));
 }else date.setUTCDate(date.getUTCDate()+(frequency==='weekly'?7:1));
 return date.toISOString().slice(0,10);
}
function nxOfficeAmount(value){
 if(typeof value!=='string'||!/^\d{1,9}(?:\.\d{1,2})?$/.test(value))return 0;
 return Math.round(Number(value)*100);
}
const nxOfficeKinds=['receivable','payable','budget','recurring'];
const nxOfficeFrequencies=['daily','weekly','monthly'];
const nxOfficeText=(value,limit=180)=>typeof value==='string'?value.trim().slice(0,limit):'';
const nxOfficeRow=row=>({id:row.id,kind:row.kind,state:row.state,data:JSON.parse(row.data_json),nextDay:row.next_day,revision:row.revision,updated:row.updated_at});
function nxOfficeInsert(db,owner,generation,id,kind,state,data,nextDay,at){
 return db.prepare(`INSERT INTO nx_office_items(owner_id,generation,id,kind,state,data_json,next_day,updated_at)
  SELECT ?,?,?,?,?,?,?,? WHERE ${nxOfficeGuard} ON CONFLICT DO NOTHING`)
  .bind(owner,generation,id,kind,state,JSON.stringify(data),nextDay,at,owner,generation);
}
async function nxOfficeAPI(request,env,url){
 const db=env.DB;
 const session=await readSession(request,env.SESSION_SECRET,db);
 if(!session?.id||!session?.sub)return reply({error:'Unauthorized'},401);
 const user=await db.prepare('SELECT id,role,status FROM users WHERE id=? AND google_sub=?').bind(session.id,session.sub).first();
 const manager=['admin','super_admin','manager'].includes(user?.role);
 if(user?.status!=='active'||(!manager&&user.role!=='staff')||request.headers.get('X-Nexura-User')!==String(user.id))
  return reply({error:'Access denied'},403);
 const owner=user.id,generation=nxGenerationHeader(request);
 if(generation!==await nxGeneration(db,owner))return reply({error:'Workspace changed; reload'},409);
 if(!['GET','POST'].includes(request.method))return reply({error:'Method not allowed'},405);
 if(request.method==='POST'&&request.headers.get('Origin')!==url.origin)return reply({error:'Access denied'},403);
 await nxPrepareOffice(db);
 const space=url.searchParams.get('space');
 if(!['finance','audit','reports'].includes(space))return reply({error:'Invalid office view'},400);
 const where='owner_id=? AND generation=?';
 if(request.method==='GET'){
  if(space==='audit'){
   const before=Number(url.searchParams.get('before')||Number.MAX_SAFE_INTEGER);
   if(!Number.isSafeInteger(before)||before<1)return reply({error:'Invalid cursor'},400);
   const rows=await db.prepare(`SELECT seq,item_id,kind,event,at,data_json FROM nx_finance_audit WHERE ${where} AND seq<? ORDER BY seq DESC LIMIT 51`).bind(owner,generation,before).all();
   return reply({ok:true,audit:rows.results.slice(0,50),next:rows.results.length>50?rows.results[49].seq:null});
  }
  const item=url.searchParams.get('id');
  if(item){
   const row=await db.prepare(`SELECT * FROM nx_office_items WHERE ${where} AND id=? AND state<>'archived'`).bind(owner,generation,item).first();
   if(!row||(space==='reports'?!['snapshot','subscription','delivery'].includes(row.kind):!nxOfficeKinds.includes(row.kind)))return reply({error:'Record not found'},404);
   return reply({ok:true,item:nxOfficeRow(row)});
  }
  const clause=space==='finance'?"kind IN ('receivable','payable','budget','recurring')":"kind IN ('snapshot','subscription','delivery')";
  const rows=await db.prepare(`SELECT id,kind,state,next_day,revision,updated_at,
   CASE WHEN kind IN ('snapshot','delivery') THEN json_object('title',json_extract(data_json,'$.title'),'day',json_extract(data_json,'$.day')) ELSE data_json END data_json
   FROM nx_office_items WHERE ${where} AND ${clause} AND state<>'archived' ORDER BY updated_at DESC,id DESC LIMIT 250`).bind(owner,generation).all();
  return reply({ok:true,items:rows.results.map(nxOfficeRow),limited:rows.results.length===250});
 }
 if(space==='audit')return reply({error:'Method not allowed'},405);
 if(Number(request.headers.get('Content-Length')||0)>98304)return reply({error:'Report or record is too large'},413);
 const raw=await request.text();
 if(encoder.encode(raw).length>98304)return reply({error:'Report or record is too large'},413);
 let input;
 try{input=JSON.parse(raw);}catch{return reply({error:'Invalid JSON'},400);}
 const {action,id,revision}=input||{};
 const at=Math.floor(Date.now()/1000),today=nxOfficeDate(at*1000);
 if(action==='create'){
  const kind=input.kind;
  let data,state,nextDay=null;
  if(space==='reports'&&kind==='snapshot'){
   const {headers,rows}=input,title=nxOfficeText(input.title);
   if(!title||!Array.isArray(headers)||headers.length<1||headers.length>40||headers.some(v=>typeof v!=='string'||v.length>200)||
     !Array.isArray(rows)||!rows.length||rows.length>250||rows.some(row=>!Array.isArray(row)||row.length!==headers.length||
     row.some(cell=>typeof cell!=='string'||cell.length>4000)))return reply({error:'Save up to 250 rows and 40 columns per snapshot.'},400);
   data={title,headers,rows,day:today};state='available';
  }else if(space==='reports'&&kind==='subscription'){
   if(!['office','finance'].includes(input.report)||!nxOfficeFrequencies.includes(input.frequency)||
    !nxOfficeValidDay(input.day)||input.day<today)return reply({error:'Choose a report, frequency and a valid start date.'},400);
   data={title:input.report==='office'?'Pending Office Report':'Finance Activity Report',report:input.report,frequency:input.frequency,anchor:Number(input.day.slice(-2))};
   state='active';nextDay=input.day;
  }else if(space==='finance'&&nxOfficeKinds.includes(kind)){
   if(!manager)return reply({error:'Manager approval is required'},403);
   const title=nxOfficeText(input.title),amount=nxOfficeAmount(input.amount);
   const category=nxOfficeText(input.category,80),person=nxOfficeText(input.person),book=nxOfficeText(input.book,100);
   if(!title||!amount||!nxOfficeValidDay(input.day))return reply({error:'Name, amount and a valid date are required.'},400);
   data={title,amount,day:input.day,category,person,book};
   if(kind==='budget'){
    if(!category||!nxOfficeValidDay(input.end)||input.end<input.day)return reply({error:'Choose a category and valid budget dates.'},400);
    data.end=input.end;state='active';
   }else if(kind==='recurring'){
    if(!nxOfficeFrequencies.includes(input.frequency)||!['receivable','payable'].includes(input.direction)||input.day<today)
     return reply({error:'Choose a direction, frequency and valid start date.'},400);
    data={...data,frequency:input.frequency,direction:input.direction,anchor:Number(input.day.slice(-2))};
    state='active';nextDay=input.day;
   }else state='pending';
   if(kind!=='budget'){
    const account=await db.prepare("SELECT 1 AS found FROM nx_account_records WHERE owner_id=? AND collection='cashbooks' AND record_id=? AND json_extract(data_json,'$.deletedAt') IS NULL").bind(owner,book).first();
    if(!account)return reply({error:'Choose an active, synced cashbook.'},400);
   }
  }else return reply({error:'Invalid record type'},400);
  const total=await db.prepare(`SELECT COUNT(*) AS count FROM nx_office_items WHERE ${where} AND state<>'archived' AND kind=?`).bind(owner,generation,kind).first();
  if(total.count>=(kind==='snapshot'?40:kind==='subscription'||kind==='recurring'?20:250))
   return reply({error:'Archive older records before creating another.'},409);
  const key=crypto.randomUUID();
  const result=await nxOfficeInsert(db,owner,generation,key,kind,state,data,nextDay,at).run();
  return result.meta.changes>0?reply({ok:true,id:key},201):reply({error:'Workspace changed; reload'},409);
 }
 if(typeof id!=='string'||!id||id.length>120||!Number.isSafeInteger(revision)||revision<1)return reply({error:'Invalid record'},400);
 const row=await db.prepare(`SELECT * FROM nx_office_items WHERE ${where} AND id=?`).bind(owner,generation,id).first();
 if(!row||row.revision!==revision||row.state==='archived')return reply({error:'Record changed; refresh'},409);
 if((space==='finance')!==nxOfficeKinds.includes(row.kind))return reply({error:'Invalid record type'},400);
 let state;
 if(space==='reports'&&action==='archive')state='archived';
 else if(space==='finance'){
  if(!manager)return reply({error:'Manager approval is required'},403);
  if(action==='archive'&&(row.state==='active'||row.state==='rejected'||row.state==='settled'))state='archived';
  if(action==='approve'&&row.state==='pending')state='approved';
  if(action==='reject'&&row.state==='pending')state='rejected';
  if(action==='settle'&&row.state==='approved'&&['receivable','payable'].includes(row.kind))state='settled';
 }
 if(!state)return reply({error:'Action is unavailable for this record'},409);
 const data=JSON.parse(row.data_json),match=[owner,generation,id,revision,owner,generation];
 let ledgerGuard='';
 if(state==='settled'){
  if(!nxOfficeValidDay(input.day)||input.day>today)return reply({error:'Choose a settlement date through today.'},400);
  data.settledDay=input.day;data.transactionId='finance-'+id;
  ledgerGuard=" AND EXISTS(SELECT 1 FROM nx_account_records WHERE owner_id=? AND collection='cashbooks' AND record_id=? AND json_extract(data_json,'$.deletedAt') IS NULL)";
 }
 const update=db.prepare(`UPDATE nx_office_items SET state=?,data_json=?,next_day=NULL,revision=revision+1,updated_at=?
   WHERE ${where} AND id=? AND revision=? AND ${nxOfficeGuard}${ledgerGuard}`)
   .bind(state,JSON.stringify(data),at,...match,...(ledgerGuard?[owner,data.book]:[]));
 if(state!=='settled'){
  const result=await update.run();
  return result.meta.changes>0?reply({ok:true}):reply({error:'Record changed; refresh'},409);
 }
 const tx={id:data.transactionId,book:data.book,date:data.settledDay,type:row.kind==='receivable'?'Credit':'Debit',
  amount:(data.amount/100).toFixed(2),category:data.category,personType:'Other',personName:data.person,note:data.title,
  reference:id,createdAt:new Date(at*1000).toISOString(),officeSettlement:id};
 const results=await db.batch([update,db.prepare(`INSERT INTO nx_account_records(owner_id,collection,record_id,data_json,revision)
  SELECT ?,'transactions',?,?,1 WHERE changes()=1`).bind(owner,tx.id,JSON.stringify(tx))]);
 return results[0].meta.changes>0?reply({ok:true,transactionId:tx.id}):reply({error:'Record changed or cashbook unavailable'},409);
}

async function nxOfficeScheduled(env,timestamp){
 const db=env.DB,today=nxOfficeDate(timestamp),at=Math.floor(timestamp/1000);
 await nxPrepareOffice(db);
 await db.prepare("INSERT INTO nx_office_scheduler(id,last_tick) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET last_tick=MAX(last_tick,excluded.last_tick)").bind(at).run();
 // A scheduled inbox entry appears from 08:00 Pakistan time on its due date.
 if(new Date(timestamp).getUTCHours()<3||new Date(timestamp).getUTCHours()>=19)return;
 const due=await db.prepare(`SELECT i.* FROM nx_office_items i JOIN users u ON u.id=i.owner_id
  WHERE i.state='active' AND i.next_day<=? AND i.kind IN ('recurring','subscription') AND u.status='active'
  AND u.role IN ('admin','super_admin','manager','staff')
  AND i.generation=COALESCE((SELECT generation FROM nx_business_reset WHERE owner_id=i.owner_id),0)
  AND NOT EXISTS(SELECT 1 FROM nx_account_access a WHERE a.user_id=i.owner_id AND
   (a.blocked=1 OR a.archived=1 OR a.block_at<=?))
  ORDER BY i.next_day,i.id LIMIT 25`).bind(today,at).all();
 for(const row of due.results){
  const data=JSON.parse(row.data_json),day=row.next_day;
  try{
   const report=row.kind==='subscription'?await nxMakeScheduledReport(db,row.owner_id,data.report,day,data.frequency):null;
   const kind=report?'delivery':data.direction;
   const item=report?{title:data.title,day,...report}:{title:data.title,amount:data.amount,category:data.category,person:data.person,book:data.book,day};
   const next=nxOfficeNext(day,data.frequency,data.anchor);
   const update=db.prepare(`UPDATE nx_office_items SET next_day=?,revision=revision+1,updated_at=?
    WHERE owner_id=? AND generation=? AND id=? AND revision=? AND state='active' AND ${nxOfficeGuard}`)
    .bind(next,at,row.owner_id,row.generation,row.id,row.revision,row.owner_id,row.generation);
   const delivery=db.prepare(`INSERT INTO nx_office_items(owner_id,generation,id,kind,state,data_json,updated_at)
    SELECT ?,?,?,?,?,?,? WHERE changes()=1 ON CONFLICT DO NOTHING`)
    .bind(row.owner_id,row.generation,row.id+'-'+day,kind,report?'available':'pending',JSON.stringify(item),at);
   await db.batch([update,delivery]);
  }catch(error){console.error('Scheduled office job failed',error?.name||'Error');}
 }
 // Keep the generated inbox for 90 days. User-saved Flashback snapshots remain available.
 await db.prepare("DELETE FROM nx_office_items WHERE kind='delivery' AND updated_at<?").bind(at-90*86400).run();
}
async function nxMakeScheduledReport(db,owner,kind,day,frequency){
 if(kind==='finance'){
  const start=new Date(day+'T00:00:00Z');
  if(frequency==='monthly'){start.setUTCDate(1);start.setUTCMonth(start.getUTCMonth()-1);}
  else start.setUTCDate(start.getUTCDate()-(frequency==='weekly'?7:1));
  const end=frequency==='monthly'?new Date(Date.UTC(start.getUTCFullYear(),start.getUTCMonth()+1,1)).toISOString().slice(0,10):day;
  const result=await db.prepare(`SELECT json_extract(data_json,'$.type') AS type,
   COUNT(*) AS count,SUM(CAST(ROUND(CAST(json_extract(data_json,'$.amount') AS REAL)*100) AS INTEGER)) AS total
   FROM nx_account_records WHERE owner_id=? AND collection='transactions' AND json_extract(data_json,'$.deletedAt') IS NULL
   AND json_extract(data_json,'$.transferId') IS NULL AND json_extract(data_json,'$.date')>=? AND json_extract(data_json,'$.date')<?
   GROUP BY type ORDER BY type`).bind(owner,start.toISOString().slice(0,10),end).all();
  return {headers:['Period from','Period to (exclusive)','Type','Count','Amount (PKR)'],rows:result.results.map(r=>[
   start.toISOString().slice(0,10),end,r.type,String(r.count),((r.total||0)/100).toFixed(2)])};
 }
 const [tasks,dispatch,finance,cashbooks]=await db.batch([
  db.prepare(`WITH pending AS (
    SELECT id,title,COALESCE(NULLIF(due_date,''),'9999') AS due,
     COALESCE(NULLIF(substr(json_extract(task_data,'$.reminder'),1,10),''),'9999') AS reminder
    FROM tasks WHERE owner_id=? AND status<>'Completed' AND json_extract(task_data,'$.deletedAt') IS NULL
     AND COALESCE(json_extract(task_data,'$.policy'),'')=''
   ) SELECT title,MIN(due,reminder) AS due_date FROM pending
     WHERE MIN(due,reminder)<=? ORDER BY due_date,id LIMIT 201`).bind(owner,day),
  db.prepare(`SELECT json_extract(data_json,'$.date') AS due_date,json_extract(data_json,'$.title') AS title
   FROM nx_account_records WHERE owner_id=? AND collection='dispatches' AND json_extract(data_json,'$.deletedAt') IS NULL
    AND COALESCE(json_extract(data_json,'$.archivedAt'),'')='' AND json_extract(data_json,'$.date')<=? ORDER BY due_date,record_id LIMIT 201`).bind(owner,day),
  db.prepare(`SELECT json_extract(data_json,'$.day') AS due_date,json_extract(data_json,'$.title') AS title
   FROM nx_office_items WHERE owner_id=? AND kind IN ('receivable','payable') AND state IN ('pending','approved')
    AND generation=COALESCE((SELECT generation FROM nx_business_reset WHERE owner_id=?),0)
    AND json_extract(data_json,'$.day')<=? ORDER BY due_date,id LIMIT 201`).bind(owner,owner,day),
  db.prepare(`WITH books AS (
    SELECT record_id AS id, json_extract(data_json,'$.name') AS title,
     MIN(COALESCE(NULLIF(json_extract(data_json,'$.dueDate'),''),'9999'),
      COALESCE(NULLIF(substr(json_extract(data_json,'$.reminder'),1,10),''),'9999')) AS due,
     CAST(ROUND(COALESCE(json_extract(data_json,'$.opening'),0)*100) AS INTEGER) AS opening
    FROM nx_account_records WHERE owner_id=? AND collection='cashbooks' AND json_extract(data_json,'$.deletedAt') IS NULL
   ), balances AS (
    SELECT json_extract(data_json,'$.book') AS book_id,
     SUM((CASE WHEN json_extract(data_json,'$.type')='Credit' THEN 1 ELSE -1 END)*
      CAST(ROUND(COALESCE(json_extract(data_json,'$.amount'),0)*100) AS INTEGER)) AS movement
    FROM nx_account_records WHERE owner_id=? AND collection='transactions' AND json_extract(data_json,'$.deletedAt') IS NULL
    GROUP BY book_id
   ) SELECT books.title,NULLIF(books.due,'9999') AS due_date FROM books LEFT JOIN balances ON balances.book_id=books.id
    WHERE (books.due<=? OR books.due='9999') AND books.opening+COALESCE(balances.movement,0)<0
    ORDER BY books.due,books.id LIMIT 201`).bind(owner,owner,day)
 ]);
 const groups=[['Task',tasks.results],['Dispatch',dispatch.results],['Finance',finance.results],['Cashbook',cashbooks.results]];
 return {headers:['Module','Record','Due Date'],rows:groups.flatMap(([label,rows])=>rows.slice(0,200).map(row=>[label,row.title||'',row.due_date||''])),
  truncated:groups.some(([,rows])=>rows.length>200)};
}

const nexuraWorker = {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;


    if(path==="/api/office-operations"){try{return await nxOfficeAPI(request,env,url);}catch(error){console.error('Office operations failed',error?.name||'Error');return reply({error:"Office operations unavailable"},503);}}
    if(path==="/api/profile"||path==="/api/guest"||path==="/api/guest-office"||path==="/api/feedback-link"||path==="/api/admin/guests"){try{return await nxProfileGuest(request,env,url);}catch{return reply({error:"Service unavailable"},503);}}
    if(path==="/api/office-delegation"){try{return await nxOfficeDelegation(request,env,url);}catch{return reply({error:"Assistant access unavailable"},503);}}
    if(path==="/api/office-assignments"){try{return await nxOfficeAssignments(request,env,url);}catch{return reply({error:"Assignments unavailable"},503);}}
    if(path==="/api/admin/storage"){
     if(request.method!=='GET')return reply({error:'Method not allowed'},405);
     const session=await readSession(request,env.SESSION_SECRET,env.DB);if(!session)return reply({error:'Unauthorized'},401);
     const user=await env.DB.prepare("SELECT role,status FROM users WHERE id=? AND google_sub=?").bind(session.id,session.sub).first();
     if(user?.role!=='super_admin'||user.status!=='active')return reply({error:'Super Admin required'},403);
     await nxPrepareTeam(env.DB);const result=await env.DB.prepare("SELECT 1 AS storage_check").run();
     const bytes=result.meta?.size_after;
     return reply({ok:true,usedBytes:Number.isSafeInteger(bytes)&&bytes>=0?bytes:null,freePlanDatabaseLimitBytes:500000000});
    }
    if(path==="/api/admin/login-transfer"){try{return await nxBeginAdminTransfer(request,env,url);}catch{return reply({error:"Login transfer unavailable"},503);}}
    if(path==="/api/admin/accounts"){try{return await nxManageAccounts(request,env,url);}catch{return reply({error:"Account management unavailable"},503);}}
    if(path==="/api/admin/reset-business"){try{return await nxResetBusiness(request,env,url);}catch{return reply({error:"Reset unavailable; no success confirmed"},503);}}
    if (path === "/api/workspace/staff") {
      return nxStaffWriteAPI(request,env,url);
    }

    if (path === "/api/workspaces" ||
        path === "/api/workspace/records") {
      return nxWorkspaceAPI(request,env,url);
    }


    if(path==="/api/cloud/file"){
      try{return await nxCloudFile(request,env,url);}catch{return reply({error:"Cloud file unavailable"},503);}
    }
    if(path==="/api/cloud/records"){
      try{return await nxRecordCloud(request,env,url);}catch{return reply({error:"Cloud records unavailable"},503);}
    }
    // Existing health check
    if (path === "/api/health") {
      return reply({
        app: "NEXURA",
        status: "ok",
        backend: "active",
        release: "2.1-office.6"
      });
    }

    // Existing D1 database check
    if (path === "/api/db-check") {
      if (!env.DB) {
        return reply({
          status: "error",
          message: "D1 binding missing"
        }, 503);
      }

      try {
        await env.DB.prepare("SELECT 1 AS test").first();

        const office=await env.DB.prepare("SELECT 1 AS ready FROM sqlite_master WHERE type='table' AND name='nx_office_scheduler'").first();
        const tick=office&&await env.DB.prepare("SELECT last_tick FROM nx_office_scheduler WHERE id=1").first();
        return reply({
          status: "ok",
          database: "connected",
          office_schema:office?"ready":"pending",
          scheduler:tick&&tick.last_tick>=Math.floor(Date.now()/1000)-900?"active":"pending"
        });
      } catch {
        return reply({
          status: "error",
          message: "Database check failed"
        }, 500);
      }
    }

    // Start Google OAuth
    if (path === "/api/auth/google/start") {
      if (request.method !== "GET") {
        return reply({
          error: "Method not allowed"
        }, 405);
      }

      if (!authConfigured(env)) {
        return reply({
          error: "Authentication not configured"
        }, 503);
      }

      const state = base64url(
        crypto.getRandomValues(new Uint8Array(32))
      );

      const google = new URL(
        "https://accounts.google.com/o/oauth2/v2/auth"
      );

      google.searchParams.set(
        "client_id",
        env.GOOGLE_CLIENT_ID
      );

      google.searchParams.set(
        "redirect_uri",
        `${url.origin}/api/auth/google/callback`
      );

      google.searchParams.set("response_type", "code");
      google.searchParams.set("scope", "openid email profile");
      google.searchParams.set("state", state);
      google.searchParams.set("prompt", "select_account");

      return redirect(google.toString(), [
        makeCookie(STATE_COOKIE, state, 600),makeCookie(TRANSFER_COOKIE,"",0)
      ]);
    }

    // Google OAuth callback
    if (path === "/api/auth/google/callback") {
      if (request.method !== "GET") {
        return reply({
          error: "Method not allowed"
        }, 405);
      }

      if (!authConfigured(env)) {
        return reply({
          error: "Authentication not configured"
        }, 503);
      }

      const clearState = makeCookie(STATE_COOKIE, "", 0);

      const savedState = getCookie(request, STATE_COOKIE);
      const returnedState = url.searchParams.get("state");
      const code = url.searchParams.get("code");

      if (
        !savedState ||
        savedState !== returnedState ||
        !code
      ) {
        return redirect("/?auth_error=invalid_state", [
          clearState
        ]);
      }

      try {
        const tokenResponse = await fetch(
          "https://oauth2.googleapis.com/token",
          {
            method: "POST",
            headers: {
              "Content-Type": "application/x-www-form-urlencoded"
            },
            body: new URLSearchParams({
              code,
              client_id: env.GOOGLE_CLIENT_ID,
              client_secret: env.GOOGLE_CLIENT_SECRET,
              redirect_uri: `${url.origin}/api/auth/google/callback`,
              grant_type: "authorization_code"
            })
          }
        );

        if (!tokenResponse.ok) {
          return redirect("/?auth_error=token", [
            clearState
          ]);
        }

        const tokens = await tokenResponse.json();

        if (!tokens.id_token) {
          return redirect("/?auth_error=identity", [
            clearState
          ]);
        }

        // Verify Google ID token with Google's validation endpoint.
        const verifyResponse = await fetch(
          "https://oauth2.googleapis.com/tokeninfo?id_token=" +
          encodeURIComponent(tokens.id_token)
        );

        if (!verifyResponse.ok) {
          return redirect("/?auth_error=identity", [
            clearState
          ]);
        }

        const identity = await verifyResponse.json();

        if (
          ![
            "accounts.google.com",
            "https://accounts.google.com"
          ].includes(identity.iss) ||
          identity.aud !== env.GOOGLE_CLIENT_ID ||
          identity.email_verified !== "true" ||
          !identity.sub ||
          !identity.email
        ) {
          return redirect("/?auth_error=identity", [
            clearState
          ]);
        }

        const email = identity.email.toLowerCase();
        if(getCookie(request,TRANSFER_COOKIE)===savedState)return await nxFinishAdminTransfer(request,env,identity,email,savedState);

        let user = await env.DB.prepare(
          `SELECT id, google_sub, email, name, role, status
           FROM users
           WHERE email = ? COLLATE NOCASE`
        ).bind(email).first();

        if (!user) {
          return redirect("/?auth_error=not_invited", [
            clearState
          ]);
        }

        if (
          user.google_sub &&
          user.google_sub !== identity.sub ||
          await nxAccountBlocked(env.DB,user.id)
        ) {
          return redirect("/?auth_error=account_mismatch", [
            clearState
          ]);
        }

        // First verified login activates the pre-created super admin.
        if (
          user.status === "pending" &&
          user.role === "super_admin" &&
          typeof env.SUPER_ADMIN_EMAIL === "string" &&
          email === env.SUPER_ADMIN_EMAIL.trim().toLowerCase()
        ) {
          await env.DB.prepare(
            `UPDATE users
             SET google_sub = ?,
                 name = ?,
                 status = 'active',
                 last_login_at = datetime('now')
             WHERE id = ?
               AND role = 'super_admin'
               AND status = 'pending'
               AND (google_sub IS NULL OR google_sub = ?)`
          ).bind(
            identity.sub,
            identity.name || email,
            user.id,
            identity.sub
          ).run();
        } else if (user.status === "active") {
          await env.DB.prepare(
            `UPDATE users
             SET google_sub = COALESCE(google_sub, ?),
                 last_login_at = datetime('now')
             WHERE id = ?
               AND (google_sub IS NULL OR google_sub = ?)`
          ).bind(
            identity.sub,
            user.id,
            identity.sub
          ).run();
        }

        user = await env.DB.prepare(
          `SELECT id, google_sub, email, name, role, status
           FROM users
           WHERE id = ?`
        ).bind(user.id).first();

        if (
          !user ||
          user.status !== "active" ||
          user.google_sub !== identity.sub
        ) {
          return redirect("/?auth_error=approval_required", [
            clearState
          ]);
        }

        const session = await createSession(
          user,
          env.SESSION_SECRET
        );

        return redirect("/", [
          clearState,
          makeCookie(
            SESSION_COOKIE,
            session,
            SESSION_SECONDS
          )
        ]);
      } catch {
        return redirect("/?auth_error=server", [
          clearState
        ]);
      }
    }

    // Check authenticated user
    if (path === "/api/auth/me") {
      if (request.method !== "GET") {
        return reply({
          error: "Method not allowed"
        }, 405);
      }

      if (!authConfigured(env)) {
        return reply({
          error: "Authentication not configured"
        }, 503);
      }

      try {
        const session = await readSession(request, env.SESSION_SECRET, env.DB);

        if (!session) {
          return reply({
            authenticated: false
          }, 401);
        }

        const user = await env.DB.prepare(
          `SELECT id, google_sub, email, name, role, status
           FROM users
           WHERE id = ?`
        ).bind(session.id).first();

        if (
          !user ||
          user.status !== "active" ||
          user.google_sub !== session.sub
        ) {
          return reply({
            authenticated: false
          }, 401);
        }

        const now=Math.floor(Date.now()/1000);
        const ageRaw=request.headers.get("X-Nexura-Activity-Age");
        const age=ageRaw!==null&&/^[0-9]{1,4}$/.test(ageRaw)?Number(ageRaw):IDLE_SECONDS;
        const renew=request.headers.get("X-Nexura-Active")==="1" && age<IDLE_SECONDS && (session.absoluteExp??now+SESSION_SECONDS)>now && (!session.idleExp||now+IDLE_SECONDS-age>session.idleExp+5||session.exp-now<SESSION_SECONDS-300);
        const headers=renew?{"Set-Cookie":makeCookie(SESSION_COOKIE,await createSession(user,env.SESSION_SECRET,session,age),Math.min(SESSION_SECONDS,(session.absoluteExp??now+SESSION_SECONDS)-now))}:{};
        const team=await nxTeamContext(env.DB,user,true);
        const teamAccess=team&&!team.denied?{staffId:team.root.id,designation:team.root.designation,version:team.link.version,areaId:team.areaId,epoch:team.link.epoch,reportingChannel:nxTeamChannel(team,team.root.id)}:null;
        return reply({
          authenticated: true,
          teamAccess,
          syncVersion:await nxReadSyncVersion(env.DB,user.id,team&&!team.denied?team.link.owner_id:user.id),
          teamDenied: Boolean(team?.denied||(!team&&['admin','manager','staff'].includes(user.role))),
          generation: await nxGeneration(env.DB,user.id),
          user: {
            id: user.id,
            email: user.email,
            name: user.name,
            role: user.role
          }
        },200,headers);
      } catch {
        return reply({
          error: "Authentication check failed"
        }, 500);
      }
    }

    // Logout
    if (path === "/api/auth/logout") {
      if (request.method !== "POST") {
        return reply({
          error: "Method not allowed"
        }, 405);
      }

      if (request.headers.get("Origin") !== url.origin) {
        return reply({ error: "Invalid origin" }, 403);
      }

      const clearSession = makeCookie(
        SESSION_COOKIE,
        "",
        0
      );

      if (!env.DB || !env.SESSION_SECRET) {
        return reply(
          {error:"Session revocation unavailable"},
          503,
          {"Set-Cookie":clearSession}
        );
      }

      try {
        const session = await readSession(
          request, env.SESSION_SECRET, env.DB
        );

        if (session?.jti) {
          await env.DB.prepare(
            `INSERT INTO nx_session_revocations
             (token_id,user_id,expires_at)
             VALUES (?,?,?)
             ON CONFLICT(token_id) DO NOTHING`
          ).bind(
            session.jti,
            session.id,
            session.absoluteExp || session.exp
          ).run();
        }
      } catch {
        return reply(
          {error:"Session revocation unavailable"},
          503,
          {"Set-Cookie":clearSession}
        );
      }

      return reply(
        {ok:true},
        200,
        {"Set-Cookie":clearSession}
      );
    }
// NEXURA Tasks API - authenticated D1 storage.

    if (path === "/api/tasks/v2") {
      return nxTaskSyncAPI(request,env,url);
    }

    if (path === "/api/tasks") {
      if (!["GET", "POST", "PUT"].includes(request.method))
         {
        return reply({ error: "Method not allowed" }, 405);
      }

      if (!env.DB || !env.SESSION_SECRET) {
        return reply({ error: "Service unavailable" }, 503);
      }

      const session = await readSession(request, env.SESSION_SECRET, env.DB);

      if (!session?.id || !session?.sub) {
        return reply({ error: "Unauthorized" }, 401);
      }

      const user = await env.DB.prepare(
        `SELECT id, role, status
         FROM users
         WHERE id = ? AND google_sub = ?`
      ).bind(session.id, session.sub).first();

      if (
        !user ||
        user.status !== "active" ||
        !["super_admin", "admin", "manager", "staff", "viewer"]
          .includes(user.role)
      ) {
        return reply({ error: "Access denied" }, 403);
      }

      if(user.role!=='super_admin'&&user.role!=='viewer')return reply({error:"Use the scoped task API"},403);
      // Read tasks belonging to the authenticated user.
      if (request.method === "GET") {
        const result = await env.DB.prepare(
          `SELECT id, title, description, status,
           due_date, created_at, updated_at, task_data
           FROM tasks
           WHERE owner_id = ?
           ORDER BY created_at DESC
           LIMIT 500`
        ).bind(user.id).all();

        return reply({
          ok: true,
          tasks: result.results
        });
      }

      // Viewers cannot create tasks.
      if (user.role === "viewer") {
        return reply({ error: "Read-only access" }, 403);
      }

      // Only accept requests from the same website.
      if (request.headers.get("Origin") !== url.origin) {
        return reply({ error: "Invalid origin" }, 403);
      }

      // NEXURA Stage 14: legacy writes disabled
      return reply({
        error: "Revision-aware task API required"
      }, 409);
    }
    // Reject unknown API routes.
    if (path.startsWith("/api/")) {
      return reply({
        error: "Not found"
      }, 404);
    }

    // Serve the existing NEXURA website.
    // Protect the NEXURA website with a verified session.
if(request.method==="GET"&&(/^\/feedback\/[a-f0-9-]{36}$/i.test(path)||path==="/guest.html")){const page=await env.ASSETS.fetch(new Request(new URL("/guest.html",url.origin),{method:"GET"}));return new Response(await page.text(),{status:page.status,headers:{"Content-Type":"text/html; charset=UTF-8","Cache-Control":"no-store"}});}
const session = await readSession(request, env.SESSION_SECRET, env.DB);

if (!session || !session.id || !session.sub) {
  // Allow only the login page and its required assets.
  const publicFiles = new Set([
    "/local-login-trial.js","/guest.html","/guest.js","/brand-mark.svg"
  ]);

  if (publicFiles.has(path)) {
    return env.ASSETS.fetch(request);
  }

  if (path === "/" || path === "/index.html") {const page=await env.ASSETS.fetch(new Request(new URL("/guest.html",url.origin),{method:"GET"}));return new Response((await page.text()).replace("TURNSTILE_SITE_KEY",String(env.TURNSTILE_SITE_KEY||"").replace(/[^A-Za-z0-9_-]/g,"")),{headers:{"Content-Type":"text/html; charset=UTF-8","Cache-Control":"no-store"}});}

  return new Response("Authentication required", {
    status: 401
  });
}

// Verify the user against the live D1 database.
if (!env.DB) {
  return new Response("Database unavailable", { status: 503 });
}

let verifiedUser;

try {
  verifiedUser = await env.DB.prepare(
    `SELECT id, google_sub, role, status
     FROM users
     WHERE id = ? AND google_sub = ?
     LIMIT 1`
  )
    .bind(session.id, session.sub)
    .first();
} catch {
  return new Response("Database verification failed", { status: 503 });
}

// Only active users with approved roles may access NEXURA.
if (
  !verifiedUser ||
  verifiedUser.status !== "active" ||
  !["super_admin", "admin", "manager", "staff", "viewer"].includes(
    verifiedUser.role
  )
) {
  return new Response("Access denied", { status: 403 });
}


// NEXURA Frontend Stage 12
if (request.method === "GET" &&
    (path === "/" || path === "/index.html")) {

  const accountId = verifiedUser.id;

  if (typeof accountId !== "string" ||
      !accountId || accountId.length > 256) {
    return reply({error:"Invalid account"},503);
  }

  const headers = new Headers(request.headers);

  for (const key of [
    "If-None-Match","If-Modified-Since",
    "If-Match","If-Unmodified-Since",
    "If-Range","Range"
  ]) {
    headers.delete(key);
  }

  const asset = await env.ASSETS.fetch(
    new Request(request,{headers})
  );

  if (asset.status !== 200) return asset;

  if (!(asset.headers.get("Content-Type") || "")
      .includes("text/html"))
    return reply({error:"Workspace unavailable"},503);

  const page = await asset.text();

  const marker = "<!-- NEXURA_ACCOUNT_CONTEXT -->";

  if (page.split(marker).length !== 2)
    return reply({error:"Account context missing"},503);

  const generation=await nxGeneration(env.DB,accountId);
  const team=await nxTeamContext(env.DB,verifiedUser,true);
  const teamMode=['admin','manager','staff'].includes(verifiedUser.role);
  const teamVersion=team&&!team.denied?team.link.version:'unlinked';
  const meta = '<meta name="nx-account-id" content="' +
    encodeURIComponent(accountId) + '"><meta name="nx-generation" content="'+generation+'"><meta name="nx-team-scope" content="'+(teamMode?encodeURIComponent(teamVersion):'')+'">';

  const output = new Headers(asset.headers);

  for (const key of [
    "Content-Length","Content-Encoding",
    "ETag","Last-Modified","Accept-Ranges"
  ]) {
    output.delete(key);
  }

  output.set("Cache-Control","no-store");

  return new Response(page.replace(marker,meta),{
    status:200,
    headers:output
  });
}

return env.ASSETS.fetch(request);

}
};

// NEXURA Security Patch 01
export default {
  async scheduled(controller,env){await nxOfficeScheduled(env,controller.scheduledTime);},
  async fetch(request, env, ctx) {
    const response = await nexuraWorker.fetch(request, env, ctx);
    const headers = new Headers(response.headers);

    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("X-Frame-Options", "DENY");
    headers.set("Referrer-Policy", "no-referrer");
    if (!headers.has("Content-Security-Policy")) {
      headers.set(
        "Content-Security-Policy",
        "frame-ancestors 'none'"
      );
    }

    if ((headers.get("Content-Type") || "")
        .includes("text/html")) {
      headers.set("Cache-Control", "no-store");
    }

    return new Response(response.body, {
      status: response.status,
      statusText: response.statusText,
      headers
    });
  }
};

async function nxProfileGuest(request,env,url){
 const method=request.method, path=url.pathname;
 if(!env.DB)return reply({error:"Database unavailable"},503);
 if(method!=="GET"&&request.headers.get("Origin")!==url.origin)return reply({error:"Invalid origin"},403);
 async function payload(){const raw=await request.text();if(raw.length>12000)throw Error("Too large");return JSON.parse(raw);}
 const str=(v,n)=>typeof v==="string"?v.trim().slice(0,n):"";
 const phone=v=>/^\+[1-9]\d{6,14}$/.test(v);
 async function officeFor(slug){
  if(slug){if(!/^[a-f0-9-]{36}$/i.test(slug))return null;return env.DB.prepare("SELECT u.id AS owner_id, p.office FROM nx_feedback_links l JOIN users u ON u.id=l.owner_id LEFT JOIN nx_user_profile p ON p.owner_id=u.id WHERE l.slug=? AND u.status='active' AND u.role<>'viewer'").bind(slug).first();}
  return env.DB.prepare("SELECT u.id AS owner_id,p.office FROM users u LEFT JOIN nx_user_profile p ON p.owner_id=u.id WHERE u.role='super_admin' AND u.status='active' ORDER BY u.id LIMIT 1").first();
 }
 if(path==="/api/guest-office"){if(method!=="GET")return reply({error:"Method not allowed"},405);const office=await officeFor(url.searchParams.get("office")||"");return office?reply({ok:true,office:office.office||"Office Services"}):reply({error:"Feedback page unavailable"},404);}
 if(path==="/api/guest"){
  if(method!=="POST")return reply({error:"Method not allowed"},405);
  const p=await payload(),id=str(p.id,80),name=str(p.name,160),number=str(p.phone,20),expect=str(p.expect,100);
  if(!/^[a-f0-9-]{36}$/i.test(id)||!name||!phone(number)||!expect||p.consent!==true||p.website)return reply({error:"Invalid submission"},400);
  const recipient=await officeFor(str(p.office,80));if(!recipient)return reply({error:"Feedback page unavailable"},404);
  const hour=Math.floor(Date.now()/3600000),ip=request.headers.get("CF-Connecting-IP")||"unknown";
  const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",new TextEncoder().encode(ip+":"+hour+":"+env.SESSION_SECRET))),x=>x.toString(16).padStart(2,"0")).join("");
  const rate=await env.DB.prepare("INSERT INTO nx_guest_rate(bucket,hits,expires) VALUES(?,1,?) ON CONFLICT(bucket) DO UPDATE SET hits=hits+1 RETURNING hits").bind(hash,hour+2).first();
  if(rate.hits>10)return reply({error:"Please try later"},429);
  await env.DB.prepare("DELETE FROM nx_guest_rate WHERE expires<?").bind(hour).run();
  const data={id,name,phone:number,guardian:str(p.guardian,160),address:str(p.address,600),expect,note:str(p.note,2000),consent:true};
  const saved=await env.DB.prepare("INSERT INTO nx_guest_inbox(id,data_json,owner_id) VALUES(?,?,?) ON CONFLICT(id) DO NOTHING").bind(id,JSON.stringify(data),recipient.owner_id).run();
  if(saved.meta?.changes!==1){const prior=await env.DB.prepare("SELECT data_json FROM nx_guest_inbox WHERE id=? AND owner_id=?").bind(id,recipient.owner_id).first();if(!prior||prior.data_json!==JSON.stringify(data))return reply({error:"Submission ID conflict"},409);}
  return reply({ok:true});
 }
 const session=await readSession(request,env.SESSION_SECRET,env.DB);
 if(!session?.id)return reply({error:"Unauthorized"},401);
 const user=await env.DB.prepare("SELECT id,role,status FROM users WHERE id=? AND google_sub=?").bind(session.id,session.sub).first();
 if(!user||user.status!=="active")return reply({error:"Access denied"},403);
 if(path==="/api/feedback-link"){
  if(method!=="POST"||user.role==="viewer")return reply({error:"Access denied"},403);
  await env.DB.prepare("INSERT INTO nx_feedback_links(owner_id,slug) VALUES(?,?) ON CONFLICT(owner_id) DO NOTHING").bind(user.id,crypto.randomUUID()).run();
  const link=await env.DB.prepare("SELECT slug FROM nx_feedback_links WHERE owner_id=?").bind(user.id).first();
  return reply({ok:true,path:"/feedback/"+link.slug});
 }
 if(path==="/api/profile"){
  const current=await env.DB.prepare("SELECT phone,office,revision FROM nx_user_profile WHERE owner_id=?").bind(user.id).first();
  if(method==="GET")return reply({ok:true,profile:current||{phone:"",office:"",revision:0}});
  if(method!=="POST")return reply({error:"Method not allowed"},405);
  const p=await payload(),number=str(p.phone,20),office=str(p.office,200);
  if((number&&!phone(number))||!Number.isInteger(p.revision)||p.revision<0)return reply({error:"Invalid profile"},400);
  const result=p.revision===0?await env.DB.prepare("INSERT INTO nx_user_profile(owner_id,phone,office) VALUES(?,?,?) ON CONFLICT DO NOTHING").bind(user.id,number,office).run():await env.DB.prepare("UPDATE nx_user_profile SET phone=?,office=?,revision=revision+1 WHERE owner_id=? AND revision=?").bind(number,office,user.id,p.revision).run();
  if(result.meta?.changes!==1)return reply({error:"Profile conflict"},409);
  return reply({ok:true,profile:{phone:number,office,revision:p.revision+1}});
 }
 if(user.role==="viewer")return reply({error:"Access denied"},403);
 if(method==="GET"){const result=await env.DB.prepare("SELECT id,data_json,status,revision,created_at FROM nx_guest_inbox WHERE status<>'Deleted' AND (owner_id=? OR (owner_id IS NULL AND ?='super_admin')) ORDER BY created_at DESC LIMIT 500").bind(user.id,user.role).all();return reply({ok:true,records:result.results});}
 if(method!=="POST")return reply({error:"Method not allowed"},405);
 const p=await payload();const current=await env.DB.prepare("SELECT data_json,revision FROM nx_guest_inbox WHERE id=? AND status<>'Deleted' AND (owner_id=? OR (owner_id IS NULL AND ?='super_admin'))").bind(str(p.id,80),user.id,user.role).first();
 if(!current||current.revision!==p.revision)return reply({error:"Record conflict"},409);
 if(!["New","Assigned","In Progress","Resolved","Deleted"].includes(p.status))return reply({error:"Invalid status"},400);
 const old=JSON.parse(current.data_json),data={...old,name:str(p.name,160)||old.name,guardian:str(p.guardian,160),phone:str(p.phone,20)||old.phone,address:str(p.address,600),expect:str(p.expect,100)||old.expect,note:str(p.note,2000),staff:str(p.staff,100),customer:str(p.customer,100)};
 if(!phone(data.phone))return reply({error:"Invalid phone"},400);
 const result=await env.DB.prepare("UPDATE nx_guest_inbox SET data_json=?,status=?,revision=revision+1 WHERE id=? AND revision=? AND (owner_id=? OR (owner_id IS NULL AND ?='super_admin'))").bind(JSON.stringify(data),p.status,p.id,p.revision,user.id,user.role).run();
 return result.meta?.changes===1?reply({ok:true}):reply({error:"Record conflict"},409);
}
