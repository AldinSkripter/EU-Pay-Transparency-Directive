// Local Flutter Web preview. Uses the real web API, never a mobile bearer token.
import express from 'express';
import https from 'node:https';
import path from 'node:path';
import {readFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';

const root=path.resolve(process.argv[2] || '../Equitensa-Flutter-App/build/web');
const index=readFileSync(path.join(root,'index.html'),'utf8');
const port=31971, host='127.0.0.1:'+port, origin='http://'+host;
const live='https://equitensa.de';
const app=express();
const cookie='eqpreview_'+randomBytes(8).toString('hex');
const sessions=new Map();
app.disable('x-powered-by');
app.use((req,res,next)=>{
  res.set({'Cache-Control':'no-store','X-Frame-Options':'DENY','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'});
  if(req.get('host')!==host || (req.get('origin') && req.get('origin')!==origin))return res.sendStatus(403);
  next();
});
app.use('/api',(req,res)=>{
  if(req.get('sec-fetch-site')!=='same-origin'||req.get('sec-fetch-dest')!=='empty'||
     (req.method!=='GET'&&req.get('origin')!==origin))return res.sendStatus(403);
  const url=new URL(req.originalUrl,origin);
  if(url.origin!==origin||!url.pathname.startsWith('/api/')||/^\/api\/(admin|owner|mobile|v1)(\/|$)/i.test(url.pathname))return res.sendStatus(403);
  const id=req.get('cookie')?.split(/;\s*/).find(x=>x.startsWith(cookie+'='))?.split('=')[1];
  const session=sessions.get(id);
  const headers={origin:live};
  for(const name of ['accept','content-type','content-length'])if(req.get(name))headers[name]=req.get(name);
  if(session?.until>Date.now())headers.cookie=session.cookie;
  const upstream=https.request(live+url.pathname+url.search,{method:req.method,headers,timeout:90000},reply=>{
    for(const entry of reply.headers['set-cookie']||[]){
      if(!entry.startsWith('equitensa_session='))continue;
      sessions.delete(id);
      const value=entry.split(';')[0];
      if(/^equitensa_session=[0-9a-f]{64}$/.test(value)){
        const key=randomBytes(32).toString('hex');
        sessions.set(key,{cookie:value,until:Date.now()+8*3600000});
        res.cookie(cookie,key,{httpOnly:true,sameSite:'strict',path:'/api'});
      }else res.clearCookie(cookie,{path:'/api'});
    }
    for(const name of ['content-type','content-disposition','retry-after'])if(reply.headers[name])res.set(name,reply.headers[name]);
    res.status(reply.statusCode);
    reply.pipe(res);
  });
  upstream.on('timeout',()=>upstream.destroy());
  upstream.on('error',()=>res.headersSent?res.destroy():res.status(502).json({error:'OFFLINE'}));
  req.on('aborted',()=>upstream.destroy());
  req.pipe(upstream);
});
setInterval(()=>{for(const [id,s] of sessions)if(s.until<=Date.now())sessions.delete(id);},60000).unref();
app.get('/phone',(_,res)=>res.type('html').send(`<!doctype html>
<html lang="de"><meta charset="utf-8"><title>Equitensa · Flutter PC</title>
<style>
body{margin:0;background:#f1f0fa;color:#252046;font:15px system-ui;display:grid;place-items:center;align-content:center;gap:12px;min-height:100dvh}
header,footer{width:min(94vw,420px);display:flex;align-items:center;justify-content:space-between}
b{color:#5233bd}strong{background:#ffead9;color:#903600;padding:5px 10px;border-radius:20px;font-size:12px}
iframe{background:#111218;width:min(95vw,412px);height:min(880px,calc(100dvh - 130px));border:5px solid #252046;border-radius:26px;box-shadow:0 12px 36px #27204926}
footer{font-size:13px}a{color:#5233bd}
</style>
<header><b>Equitensa · Flutter Web</b><strong>LIVE · equitensa.de</strong></header>
<iframe src="/" title="Flutter"></iframe>
<footer>Änderungen werden live gespeichert.<a href="/">Vollbild</a></footer></html>`));
app.get('/',(_,res)=>res.set('X-Frame-Options','SAMEORIGIN').type('html').send(index.replace('<title>Equitensa</title>','<title>Flutter PC · LIVE · equitensa.de</title>')));
app.use(express.static(root,{index:false,redirect:false}));
app.listen(port,'127.0.0.1',()=>console.log('Flutter Web · LIVE · '+origin));
