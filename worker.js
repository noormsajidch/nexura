const encoder = new TextEncoder();

const ADMIN_EMAIL = "noormsajid.ch@gmail.com";
const SESSION_COOKIE = "nx_session";
const STATE_COOKIE = "nx_oauth_state";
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
     LIMIT 1`
  ).bind(payload.jti, now).first();

  if (revoked || await nxAccountBlocked(db,payload.id,now)) return null;

  return payload;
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
        !["super_admin","admin"].includes(user.role))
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
      AND u.role IN ('super_admin','admin')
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

    if (method === "GET") {
      const after = url.searchParams.get("after") || "";

      if (after && !validId(after))
        return reply({error:"Invalid cursor"},400);

      const result = await env.DB.prepare(`
        SELECT id,title,description,status,
          due_date,created_at,updated_at,
          task_data,revision
        FROM tasks
        WHERE owner_id=? AND id>?
        ORDER BY id LIMIT 101
      `).bind(user.id,after).all();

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

    const rawTask = JSON.stringify(task);

    if (new TextEncoder().encode(rawTask).length > 12000)
      return reply({error:"Task data too large"},413);

    const permission = `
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
        input.id,user.id,task.title.trim(),
        task.note || "",task.status,due,rawTask,
        user.id,session.sub,user.id,nxGenerationHeader(request)
      ).run();

    } else {
      result = await env.DB.prepare(`
        UPDATE tasks SET
          title=?,description=?,status=?,
          due_date=?,task_data=?,
          updated_at=CURRENT_TIMESTAMP
        WHERE id=? AND owner_id=? AND revision=?
        AND ${permission}
      `).bind(
        task.title.trim(),task.note || "",
        task.status,due,rawTask,
        input.id,user.id,revision,
        user.id,session.sub,user.id,nxGenerationHeader(request)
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


/* Account-scoped record synchronization. Existing workspace tables remain untouched. */
async function nxRecordCloud(request,env,url){
 const session=await readSession(request,env.SESSION_SECRET,env.DB);
 if(!session?.id||!session?.sub)return reply({error:"Unauthorized"},401);
 const user=await env.DB.prepare("SELECT id,role,status FROM users WHERE id=? AND google_sub=?").bind(session.id,session.sub).first();
 if(!user||user.status!=="active"||!["super_admin","admin","manager","staff"].includes(user.role))return reply({error:"Access denied"},403);
 if(request.headers.get("X-Nexura-User")!==String(user.id))return reply({error:"Account mismatch"},403);
 const collection=url.searchParams.get("collection");
 const allowed=["staff","customers","policies","criteria","targets","cashbooks","transactions","files","movements","renewals","events","attachments","performanceEntries","dispatches","customLists","customRows","taskOccurrences","workflowLinks"];
 const valid=v=>typeof v==="string"&&/^[A-Za-z0-9_-]{1,100}$/.test(v)&&!["constructor","prototype","__proto__"].includes(v);
 if(!allowed.includes(collection))return reply({error:"Invalid collection"},400);
 const table=["taskOccurrences","workflowLinks"].includes(collection)?"nx_workflow_records":"nx_account_records";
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
 const identifier=({staff:'nationalId',customers:'nationalId',policies:'number',files:'number'})[collection];
 const normalize=value=>String(value??'').trim().toLowerCase().replace(/[ -]/g,'');
 const normalized=record.deletedAt||!identifier?'':normalize(record[identifier]);
 const identifierExpr=identifier?"lower(replace(replace(trim(CAST(json_extract(data_json,'$."+identifier+"') AS TEXT)),'-',''),' ',''))":'';
 const duplicate=normalized?` AND NOT EXISTS (SELECT 1 FROM nx_account_records AS other
  WHERE other.owner_id=? AND other.collection=? AND other.record_id<>?
   AND json_extract(other.data_json,'$.deletedAt') IS NULL AND ${identifierExpr}=?)`:'';
 const duplicateArgs=duplicate?[user.id,collection,record.id,normalized]:[];
 const result=revision===0?
  await env.DB.prepare(`INSERT INTO ${table}(owner_id,collection,record_id,data_json,revision)
   SELECT ?,?,?,?,1 WHERE COALESCE((SELECT generation FROM nx_business_reset WHERE owner_id=?),0)=?${duplicate}
   ON CONFLICT DO NOTHING`).bind(user.id,collection,record.id,data,user.id,nxGenerationHeader(request),...duplicateArgs).run():
  await env.DB.prepare(`UPDATE ${table} SET data_json=?,revision=revision+1
   WHERE owner_id=? AND collection=? AND record_id=? AND revision=?
   AND COALESCE((SELECT generation FROM nx_business_reset WHERE owner_id=?),0)=?
   AND (collection<>'transactions' OR json_extract(data_json,'$.officeSettlement') IS NULL)
   AND (collection NOT IN ('files','customLists','customRows','dispatches') OR json_extract(data_json,'$.deletedAt') IS NULL OR json_extract(?,'$.deletedAt') IS NOT NULL)
   ${duplicate?`AND (${identifierExpr}=? OR (1=1${duplicate}))`:''}`)
    .bind(data,user.id,collection,record.id,revision,user.id,nxGenerationHeader(request),data,...(duplicate?[normalized,...duplicateArgs]:[])).run();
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


/* Immutable private attachment chunks in D1; no public bucket or new binding needed. */
async function nxCloudFile(request,env,url){
 const session=await readSession(request,env.SESSION_SECRET,env.DB);
 if(!session?.id||!session?.sub)return reply({error:"Unauthorized"},401);
 const user=await env.DB.prepare("SELECT id,role,status FROM users WHERE id=? AND google_sub=?").bind(session.id,session.sub).first();
 if(!user||user.status!=="active"||!["super_admin","admin","manager","staff"].includes(user.role)||request.headers.get("X-Nexura-User")!==String(user.id))return reply({error:"Access denied"},403);
 if(request.method!=="GET"&&nxGenerationHeader(request)!==await nxGeneration(env.DB,user.id))return reply({error:"Workspace changed; reload"},409);
 const id=url.searchParams.get("id")||"";
 if(!/^[A-Za-z0-9_-]{8,100}$/.test(id))return reply({error:"Invalid ID"},400);
 const max=50*1024*1024, chunkSize=256*1024;
 const meta=await env.DB.prepare("SELECT name,mime,size,digest,complete FROM nx_cloud_files WHERE owner_id=? AND file_id=?").bind(user.id,id).first();
 if(request.method==="GET"){
  if(!meta?.complete)return reply({error:"File unavailable"},404);
  const part=url.searchParams.get("part");
  if(part===null)return reply({ok:true,name:meta.name,mime:meta.mime,size:meta.size,digest:meta.digest});
  if(!/^\d{1,3}$/.test(part)||Number(part)>=Math.ceil(meta.size/chunkSize))return reply({error:"Invalid part"},400);
  const row=await env.DB.prepare("SELECT bytes FROM nx_cloud_file_parts WHERE owner_id=? AND file_id=? AND part=?").bind(user.id,id,Number(part)).first();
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
 const statements=[env.DB.prepare(`UPDATE nx_business_reset SET generation=generation+1,challenge=NULL,session_id=NULL,ready_at=NULL,expires_at=NULL,execution_id=? WHERE owner_id=? AND generation=? AND challenge=? AND session_id=? AND ready_at<=? AND expires_at>=? AND NOT EXISTS(SELECT 1 FROM nx_workspaces w JOIN nx_workspace_members m ON m.workspace_id=w.id WHERE w.created_by=? AND m.user_id<>?) AND EXISTS(SELECT 1 FROM users WHERE id=? AND role='super_admin' AND status='active')`).bind(execution,user.id,generation,input.challenge,session.jti,now,now,user.id,user.id,user.id)];
 for(const table of ["nx_cloud_file_parts","nx_cloud_files","nx_account_records","nx_workflow_records","tasks"])statements.push(env.DB.prepare(`DELETE FROM ${table} WHERE owner_id=? AND ${guard}`).bind(user.id,user.id,execution));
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
 if(request.method==="GET"){
  const rows=await env.DB.prepare("SELECT u.id,u.email,u.name,u.role,u.status,a.office_role,a.archived,a.blocked,a.block_at FROM users u LEFT JOIN nx_account_access a ON a.user_id=u.id ORDER BY u.email LIMIT 501").all();
  return reply({ok:true,users:rows.results.slice(0,500),truncated:rows.results.length>500});
 }
 if(request.method!=="POST"||request.headers.get("Origin")!==url.origin)return reply({error:"Access denied"},403);
 const raw=await request.text();if(raw.length>4096)return reply({error:"Request too large"},413);
 let p;try{p=JSON.parse(raw)}catch{return reply({error:"Invalid JSON"},400);}
 const roles=["admin","manager","staff","viewer"];
 if(p?.action==="invite"){
  const email=String(p.email||"").trim().toLowerCase();
  if(email.length>254||!(/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))||!roles.includes(p.role))return reply({error:"Invalid email or role"},400);
  const existing=await env.DB.prepare("SELECT id FROM users WHERE email=? COLLATE NOCASE").bind(email).first();
  if(existing)return reply({error:"Account already exists"},409);
  const result=await env.DB.prepare("INSERT INTO users(id,email,name,role,status) SELECT ?,?,?,?,'active' WHERE EXISTS(SELECT 1 FROM users WHERE id=? AND google_sub=? AND role='super_admin' AND status='active')").bind(crypto.randomUUID(),email,email,p.role,session.id,session.sub).run();
  return result.meta?.changes===1?reply({ok:true}):reply({error:"Access changed"},403);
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
 if(p?.action==="role"&&roles.includes(p.role)&&typeof p.id==="string"&&p.id!==session.id){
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
        makeCookie(STATE_COOKIE, state, 600)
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
          email === ADMIN_EMAIL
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
        return reply({
          authenticated: true,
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
  const meta = '<meta name="nx-account-id" content="' +
    encodeURIComponent(accountId) + '"><meta name="nx-generation" content="'+generation+'">';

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
