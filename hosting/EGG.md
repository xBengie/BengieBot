# BengieBot op één Pterodactyl-server

De bot, het dashboard en de API draaien samen in één Node.js-proces. Reserveer **één primaire TCP-poort** voor het dashboard. De bot maakt zelf een uitgaande verbinding met Discord. Je kunt de webinterface eerst testen met de simulator en later Discord koppelen.

## Installeren

1. Importeer [egg-bengiebot.json](egg-bengiebot.json) als beheerder via **Admin → Eggs → Import Egg**. Op Panel 1.x staat de import onder **Nests**. Het bestand gebruikt het Pterodactyl-formaat `PTDL_v2`. Zie de [importinstructies van Pterodactyl](https://docs.pterodactyl.io/v2/guides/egg-creation/creating-custom-egg).
2. Maak één server met dit egg en één primaire allocation. Zet automatisch starten na de installatie uit. Het installatiescript maakt alleen de hoofdmap gereed.
3. Upload de gebouwde BengieBot-zip in **Files** en pak hem uit. Controleer of onderstaande bestanden rechtstreeks vanaf de hoofdmap bereikbaar zijn. Een extra map `BengieBot/` verhindert de start.

   ```text
   /home/container/
   ├── package.json
   ├── package-lock.json
   ├── hosting/start.sh
   ├── scripts/update.js
   ├── server/index.js
   └── dist/index.html
   ```

4. Kies hieronder een HTTPS-configuratie en een aanmeldmethode. Vul de instellingen in bij **Admin → Servers → jouw server → Startup**, of gebruik een eigen `.env` in de hoofdmap. Ingevulde paneelwaarden krijgen voorrang. Lege velden kunnen uit `.env` worden aangevuld.
5. Start de server. Bij de eerste start installeert npm de benodigde pakketten. Na de melding `BengieBot klaar` open je de ingestelde HTTPS-URL. Log in en controleer de modus in het dashboard.

Als je provider de server al heeft aangemaakt, controleer dan bij **Startup** of de afbeelding Node.js 24.13 of hoger bevat en het startcommando `sh hosting/start.sh` is. Je kunt dan vanaf stap 3 verder.

## HTTPS instellen

**Heb je alleen `http://ip:poort` gekregen?** Vraag je hoster dit adres te laten doorverwijzen naar een beveiligd dashboard via een HTTPS-proxy. Die neemt het beveiligde verkeer aan en stuurt het intern door naar BengieBot. Log alleen in via HTTPS. Vul bij `BENGIE_PUBLIC_URL` het uiteindelijke HTTPS-adres in kleine letters in, inclusief een eventuele afwijkende poort en zonder pad of afsluitende slash.

Zonder domeinnaam kun je ook `https://ip:poort` gebruiken met een [certificaat voor dat IP-adres](https://letsencrypt.org/2026/01/15/6day-and-ip-general-availability). Jij of je hoster regelt de aanvraag en vernieuwing. Zie [HTTPS met IP-adres en poort](IP-HTTPS.md) voor de configuratie.

| Situatie | Publieke URL als voorbeeld | Wat je instelt |
| --- | --- | --- |
| Rechtstreeks op de toegewezen poort | `https://bot.example.org:30888` of `https://192.0.2.1:30888` | Geef bij `BENGIE_TLS_CERT` en `BENGIE_TLS_KEY` de paden naar het geldige certificaat en de bijbehorende sleutel op, bijvoorbeeld `tls/fullchain.pem` en `tls/privkey.pem`. Herstart BengieBot na certificaatvernieuwing. |
| De hoster heeft al een HTTPS-proxy | `https://bot.example.org` | Laat beide TLS-velden leeg. Laat de proxy alle paden doorsturen naar de toegewezen poort via een afgeschermde verbinding. Beperk toegang tot die poort tot de proxy. |

Plaats het certificaat en de privésleutel buiten `dist/`. Dit voorbeeld voor een bestaande Nginx-HTTPS-site veronderstelt dat de proxy de allocation intern kan bereiken op `10.0.0.5:30888`. Vervang dit adres en de poort door de waarden van je hoster. De proxy behoudt de oorspronkelijke hostnaam, overschrijft de protocolheader en laat ruimte voor de update-zip van maximaal 25 MiB plus de uploadgegevens. Zie [Nginx over proxyheaders](https://nginx.org/en/docs/http/ngx_http_proxy_module.html#proxy_set_header), [uploadlimieten](https://nginx.org/en/docs/http/ngx_http_core_module.html#client_max_body_size) en [Express over vertrouwde proxy’s](https://expressjs.com/en/guide/behind-proxies/).

```nginx
location / {
    proxy_pass http://10.0.0.5:30888;
    proxy_set_header Host $http_host;
    proxy_set_header X-Forwarded-Proto $scheme;
    client_max_body_size 26m;
    access_log off;
}
```

Houd OAuth-codes, cookies, aanvraaginhoud en inloggegevens uit proxylogs. Laat de proxy geen dashboardreacties opslaan in een gedeelde cache.

## Aanmelden bij het dashboard

Kies minstens één van de volgende methoden. Beide kunnen tegelijk actief zijn.

**Discord OAuth2 met serverrechten (aanbevolen)**

1. Open je applicatie in het [Discord Developer Portal](https://discord.com/developers/applications). Vul `DISCORD_CLIENT_ID` en `DISCORD_CLIENT_SECRET` in met de waarden van de OAuth2-applicatie.
2. Voeg bij **OAuth2 → Redirects** de exacte publieke URL plus `/auth/discord/callback` toe. Bij rechtstreeks gebruik van de voorbeeldpoort is dit `https://bot.example.org:30888/auth/discord/callback`. Sla de wijziging op. Zie [Discord over OAuth2 en redirect-URL’s](https://docs.discord.com/developers/topics/oauth2#authorization-code-grant).
3. [Voeg de bot toe aan je server](../README.md#discord-koppelen) en vul `DISCORD_TOKEN` en `DISCORD_GUILD_ID` in. Laat `DISCORD_ADMIN_IDS` leeg. Vanaf 26.0.3 krijgen dan alleen de eigenaar en leden met **Administrator** of **Server beheren** op die server toegang. De login vraagt alleen de scope [`identify`](https://docs.discord.com/developers/topics/oauth2#shared-resources-oauth2-scopes). De bot controleert de [serverrechten](https://docs.discord.com/developers/topics/permissions).
4. Voor uitsluitend Discord-aanmelding laat je `BENGIE_ADMIN_PASSWORD` leeg in het paneel én in `.env`.

**Discord OAuth2 met vaste gebruikers-ID’s**

Wil je alleen specifieke accounts toelaten of eerst zonder bot-token testen? Vul bij stap 3 in `DISCORD_ADMIN_IDS` hun numerieke gebruikers-ID’s in, gescheiden door komma’s. Zet je eigen ID erbij als je zelf wilt inloggen. Een bestaande lijst blijft werken en vervangt de controle op serverrechten. Om over te stappen op serverrechten maak je dit veld leeg in het paneel én in `.env`, of vul je alleen `manage_guild` in. Combineer `manage_guild` nooit met ID’s.

**Wachtwoord**

Gebruik een uniek `BENGIE_ADMIN_PASSWORD` van 16 tot 512 tekens. Als je alleen deze methode wilt, laat dan alle drie de OAuth-velden leeg.

**Beveilig de serverbestanden.** Het egg verbergt gevoelige velden voor gewone paneelgebruikers. Beheerders en processen in de container kunnen de omgeving lezen. Beperk daarom bestanden, SFTP, opstartinstellingen en back-ups tot vertrouwde beheerders. Houd geheimen buiten het egg, de distributie-zip, de webmap en het startcommando. Zie [Pterodactyl over de zichtbaarheid van variabelen](https://docs.pterodactyl.io/v2/guides/egg-creation/egg-variables).

## De bot verbinden

Met `DISCORD_TOKEN` en `DISCORD_GUILD_ID` verbindt de bot automatisch. Beide zijn verplicht voor Discord-login met serverrechten. Je kunt dan via het dashboard alleen met die server verbinden. Gebruik je een vaste lijst of alleen een wachtwoord? Dan kun je beide botvelden leeg laten om in testmodus te starten. Verbind later via **Instellingen**. De [projecthandleiding](../README.md#discord-koppelen) beschrijft de benodigde Discord-rechten en intents.

## Bijwerken met één zip

1. Controleer of er voldoende schijfruimte is voor de nieuwe bestanden en een reservekopie van de applicatie en `data/`. Bewaar ook een eigen back-up buiten de server.
2. Open **Instellingen** in het dashboard en upload de ondertekende update-zip van maximaal 25 MiB. Laat het bestand ingepakt. Je kunt de klaargezette update in het dashboard annuleren zolang de server nog draait.
3. Kies **Restart** in Pterodactyl. De bot en het dashboard zijn tijdens de herstart kort offline.
4. Wacht op `BengieBot klaar`. Meld je opnieuw aan en controleer de versie en de Discord-verbinding.

**Via Files** kun je stap 2 ook handmatig uitvoeren. Upload het bestand naar de map `updates/` in de hoofdmap van de server. Maak de map aan als die ontbreekt. Geef het bestand na de upload exact de naam `BengieBot.zip`, zodat het pad `updates/BengieBot.zip` is. Ga daarna verder met stap 3.

Bij de start controleert BengieBot de handtekening, versie, bestandspaden en grootte. Vóór het vervangen van bestanden maakt de updater onder `backups/` een kopie van de te vervangen applicatiebestanden en `data/`. Je instellingen en uploads in `data/`, je `.env` en de map `tls/` blijven behouden. Het nieuwe startscript controleert of er andere pakketten nodig zijn.

**Start de server na de updatepoging niet?** Lees de foutmelding in de console. Stop de server, verwijder via **Files** alleen `updates/BengieBot.zip` als dit bestand er nog staat en start opnieuw. Als het bestand al verwerkt is, controleer dan de melding en de beschikbare kopieën onder `backups/` voordat je bestanden terugzet.

**Bestaande installatie zonder updater** — Stop de server en vervang na een back-up eenmalig de applicatiebestanden door de uitgepakte volledige release. Behoud `data/`, `.env` en `tls/`. Controleer in het paneel het startcommando `sh hosting/start.sh` en pas in de startconfiguratie van het BengieBot-egg de waarde van `done` aan naar `BengieBot klaar`. De melding blijft bij toekomstige versies gelijk.

## Starten en controleren

- De [officiële Node.js 24-image](https://github.com/pterodactyl/generic-eggs/blob/main/nodejs/egg-node-js-generic.json) is `ghcr.io/pterodactyl/yolks:nodejs_24`. Het [startscript](start.sh) controleert minimaal Node.js 24.13. Het stelt `BENGIE_HOSTED=1`, `BENGIE_DATA=./data` en `NODE_ENV=production` in. Wings levert de primaire poort via `SERVER_PORT`. BengieBot luistert binnen de container op `0.0.0.0`.
- Het script voert [`npm ci --omit=dev --no-audit --no-fund`](https://docs.npmjs.com/cli/v11/commands/npm-ci/) uit bij de eerste start en wanneer de pakketbestanden of het platform wijzigen. Daarna start het `node server/index.js`. Upload de volledige release inclusief `dist/` en zonder `node_modules/`. Houd de regeleinden van `hosting/start.sh` op LF.
- Gebruik **Stop** voor een normale afsluiting. Het egg stuurt [`^C` voor SIGINT](https://docs.pterodactyl.io/v2/guides/egg-creation/egg-config-parser). Maak daarna een beveiligde back-up van `data/`, je eventuele `.env` en de TLS-bestanden. Bewaar deze bij elke update en vervang alleen de applicatiebestanden.
- Bij een pakketfout kun je op een gestopte server het bestand `node_modules/.bengie-install` verwijderen en opnieuw starten om de installatie te herhalen.
- Bij **403** controleer je de exacte publieke hostnaam en poort. Controleer bij een proxy ook de headers `Host` en `X-Forwarded-Proto`. Bij een OAuth-fout vergelijk je de redirect in Discord met de publieke URL inclusief poort en callbackpad.
- Test vóór de livekoppeling een welkomstbericht, sla een instelling op en herstart de server. Meld je opnieuw aan en controleer of de instelling behouden bleef. De status **Running** bevestigt dat de website luistert. De Discord-verbinding zie je afzonderlijk in het dashboard.
