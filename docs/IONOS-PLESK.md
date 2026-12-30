# Equitensa DE na IONOS VPS-u s Pleskom

## Jednokratna priprema

- Ubuntu 24.04 ili 26.04 LTS (za 26.04 Plesk Obsidian 18.0.81 ili noviji) (amd64 ili arm64), systemd, Plesk s aktivnim nginxom i standardnim direktorijima. Skripta očekuje lokalni PostgreSQL na standardnom portu s Ubuntu peer autentikacijom preko Unix socketa. Namijenjena je novom hostingu za Equitensu. Za postojeću instalaciju s drugom bazom ili drugačijim ključevima prvo planirajte migraciju.
- U Plesku otvoriti hosting za equitensa.de, usmjeriti DNS na VPS i aktivirati važeći TLS certifikat. Glavna adresa mora biti https://equitensa.de bez obaveznog preusmjeravanja na www. Ostaviti httpdocs kao javni direktorij. Ne uključivati drugi Node/Passenger proces. Plesk upravlja TLS-om i obnovom certifikata. Portovi 31847 i 5432 ne trebaju biti javni.
- U Plesk Git povezati AldinSkripter/EU-Pay-Transparency-Directive, granu main i odabrati Manual deployment. Za privatni repozitorij koristiti read-only deploy key. Ciljni direktorij u korijenu pretplate je **/equitensa-app**. Provjeriti da je apsolutna putanja /var/www/vhosts/equitensa.de/equitensa-app. Nemojte koristiti httpdocs, Gitov .git direktorij ili automatske naredbe nakon povlačenja.
- Provjeriti da samo pouzdani administratori mogu mijenjati sadržaj Git direktorija i main granu. Instalacijska skripta radi s root ovlastima. Provjeriti commit i sadržaj skripte prije izvršavanja. Pokretati kroz SSH na VPS-u, izvan Plesk chroota.

## Prva instalacija i svaka nadogradnja

Plesk Git → Pull Updates → Deploy Now. Sačekati završetak. U root SSH terminal zalijepiti jednu naredbu.

```bash
bash /var/www/vhosts/equitensa.de/equitensa-app/deploy/plesk.sh
```

Instaliraju se PostgreSQL, zaseban Node.js 24 LTS, JDK 21 (na 26.04 JDK 25 ako 21 nije dostupan), fontovi i zaključane npm zavisnosti. Skripta gradi frontend, provjerava Mustang validator po SHA-256, pravi lokalni pg_dump, pokreće sve migracije, aktivira systemd servis i Plesk proxy. Zatim provjerava lokalni i HTTPS API, početnu stranicu i njen JS. Za instalaciju su potrebni izlazni HTTPS pristup GitHubu, npm registru i nodejs.org te pristup Ubuntu paketima.

Na prvom uspjehu terminal ispisuje privatni /admin link koji vrijedi 30 minuta. Otvoriti ga i kreirati vlasnički račun s 2FA. Ako istekne prije kreiranja vlasnika, ponoviti naredbu. Postojećem vlasniku podaci ostaju isti. U panelu završiti SMTP i probno slanje, izdavaoca i IBAN, pravne stranice, Stripe cijene i webhookove. Testirati registraciju, uplatu i isporuku računa prije prihvatanja stvarnih kupaca. Skripta uključuje produkcijske rute za Finance i plaćanje na fakturu. Ne unosi pristupne podatke, ne povezuje druge domene i ne aktivira Stripe Live.

## Održavanje i oporavak

- Servis se zove equitensa-de. Logovi su dostupni komandom `journalctl -u equitensa-de -n 60`. Nginx konfiguracija je u /var/www/vhosts/system/equitensa.de/conf/vhost_nginx.conf. Skripta staje ako pronađe drugačije prilagođene direktive. Nemojte brisati tuđe postavke. Plesk mora dozvoliti zahtjeve do 32 MiB za veće JSON operacije. Velike Pay datoteke šalju se u dijelovima.
- Čuvati odvojenu, šifriranu kopiju /etc/equitensa-de/app.env izvan VPS-a. Gubitak ključeva može onemogućiti pristup podacima. Baza i lokalni korisnik zovu se eqpayde. Trajne datoteke su u /var/lib/equitensa-de/var. Lokalni dump prije svake migracije je u /var/backups/equitensa-de/. Organizovati i redovne zasebne kopije, probnu obnovu i praćenje prostora. Stare verzije i dumpovi se ne brišu automatski.
- /opt/equitensa-de/current pokazuje na aktivnu verziju u releases. Nakon greške pri aktivaciji skripta pokušava vratiti prethodnu verziju i nginx postavke. Migracije se ne poništavaju automatski. Prije nekompatibilne migracije osigurati termin održavanja i plan povratka baze. Node je zasebna instalacija u /opt/equitensa-de/node i potrebno je održavati sigurnosna ažuriranja.
- Plesk dokumentacija za [Git](https://docs.plesk.com/en/administrator-documentation/website-management/git-support/using-a-local-repository/) i [nginx konfiguraciju domene](https://docs.plesk.com/en-US/onyx/advanced-administration-guide-linux/virtual-hosts-configuration/virtual-hosts-and-hosting-types/virtual-host-configuration-files.72064/).
