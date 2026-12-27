# HTTPS voor je BengieBot-dashboard

Heb je van je hoster alleen een IP-adres en poort gekregen? Met een gratis DuckDNS-naam kan BengieBot op **die ene TCP-poort** zelf HTTPS regelen. De naam verwijst rechtstreeks naar jouw server. Je hebt geen externe tunnel of centrale BengieBot-dienst nodig.

| Wat heb je? | Welke route kies je? |
| --- | --- |
| Eén poort bij een hoster | [DuckDNS en automatisch HTTPS](#duckdns-met-één-poort) |
| Een eigen server met óók publieke TCP-poort 80 | [Automatisch HTTPS voor een IP-adres of domein](#eigen-server-met-publieke-poort-80) |
| Een geldig certificaat en de bijbehorende sleutel | [Eigen certificaat](#eigen-certificaat) |
| Je hoster beheert het HTTPS-adres | [HTTPS-proxy](#https-proxy) |

Kies één route. Vul `BENGIE_PUBLIC_URL` altijd in als het uiteindelijke HTTPS-adres, inclusief een eventuele afwijkende poort en zonder afsluitende slash. Gebruik in de voorbeelden je eigen naam, IP-adres en poort.

## DuckDNS met één poort

1. Meld je aan bij [DuckDNS](https://www.duckdns.org/). Maak liefst een apart account aan en gebruik één eigen naam voor BengieBot. De [DuckDNS-API](https://www.duckdns.org/spec.jsp) gebruikt een token voor het hele account en deelt het TXT-record met onderliggende namen.
2. Vul bij **current ip** handmatig het publieke IPv4-adres van de juiste hoster in. DuckDNS kan daar eerst het adres van je eigen internetverbinding tonen. Gebruik geen poort in dit veld. Verwijder een oude IPv6-verwijzing (AAAA) als die naar een andere server wijst.
3. Vul `BENGIE_PUBLIC_URL=https://jouwnaam.duckdns.org:30888` in met je eigen naam en toegewezen poort. Kopieer het DuckDNS-token naar `BENGIE_DUCKDNS_TOKEN`. Bescherm het net als je bot-token. Deel het nooit in een chat of schermafbeelding.
4. Lees de [voorwaarden van Let’s Encrypt](https://letsencrypt.org/repository/). Ga je akkoord, zet dan `BENGIE_ACCEPT_LE_TOS=1`. Laat `BENGIE_HTTP_PORT`, `BENGIE_TLS_CERT` en `BENGIE_TLS_KEY` leeg.

Bij de aanvraag en vernieuwing plaatst BengieBot tijdelijk een TXT-record bij DuckDNS. Daarmee kan Let’s Encrypt [de naam controleren via DNS-01](https://letsencrypt.org/docs/challenge-types/#dns-01-challenge). Poort 80 is hierbij overbodig. BengieBot laat het IP-adres ongemoeid. Pas dit zelf aan bij DuckDNS als het adres van de hoster wijzigt.

## Eigen server met publieke poort 80

Gebruik dit alleen als je zelf de server beheert en je het publieke IP-adres of domein mag gebruiken. Heb je alleen een gedeeld IP-adres met één toegewezen poort? Kies dan DuckDNS.

1. Zet `BENGIE_PUBLIC_URL` op bijvoorbeeld `https://192.0.2.1:30888` of `https://bot.example.org:30888`. Vervang het gereserveerde voorbeeldadres door je eigen publieke IPv4-adres of domein. Controleer bij een domein ook [de IPv6-verwijzing](https://letsencrypt.org/docs/ipv6-support/).
2. Laat `BENGIE_DUCKDNS_TOKEN`, `BENGIE_TLS_CERT` en `BENGIE_TLS_KEY` leeg. Zet `BENGIE_ACCEPT_LE_TOS=1` als je akkoord gaat met de [voorwaarden van Let’s Encrypt](https://letsencrypt.org/repository/).
3. Maak naast je dashboardpoort ook **publieke TCP-poort 80** bereikbaar voor [HTTP-01](https://letsencrypt.org/docs/challenge-types/#http-01-challenge). Laat deze route beschikbaar voor vernieuwing. BengieBot luistert voor de controle standaard lokaal op poort 80. Stuur je bijvoorbeeld publieke poort 80 door naar lokale poort 8080, vul dan `BENGIE_HTTP_PORT=8080` in. Let’s Encrypt blijft aan de buitenkant poort 80 gebruiken.

Een [IP-certificaat van Let’s Encrypt](https://letsencrypt.org/2026/01/15/6day-and-ip-general-availability) is 160 uur geldig. Houd de server bereikbaar voor automatische vernieuwing.

## Eigen certificaat

Laat de drie velden `BENGIE_DUCKDNS_TOKEN`, `BENGIE_ACCEPT_LE_TOS` en `BENGIE_HTTP_PORT` leeg. Kies een geldig certificaat voor de exacte domeinnaam of het IP-adres in je publieke URL. Plaats de bestanden buiten `dist/`. Vul bijvoorbeeld `BENGIE_TLS_CERT=tls/fullchain.pem` en `BENGIE_TLS_KEY=tls/privkey.pem` in. Regel zelf de vernieuwing en herstart BengieBot na vervanging.

## HTTPS-proxy

Laat `BENGIE_DUCKDNS_TOKEN`, `BENGIE_ACCEPT_LE_TOS`, `BENGIE_HTTP_PORT`, `BENGIE_TLS_CERT` en `BENGIE_TLS_KEY` leeg. Vul het openbare HTTPS-adres van je hoster in bij `BENGIE_PUBLIC_URL`. De proxy handelt HTTPS af en stuurt het verkeer intern naar BengieBot. Stuur je hoster zo nodig dit verzoek.

> Kunnen jullie HTTP naar HTTPS doorsturen, het certificaat automatisch vernieuwen en de achterliggende poort alleen voor de proxy bereikbaar maken? Behoud de Host-header inclusief poort, zet X-Forwarded-Proto op https en sta uploads tot 26 MiB toe. Houd cookies, OAuth-codes en inloggegevens uit de logs en schakel caching voor het dashboard uit.

## HTTPS controleren

1. [Stel de aanmelding in](EGG.md#aanmelden-bij-het-dashboard) en start BengieBot. Bij Discord-login moet de redirect in Discord exact je publieke HTTPS-adres plus `/auth/discord/callback` zijn.
2. Wacht op `BengieBot klaar` en bij de eerste automatische aanvraag ook op `Certificaat actief`. Open de HTTPS-link in een privévenster en controleer de naam en de poort voordat je inlogt. Negeer geen certificaatwaarschuwingen. Met automatische HTTPS of een eigen certificaat stuurt BengieBot HTTP op dezelfde dashboardpoort door naar de ingestelde HTTPS-URL. Gebruik bij DuckDNS de naam in de HTTPS-link. Het certificaat geldt voor die naam.
3. Bewaar bij automatische HTTPS de verborgen map `.bengie-tls/` met de sleutels op blijvende opslag in de hoofdmap. Neem die map mee in beveiligde back-ups, updates en verhuizingen. Deel de inhoud met niemand.

**Geen certificaat?** Controleer de eerste fout in de console. Bij DuckDNS controleer je de spelling van de naam, de IPv4, de eventuele IPv6 en of het token bij dat account hoort. DNS-wijzigingen kunnen tijd kosten. Bij HTTP-01 controleer je de doorsturing vanaf publieke poort 80. Vermijd herhaald starten zonder de oorzaak op te lossen in verband met [aanvraaglimieten](https://letsencrypt.org/docs/rate-limits/).

## Voorbeeld voor hosters met Nginx en Certbot

Dit is een alternatief voor hosters die de HTTPS-proxy zelf beheren. Bij de automatische HTTPS-opties hierboven kun je deze stappen overslaan.

Dit voorbeeld gebruikt het gereserveerde voorbeeldadres `192.0.2.1`, een lokale backend op `127.0.0.1:30888`, Nginx en Certbot vanaf 5.4. Vervang het voorbeeldadres en de poort overal. Gebruik een publiek IPv4-adres dat aan de host is toegewezen en waarvoor je bevoegd bent een certificaat aan te vragen.

### 1. Scherm de backend af

Reserveer de publieke poort voor Nginx. Publiceer de interne allocation uitsluitend op de loopback-interface van de host. Bij hostnetwerken laat je Node met `BENGIE_LOOPBACK=1 sh hosting/start.sh` op loopback luisteren. Bij een geïsoleerd containernetwerk bind je de publicatie op de host aan loopback en gebruik je in de container het gewone startcommando. Controleer dat andere huurders de backend niet kunnen bereiken. Kies eventueel een andere interne poort.

### 2. Regel het IP-certificaat

Laat de webserver op poort 80 voor dit IP alleen de openbare validatiebestanden uit de gekozen webroot aanbieden onder `/.well-known/acme-challenge/`. Gebruik een aparte webroot, nooit de botmap. Controleer van buitenaf dat een tijdelijk testbestand op dat pad bereikbaar is. Behoud eventuele bestaande websites en hun configuratie.

```sh
sudo certbot certonly --preferred-profile shortlived \
  --webroot --webroot-path /var/www/acme \
  --ip-address 192.0.2.1 --cert-name bengiebot-ip
```

Volg de instructies van Certbot en controleer de certificaatpaden met `sudo certbot certificates`. Het IP komt in openbare certificaatregisters. Zie [Let’s Encrypt over IP-certificaten en Certbot](https://letsencrypt.org/2026/03/11/shorter-certs-certbot).

### 3. Voeg de proxy toe

Plaats dit blok in de Nginx-configuratie binnen `http`. Een gewone HTTP-aanvraag op een TLS-poort heeft in [Nginx de interne code 497](https://nginx.org/en/docs/http/ngx_http_ssl_module.html#errors). Gebruik een vast doeladres voor de redirect.

```nginx
server {
    listen 192.0.2.1:30888 ssl;
    server_name 192.0.2.1;
    ssl_certificate /etc/letsencrypt/live/bengiebot-ip/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/bengiebot-ip/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;
    access_log off;
    client_max_body_size 26m;
    error_page 497 = @to_https;

    location @to_https {
        return 308 https://192.0.2.1:30888$request_uri;
    }
    location / {
        proxy_set_header Host $http_host;
        proxy_set_header X-Forwarded-Proto https;
        proxy_pass http://127.0.0.1:30888;
        proxy_cache off;
    }
}
```

Test met `sudo nginx -t` en herlaad Nginx alleen bij succes. Houd OAuth-codes, cookies, botgegevens en aanvraaginhoud buiten de logs. Bewaar de privésleutel op de host. Geef de botcontainer geen toegang tot deze sleutel.

### 4. Controleer de automatische verlenging

IP-certificaten van Let’s Encrypt zijn [160 uur geldig](https://letsencrypt.org/2026/01/15/6day-and-ip-general-availability). Gebruik de bestaande Certbot-timer of plan enkele keren per dag een controle. Maak bijvoorbeeld een uitvoerbare deploy-hook onder `/etc/letsencrypt/renewal-hooks/deploy/bengiebot-nginx` met deze inhoud op een systeem met systemd.

```sh
#!/bin/sh
set -eu
[ "$RENEWED_LINEAGE" = /etc/letsencrypt/live/bengiebot-ip ] || exit 0
nginx -t && systemctl reload nginx
```

Test de verlenging met `sudo certbot renew --cert-name bengiebot-ip --dry-run --run-deploy-hooks`. Controleer de timer en meld mislukte verlengingen via je eigen monitoring. Houd het validatiepad op poort 80 bereikbaar.

### 5. Controleer het resultaat

- Publieke URL in BengieBot en de bijbehorende Discord-callback zijn respectievelijk `https://192.0.2.1:30888` en `https://192.0.2.1:30888/auth/discord/callback`.
- `curl -I http://192.0.2.1:30888/` geeft 308 met een HTTPS-locatie.
- `curl https://192.0.2.1:30888/api/health` toont na de Discord-verbinding `"connected":true`.
- `curl -i https://192.0.2.1:30888/api/state` geeft zonder sessie 401. Bij de aanbevolen Discord-configuratie zijn `discordEnabled` en `guildAccess` waar en is `passwordEnabled` onwaar.
