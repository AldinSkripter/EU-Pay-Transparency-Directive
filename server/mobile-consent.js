const el = id => document.getElementById(id);
const query = Object.fromEntries(new URLSearchParams(location.search));
const english = query.ui_locales === 'en';
const tr = (de,en) => english ? en : de;
document.documentElement.lang = tr('de','en');
el('password').textContent = tr('Passwort','Password');
el('title').textContent = el('submit').textContent = tr('Anmelden','Sign in');
el('allow').textContent = tr('Zugriff erlauben','Allow access');
el('deny').textContent = tr('Abbrechen','Cancel');
async function request(path,data) {
  const response = await fetch('/api/'+path,data ? {
    method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)
  } : {cache:'no-store'});
  const value = await response.json();
  if (!response.ok) throw Error(value.error);
  return value;
}
async function run(action) {
  const buttons = document.querySelectorAll('button');
  buttons.forEach(b=>b.disabled=true);
  el('message').textContent = '';
  try { await action(); }
  catch (error) {
    if (error.message === 'AUTH_REQUIRED') {
      el('consent').hidden = true;
      el('login').hidden = false;
    } else if (['MFA_REQUIRED','INVALID_MFA_CODE'].includes(error.message)) {
      el('second').hidden = false;
      el('second').querySelector('input').focus();
      el('message').textContent = tr('Aktuellen 2FA-Code eingeben.','Enter your current 2FA code.');
    } else el('message').textContent = tr('Anmeldung fehlgeschlagen. Bitte erneut versuchen.','Sign-in failed. Please try again.');
  } finally { buttons.forEach(b=>b.disabled=false); }
}
async function identify() {
  const {user,company} = await request('me');
  el('login').hidden = true;
  if (!user.emailVerified) {
    el('message').textContent = tr('Bitte zuerst die E-Mail-Adresse bestätigen.','Please verify your email first.');
    return;
  }
  el('title').textContent = tr('App verbinden?','Connect app?');
  query.email = user.email;
  query.company = company.id;
  el('identity').textContent = company.name+' · '+user.email;
  el('details').textContent = tr('Die Equitensa-App darf Pay- und Finance-Daten mit Ihren Berechtigungen lesen und ändern. Nur bestätigen, wenn Sie die Anmeldung selbst in der App gestartet haben.','The Equitensa app can read and change Pay and Finance data with your permissions. Approve only if you started sign-in in the app.');
  el('consent').hidden = false;
}
el('login').onsubmit = event => {
  event.preventDefault();
  run(async()=>{
    await request('auth/login',Object.fromEntries(new FormData(el('login'))));
    el('login').reset();
    await identify();
  });
};
for (const decision of ['allow','deny']) el(decision).onclick = ()=>run(async()=>{
  const {redirect} = await request('mobile/authorize',{...query,decision});
  location.replace(redirect);
});
run(identify);
