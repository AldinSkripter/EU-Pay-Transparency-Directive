import express from 'express';
import { rateLimit } from 'express-rate-limit';
import { randomBytes, createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { hashToken, sessionToken } from './auth.js';
import { mobileDevices } from './mobile-devices.js';
import { mobileRoutes } from './mobile-routes.js';

const client = 'equitensa-flutter';
const callback = 'eu.equitensa.equitensa:/oauth2redirect';
const opaque = value => typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/.test(value);
const valid = q => q?.client_id === client && q.redirect_uri === callback &&
  q.response_type === 'code' && q.code_challenge_method === 'S256' && opaque(q.code_challenge) &&
  typeof q.state === 'string' && /^[a-zA-Z0-9._~-]{22,256}$/.test(q.state);
const binding = challenge => hashToken(['mobile',client,callback,challenge].join('|'));
const patterns = mobileRoutes.map(route => new RegExp('^'+route.replaceAll('.','\\.').replace(/:\w+/g,'[a-zA-Z0-9_-][a-zA-Z0-9_.-]*')+'$'));
const browser = req => req.get('origin') || req.get('cookie') || req.get('sec-fetch-site');
const noStore = (req,res,next) => { res.set('Cache-Control','no-store'); next(); };

export function mobileApi(app,store) {
  const devices = mobileDevices(store);
  app.use('/oauth',noStore,rateLimit({windowMs:60000,limit:40}));
  app.get('/oauth/payment-return',(req,res)=>{
    res.set('Content-Security-Policy',"default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
    res.type('html').send('<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Equitensa</title><h1>Equitensa</h1><p>Schließen Sie dieses Fenster. Die App prüft den Zahlungsstatus.</p><p>Close this window. The app will check your payment status.</p>');
  });
  app.get('/oauth/authorize',(req,res) => {
    if (!valid(req.query)) return res.status(400).json({error:'invalid_request'});
    res.set('Content-Security-Policy',"default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'");
    res.set('Referrer-Policy','no-referrer');
    res.sendFile(fileURLToPath(new URL('./mobile.html',import.meta.url)));
  });
  app.get('/oauth/consent.js',(req,res)=>res.sendFile(fileURLToPath(new URL('./mobile-consent.js',import.meta.url))));
  app.post(['/oauth/token','/oauth/revoke'],express.urlencoded({extended:false,limit:'4kb'}),async(req,res)=>{
    const q = req.body;
    const fail = error => res.status(400).json({error});
    if (browser(req) || !req.is('application/x-www-form-urlencoded') || q?.client_id !== client) return fail('invalid_request');
    if (req.path === '/oauth/revoke') {
      if (!opaque(q.token)) return fail('invalid_request');
      await devices.rotate(q.token,true);
      return res.status(200).end();
    }
    if (q.grant_type === 'refresh_token') {
      const pair = opaque(q.refresh_token) && await devices.rotate(q.refresh_token);
      return pair ? res.json(pair) : fail('invalid_grant');
    }
    if (q.grant_type !== 'authorization_code') return fail('unsupported_grant_type');
    if (q.redirect_uri !== callback || !opaque(q.code) || typeof q.code_verifier !== 'string' ||
        !/^[a-zA-Z0-9._~-]{43,128}$/.test(q.code_verifier)) return fail('invalid_grant');
    const challenge = createHash('sha256').update(q.code_verifier).digest('base64url');
    const grant = await store.authFlow(hashToken('mobile:'+q.code),binding(challenge),true);
    if (!grant || grant.until <= Date.now()) return fail('invalid_grant');
    const session = await store.session(grant.web);
    if (!session?.user?.email_verified_at) return fail('invalid_grant');
    return res.json(await devices.issue(session.user.id));
  });

  // Rewrite only registered mobile operations before the existing parsers and tenant guards.
  app.use('/api/v1',noStore,rateLimit({windowMs:60000,limit:150,skip:req=>req.method==='PUT' && /^\/pay-imports\/[a-f0-9-]+\/chunks\/\d+$/.test(req.path)}));
  app.use(async(req,res,next)=>{
    if (!/^\/api\/v1(?:\/|$)/i.test(req.path)) return next();
    const path = req.path.slice(7);
    if (!patterns.some(p=>p.test(req.method+' '+path))) return res.status(404).json({error:'NOT_FOUND'});
    const token = /^Bearer ([\w-]{43})$/.exec(req.get('authorization')||'')?.[1];
    const session = token && !browser(req) && await devices.lookup(token);
    if (!session?.user?.email_verified_at) return res.status(401).set('WWW-Authenticate','Bearer').json({error:'AUTH_REQUIRED'});
    req.mobileSession = session;
    req.url = '/api'+req.url.slice(7);
    next();
  });
}

export function mobileConsent(app,store) {
  app.post('/api/mobile/authorize',async(req,res)=>{
    const q = req.body, token = sessionToken(req);
    if (q.email !== req.session.user.email || q.company !== req.session.company.id || !token || !valid(q) || !['allow','deny'].includes(q.decision)) return res.status(400).json({error:'invalid_request'});
    const params = new URLSearchParams({state:q.state});
    if (q.decision === 'allow') {
      const code = randomBytes(32).toString('base64url');
      await store.saveAuthFlow(hashToken('mobile:'+code),binding(q.code_challenge),{web:hashToken(token),until:Date.now()+90000});
      params.set('code',code);
    } else params.set('error','access_denied');
    res.json({redirect:callback+'?'+params});
  });
}
