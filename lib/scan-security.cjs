'use strict';
const crypto=require('node:crypto');
const COOKIE='wfcs_scan_session';
const LIFE=12*60*60*1000;
function hash(s){return crypto.createHash('sha256').update(String(s),'utf8').digest()}
function equals(a,b){return crypto.timingSafeEqual(hash(a),hash(b))}
function mac(text){return crypto.createHmac('sha256',process.env.WFCS_SCAN_SESSION_SECRET||'NO_CONFIG').update(text).digest('hex')}
function configured(){return Boolean(process.env.WFCS_SCAN_PASSWORD&&process.env.WFCS_SCAN_SESSION_SECRET&&process.env.WFCS_SCAN_SESSION_SECRET.length>=32)}
function mint(){if(!configured())throw Error('Staff access not configured');const body='v1.'+String(Date.now()+LIFE);return body+'.'+mac(body)}
function valid(req){if(!configured())return false;const cookie=String(req.headers.cookie||'').split(';').map(s=>s.trim()).find(s=>s.startsWith(COOKIE+'='));if(!cookie)return false;let v;try{v=decodeURIComponent(cookie.slice(COOKIE.length+1))}catch{return false}const m=/^(v1\.\d{13})\.([a-f0-9]{64})$/.exec(v);if(!m)return false;const expiration=Number(m[1].slice(3));if(!Number.isFinite(expiration)||expiration<Date.now()||expiration>Date.now()+LIFE)return false;return equals(m[2],mac(m[1]))}
function cookie(value,age){return COOKIE+'='+value+'; HttpOnly; Secure; SameSite=Strict; Path=/api/; Max-Age='+age}
function headers(res){res.setHeader('Cache-Control','private, no-store, max-age=0');res.setHeader('Content-Type','application/json; charset=utf-8');res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('X-Robots-Tag','noindex, nofollow')}
function send(res,status,body){res.status(status).json(body)}
module.exports={configured,mint,valid,cookie,equals,headers,send};
