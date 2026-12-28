import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { readFile } from 'node:fs/promises';

if (!globalThis.crypto) Object.defineProperty(globalThis, 'crypto', {value:webcrypto});
const source = await readFile(new URL('../worker.js', import.meta.url), 'utf8');
const {default:worker} = await import('data:text/javascript;base64,' + Buffer.from(source).toString('base64'));
const origin = 'https://example.test';
const secret = 'synthetic-test-secret-not-for-production';
const user = {id:'test-user',google_sub:'test-sub',role:'admin',status:'active',email:'test@example.test',name:'Test'};
const revoked = new Set();
const env = {GOOGLE_CLIENT_ID:'test-client',GOOGLE_CLIENT_SECRET:'test-google-secret',SESSION_SECRET:secret,DB:{prepare(sql){return {async first(){if(sql.includes('sqlite_master'))return null;throw Error('Unexpected query: '+sql);},bind(...args){return {
async first(){if(sql.includes('nx_session_revocations')) return revoked.has(args[0])?{token_id:args[0]}:null;
if(sql.includes('nx_account_access')) return null;
if(sql.includes('FROM users')) return user;
if(sql.includes('nx_business_reset')) return {generation:0};
throw Error('Unexpected query: '+sql);},
async run(){if(sql.includes('INSERT INTO nx_session_revocations')) {revoked.add(args[0]);return {meta:{changes:1}};}throw Error('Unexpected write');}
};}};}}};
async function token(payload) {
 const body=Buffer.from(JSON.stringify(payload)).toString('base64url');
 const key=await crypto.subtle.importKey('raw',new TextEncoder().encode(secret),{name:'HMAC',hash:'SHA-256'},false,['sign']);
 const sig=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(body));
 return body+'.'+Buffer.from(sig).toString('base64url');
}
async function session(overrides={}){return token({id:user.id,sub:user.google_sub,ver:2,jti:crypto.randomUUID(),exp:Math.floor(Date.now()/1000)+600,...overrides});}
function request(path,{cookie,method='GET',requestOrigin,activityAge}={}) {
 const headers=new Headers();
 if(cookie) headers.set('Cookie','nx_session='+cookie);
 if(requestOrigin) headers.set('Origin',requestOrigin);
 if(activityAge!==undefined){headers.set('X-Nexura-Active','1');headers.set('X-Nexura-Activity-Age',String(activityAge));}
 return worker.fetch(new Request(origin+path,{method,headers}),env);
}
test('unauthenticated task access denied',async()=>{assert.equal((await request('/api/tasks/v2')).status,401);});
test('logout requires POST and same origin',async()=>{assert.equal((await request('/api/auth/logout')).status,405);assert.equal((await request('/api/auth/logout',{method:'POST',requestOrigin:'https://other.example'})).status,403);});
test('logout clears cookie and rejects replay of revoked session',async()=>{
 const cookie=await session();
 const logout=await request('/api/auth/logout',{cookie,method:'POST',requestOrigin:origin});
 assert.equal(logout.status,200);
 assert.match(logout.headers.get('Set-Cookie'),/Max-Age=0/);
 assert.equal((await request('/api/tasks/v2',{cookie})).status,401);
});
test('expired and legacy session tokens are rejected',async()=>{
 for(const cookie of [await session({exp:1}),await session({ver:1})]) assert.equal((await request('/api/tasks/v2',{cookie})).status,401);
});
test('security headers and no-store on health response',async()=>{
 const response=await request('/api/health');
 assert.equal(response.status,200);
 assert.equal(response.headers.get('X-Frame-Options'),'DENY');
 assert.equal(response.headers.get('Cache-Control'),'no-store');
});

test('authenticated session verification and two hour idle renewal',async()=>{const now=Math.floor(Date.now()/1000);const cookie=await session({exp:now+3600,absoluteExp:now+86400,idleExp:now+60});const response=await request('/api/auth/me',{cookie,activityAge:5});assert.equal(response.status,200);const data=await response.json();assert.equal(data.authenticated,true);assert.equal(data.generation,0);const renewed=response.headers.get('Set-Cookie').split(';')[0].slice('nx_session='.length);const payload=JSON.parse(Buffer.from(renewed.split('.')[0],'base64url').toString());assert.ok(payload.idleExp>=now+7190&&payload.idleExp<=now+7200);const expired=await session({idleExp:now-1});assert.equal((await request('/api/auth/me',{cookie:expired})).status,401);});
test('frontend single node selector is never used as a collection',async()=>{const app=await readFile(new URL('../public/app.js',import.meta.url),'utf8');assert.doesNotMatch(app,/(?<!\$)\$\((['"])[^;\n]*?\1\)\.forEach/);});

test('account management rejects unauthenticated and non-super-admin access',async()=>{assert.equal((await request('/api/admin/accounts')).status,401);assert.equal((await request('/api/admin/accounts',{cookie:await session()})).status,403);});
