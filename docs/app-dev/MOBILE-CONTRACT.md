# Equitensa Flutter · izmjene u postojećoj aplikaciji

30.12.2026. Ovaj dokument i mobile-routes.json imaju prednost nad starim uputama o prijavi i rutama. Server se uključuje posebno. Radite na postojećim ekranima i koristite postojeću bazu preko API-ja.

## 1. Prijava na iOS i Android

- U oba projekta trenutno je ID eu.equitensa.equitensa. Registrujte URL scheme eu.equitensa.equitensa u iOS Info.plist i Android callback activity. Ograničite povratak na tačan URI eu.equitensa.equitensa:/oauth2redirect (jedna kosa crta, bez hosta). Testirajte hladni start i otvorenu aplikaciju. Ovo je privatna shema. Prije produkcije dogovorite i testirajte HTTPS App Links i Universal Links uz potpisne podatke oba tima.
- Otvorite sistemsku sesiju preglednika. Za svaki pokušaj generišite dva nezavisna kriptografski nasumična niza od po 32 bajta, svaki kao base64url bez dopune. Prvi je state, drugi code_verifier. code_challenge je SHA256 ASCII bajtova code_verifier kodiran kao base64url bez dopune.
- GET /oauth/authorize uz URL-kodirane parametre response_type=code, client_id=equitensa-flutter, redirect_uri=eu.equitensa.equitensa:/oauth2redirect, state, code_challenge, code_challenge_method=S256 i opcionalno ui_locales=en (inače de). Preglednik vodi prijavu e-mailom i lozinkom, 2FA ako je uključena, te odobrenje pristupa. Potrebna je potvrđena e-mail adresa.
- Prihvatite samo očekivani URI, jedan identičan state i jednokratan code. Kod error=access_denied prekinite. Uklonite lokalno stanje pokušaja. Kod vrijedi 90 sekundi. Zahtjev za token šalje Flutter izvan preglednika.
- POST /oauth/token kao application/x-www-form-urlencoded s grant_type=authorization_code, client_id, redirect_uri, code i code_verifier. Nema client_secret, OIDC id_token, kolačića ni Origin. Odgovor sadrži access_token, token_type=Bearer, expires_in=900 i refresh_token.
- POST /oauth/token kao obrazac s grant_type=refresh_token, client_id i refresh_token. Samo jedna obnova u toku za sve zahtjeve. Zamijenite oba tokena zajedno u FlutterSecureStorage. Stari access odmah prestaje važiti. Ponovna upotreba starog refresh tokena opoziva uređaj. Nakon izgubljenog odgovora na obnovu ili invalid_grant ponovite prijavu. Sesija traje najviše 30 dana.
- Odjava koristi POST /oauth/revoke kao obrazac s client_id i token=<refresh_token>. Obrišite tokene, staru razvojnu sesiju i lokalne podatke i kod mrežne greške. Bez uspješnog odgovora opoziv na serveru nije potvrđen. Web sesija ima zasebnu odjavu.

## 2. lib/data/api_client.dart

Za mobilni klijent zamijenite equitensa_dev_session, _storeCookie i slanje Origin/Cookie. _uri za poslovne operacije spaja bazni HTTPS origin, /api/v1 i postojeći path. _headers dodaje Authorization: Bearer <access_token>. Web klijent ostaje na /api. Token nikad ne stavljajte u URL, log ili drugi host. Odbijte preusmjeravanja za autentifikovane zahtjeve.

- mobile-routes.json daje tačne metode i relativne putanje. Zamijenite :id i ostale parametre pojedinačnim segmentima. routes.json i openapi.json opisuju web. Za mobilne rute ostaju ista tijela i odgovori kao na webu. Za registraciju, kupovinu, upravljanje pretplatom i postavljanje 2FA otvorite web. Admin i ingest ključevi nisu dio mobilne prijave.
- Nakon prijave učitajte GET /me, /billing, /pay-office/spaces, /finance-spaces i /finance ispod /api/v1. Za delegirani Pay šaljite X-Pay-Company samo na odgovarajuće Pay zahtjeve, za Finance koristite ?workspace=<id> samo za dodijeljenu firmu. Poštujte needsSubscription, state.subscription i uloge. Aktivni Pay ne otključava Finance.
- Osvježite podatke na ulasku, nakon izmjene, povratka aplikacije i ručnog osvježenja. Odbacite zakašnjele odgovore prethodne firme. Nema push sinhronizacije. Kod Finance izmjena šaljite revision. Kod 409 sačuvajte unos, učitajte novo stanje i tražite potvrdu. Za izdavanje zadržite isti requestKey. Ne ponavljajte slanje i izdavanje naslijepo.
- Na 401 obnovite jednom, na 402 pokažite paket, 403 odbijte pristup, 429 poštujte Retry-After. 503 FINANCE_RELEASE_NOT_ENABLED traži provjeru okruženja. Za Pay datoteke pratite PAY-LARGE-UPLOADS.md uz mobilni prefiks i Bearer i za PUT dijelove. PDF, XML i ZIP preuzmite autentifikovanim klijentom u privremenu privatnu pohranu.

## 3. Testiranje prije uključivanja

U web repozitoriju nakon npm ci pokrenite node scripts/mobile-lab.mjs. Lokalni API na http://127.0.0.1:3107 ispisuje privremeni testni nalog. Android preko USB-a može koristiti adb reverse tcp:3107 tcp:3107. HTTP dozvolite samo u lokalnoj debug verziji. Ovo je izolovani demo bez pravih uplata, za provjeru prijave i osnovnih ekrana. Ctrl+C za gašenje.

Za zajednički staging koristite zasebnu HTTPS instancu, zaseban PostgreSQL s migracijom 017, APP_ORIGINS za taj host, EQUITENSA_MOBILE=1 i restart. Za plaćene Finance testove potrebni su i FINANCE_RELEASE=enabled i odgovarajuća testna pretplata. Koristite samo izmišljene podatke i testne servise. Plesk pri prvoj instalaciji ili nadogradnji uključuje mobilni pristup ako postavka nedostaje. Nakon objave provjerite prijavu na oba uređaja.

Na oba uređaja demonstrirajte prijavu s 2FA, odbijanje pristupa, obnovu, odjavu, kontakt iz aplikacije vidljiv na webu, izmjenu s weba vidljivu u aplikaciji, konflikt revision, zabranu tuđe firme, Pay uvoz i preuzimanje izvještaja prema paketu. U zapisnik unesite verziju aplikacije, platformu i rezultat bez ličnih podataka i tokena.
