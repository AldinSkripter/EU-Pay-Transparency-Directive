import { randomBytes } from 'node:crypto';
import { hashToken } from './auth.js';

const random = () => randomBytes(32).toString('base64url');
const lifetime = 900;
function tokens() {
  const response = { access_token: random(), refresh_token: random(), token_type: 'Bearer', expires_in: lifetime };
  return { response, access: hashToken(response.access_token), refresh: hashToken(response.refresh_token),
    until: new Date(Date.now() + lifetime * 1000) };
}

// Each device has an independent session. Password resets delete sessions, cascading to all device keys.
export function mobileDevices(store) {
  const devices = new Map();
  const pool = store.pool;
  async function issue(userId) {
    const device = hashToken(random()), t = tokens();
    await store.createSession(device, userId, new Date(Date.now() + 30 * 86400000));
    if (pool) {
      await pool.query('INSERT INTO mobile_devices(device,access_hash,access_until,refresh_hash) VALUES ($1,$2,$3,$4)',
        [device,t.access,t.until,t.refresh]);
    } else {
      for (const id of devices.keys()) if (!store.sessions.has(id)) devices.delete(id);
      devices.set(device,{ access:t.access,refresh:t.refresh,until:t.until,used:new Set() });
    }
    return t.response;
  }
  async function lookup(token) {
    const hash = hashToken(token);
    const id = pool
      ? (await pool.query('SELECT device FROM mobile_devices WHERE access_hash=$1 AND access_until>now()',[hash])).rows[0]?.device
      : [...devices].find(([,d]) => d.access === hash && d.until > new Date())?.[0];
    const session = id && await store.session(id);
    return session && {...session,deviceId:id};
  }
  async function rotate(token, revoke = false) {
    const hash = hashToken(token), t = tokens();
    if (!pool) {
      for (const [id,d] of devices) {
        if (d.used.has(hash) || (revoke && [d.access,d.refresh].includes(hash))) {
          devices.delete(id);
          await store.deleteSession(id);
          return null;
        }
        if (d.refresh === hash) {
          d.used.add(hash);
          Object.assign(d,{access:t.access,refresh:t.refresh,until:t.until});
          return await store.session(id) ? t.response : null;
        }
      }
      return null;
    }
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      // Lock the parent first, including across simultaneous refresh and password reset.
      const id = (await client.query(
        'SELECT s.token_hash FROM sessions s JOIN mobile_devices d ON s.token_hash=d.device WHERE s.expires_at>now() AND (d.refresh_hash=$1 OR ($2 AND d.access_hash=$1)) FOR UPDATE OF s',
        [hash,revoke])).rows[0]?.token_hash;
      const current = id && (await client.query('SELECT refresh_hash FROM mobile_devices WHERE device=$1',[id])).rows[0];
      let result = null;
      if (current && !revoke && current.refresh_hash === hash) {
        await client.query('INSERT INTO mobile_refresh_history(used_hash,device) VALUES ($1,$2)',[hash,id]);
        await client.query('UPDATE mobile_devices SET access_hash=$2,access_until=$3,refresh_hash=$4 WHERE device=$1',
          [id,t.access,t.until,t.refresh]);
        result = t.response;
      } else {
        const used = id || (await client.query('SELECT device FROM mobile_refresh_history WHERE used_hash=$1',[hash])).rows[0]?.device;
        if (used) await client.query('DELETE FROM sessions WHERE token_hash=$1',[used]);
      }
      await client.query('COMMIT');
      return result;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally { client.release(); }
  }
  return { issue, lookup, rotate };
}
