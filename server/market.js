export const markets = {
  DE: { country: 'DE', locale: 'de-DE', currency: 'EUR', authorityStatus: 'unverified' },
};
export function resolveMarket(host, env = process.env) {
  const hostname = String(host || '').toLowerCase().replace(/:\d+$/, '').replace(/\.$/, '');
  const hosts=(env.MARKET_DE_HOSTS||'equitensa.de,www.equitensa.de,localhost,127.0.0.1').split(',').map(h=>h.trim().toLowerCase());
  return hosts.includes(hostname)?markets.DE:null;
}
export function marketContext(req, res, next) {
  const host=String(req.get('host')||'').toLowerCase().replace(/:\d+$/,'').replace(/\.$/,'');
  if(/^(?:www\.)?equitensa\.(?:at|si)$/.test(host)){
    // Never replay request bodies or forward query tokens across origins.
    if(!['GET','HEAD'].includes(req.method))return res.status(403).json({error:'MARKET_DISABLED'});
    return res.set('Referrer-Policy','no-referrer').redirect(301,'https://equitensa.de');
  }
  const market = resolveMarket(req.get('host'));
  if (!market) return res.status(421).json({ error: 'UNKNOWN_HOST' });
  req.marketContext = market;
  res.setHeader('X-Market-Country', market.country);
  res.setHeader('X-Market-Locale', market.locale);
  next();
}
