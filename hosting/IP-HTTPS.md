# BengieBot openen met een IP-adres en poort

Met een HTTPS-proxy kan je community gewoon `http://IP:POORT` openen. De browser gaat dan op dezelfde poort door naar HTTPS. Deel bij voorkeur meteen de HTTPS-link. Een domeinnaam is optioneel.

## Ik huur een server via Pelican of Pterodactyl

1. Vraag de hoster om een HTTPS-adres. Je kunt deze tekst kopiëren en de twee velden vervangen.

   > Ik wil BengieBot gebruiken op IP:POORT. Kunnen jullie op die poort HTTP naar HTTPS doorsturen, een geldig certificaat automatisch vernieuwen en de achterliggende poort alleen voor de proxy bereikbaar maken? Behoud de Host-header inclusief poort, zet X-Forwarded-Proto op https en sta uploads tot 26 MiB toe. De bot gebruikt Discord OAuth2.

2. Vul het **HTTPS-adres** in bij `BENGIE_PUBLIC_URL`. Laat de twee TLS-velden leeg als de hoster de proxy beheert.
3. Voeg in het [Discord Developer Portal](https://discord.com/developers/applications) onder **OAuth2 → Redirects** hetzelfde adres toe met `/auth/discord/callback` erachter.
4. Volg [Aanmelden bij het dashboard](EGG.md#aanmelden-bij-het-dashboard). Gebruik je eigen Discord-app, bot-token en server-ID. Voor toegang via **Server beheren** laat je het veld met beheerders-ID’s en het wachtwoord leeg.
5. Start de bot en test vanuit een privévenster. Controleer het HTTPS-adres vóór je inlogt. Negeer geen certificaatwaarschuwingen.

De bot draait met het dashboard in één server. Alleen de hoster kan de openbare poort, de IP-validatie en de proxy instellen. Een gehuurde container heeft die toegang doorgaans niet. Voor lokaal testen op je eigen computer kun je meteen [de simulator gebruiken](../README.md).

## Ik beheer de Linux-host zelf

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
