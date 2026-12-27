# BengieBot op Pterodactyl of Pelican

Je hebt **één publiek bereikbare TCP-poort** en het bijbehorende publieke IPv4-adres nodig. Met een gratis DuckDNS-naam kan BengieBot zelf HTTPS regelen. De bot en het dashboard draaien op jouw server. Je hebt geen externe tunnel of centrale BengieBot-dienst nodig.

## Installeren

### 1. Uploaden

Heb je al een server met het BengieBot-egg? Ga meteen naar **Files**. Anders importeert de paneelbeheerder [egg-bengiebot.json](egg-bengiebot.json) via **Admin → Eggs → Import Egg**. Op Pterodactyl 1.x staat de import onder **Nests**. Maak één server met één primaire poort (allocation) en zet automatisch starten na de installatie uit. Het egg gebruikt [PTDL_v2](https://docs.pterodactyl.io/v2/guides/egg-creation/creating-custom-egg).

1. Download bij [de nieuwste release](https://github.com/xBengie/BengieBot/releases/latest) onder **Assets** de zip die begint met **BengieBot-Basis-**.
2. Upload de zip onder **Files** en pak hem uit in de hoofdmap van de server. Je ziet daar meteen `package.json`, `package-lock.json` en de mappen `hosting/`, `scripts/`, `server/` en `dist/`. Een extra map `BengieBot/` verhindert de start.
3. Controleer bij **Startup** of de server Node.js 24.13 of hoger gebruikt en het startcommando `sh hosting/start.sh` is.

### 2. Instellen

**Offline hulp.** Pak de zip ook op je eigen pc uit en dubbelklik op [`hosting/Instellen.html`](Instellen.html). Kies DuckDNS of eigen server. Vul je naam of adres, poort, Discord-app-ID en Discord-server-ID in. Je krijgt de openbare URL, de exacte OAuth-callback, een bot-uitnodiging en een voorbeeld van `.env`. De velden voor geheimen blijven leeg. Vul tokens en het clientgeheim alleen op je eigen host in.

De paneelbeheerder kan de velden invullen bij **Admin → Servers → jouw server → Startup**. Zijn de geheime velden verborgen, of gebruik je nog een ouder egg? Kopieer dan [`.env.example`](../.env.example) in **Files** naar `.env` in de hoofdmap en vul daar de waarden in. Ingevulde paneelwaarden gaan voor.

#### HTTPS instellen

1. Meld je aan bij [DuckDNS](https://www.duckdns.org/). Gebruik bij voorkeur een apart account. Kies één vrije naam voor deze bot en klik op **add domain**.
2. Zet **current ip** bij die naam handmatig op het publieke IPv4-adres van de server van je hoster. Vul alleen het adres in, zonder poort. Controleer dat het niet het thuisadres van je internetverbinding is. Verwijder een oude IPv6-verwijzing (AAAA) als die naar de verkeerde server wijst.
3. Vul de drie velden hieronder in. Vervang `jouwnaam` en `30888` door je eigen naam en toegewezen poort.

| Veld | Waarde |
| --- | --- |
| `BENGIE_PUBLIC_URL` | `https://jouwnaam.duckdns.org:30888` in kleine letters, zonder pad of afsluitende slash |
| `BENGIE_DUCKDNS_TOKEN` | Het geheime token bovenaan je DuckDNS-account. Behandel dit net zo vertrouwelijk als je Discord-bot-token. |
| `BENGIE_ACCEPT_LE_TOS` | Vul `1` in als je akkoord gaat met de [voorwaarden van Let’s Encrypt](https://letsencrypt.org/repository/). Hiermee activeer je automatische aanvraag en vernieuwing. |

Laat `BENGIE_HTTP_PORT`, `BENGIE_TLS_CERT` en `BENGIE_TLS_KEY` leeg. BengieBot gebruikt alleen een tijdelijk [TXT-record bij DuckDNS](https://www.duckdns.org/spec.jsp) voor de controle door Let’s Encrypt. Wijzigt je hoster het IP-adres, pas het dan zelf aan bij DuckDNS.

Gebruik je een eigen server met publieke poort 80, een eigen certificaat of een HTTPS-proxy? Kies dan [een andere HTTPS-methode](IP-HTTPS.md) en ga hieronder verder.

#### Aanmelding instellen

[Stel je aanmeldmethode in](#aanmelden-bij-het-dashboard) voordat je de server start. Voor Discord-login gebruik je je eigen Discord-app en de exacte HTTPS-URL gevolgd door `/auth/discord/callback`. Wil je eerst de simulator proberen zonder Discord-account? Vul alleen een uniek `BENGIE_ADMIN_PASSWORD` van 16 tot 512 tekens in en laat alle Discord-velden leeg.

### 3. Starten

1. Klik op **Start**. Bij de eerste start installeert npm de pakketten. De melding `BengieBot klaar` betekent dat het programma draait.
2. Wacht bij de eerste automatische aanvraag ook op `Certificaat actief`. Dit kan enkele minuten duren. Open je eigen `BENGIE_PUBLIC_URL`. In automatische en handmatige TLS-modus stuurt BengieBot gewoon HTTP op dezelfde poort door naar HTTPS.
3. Log in en controleer in het dashboard of je in de testmodus zit of live met Discord verbonden bent. Bewaar bij automatische HTTPS de verborgen map `.bengie-tls/` met je privésleutels op blijvende opslag.

Lukt het niet? Bekijk [HTTPS controleren](IP-HTTPS.md#https-controleren) of [Starten en controleren](#starten-en-controleren).

## Aanmelden bij het dashboard

Kies minstens één van de volgende methoden. Beide kunnen tegelijk actief zijn.

**Discord OAuth2 met serverrechten (aanbevolen)**

1. Open je applicatie in het [Discord Developer Portal](https://discord.com/developers/applications). Vul `DISCORD_CLIENT_ID` en `DISCORD_CLIENT_SECRET` in met de waarden van de OAuth2-applicatie.
2. Voeg bij **OAuth2 → Redirects** je exacte publieke URL plus `/auth/discord/callback` toe, bijvoorbeeld `https://jouwnaam.duckdns.org:30888/auth/discord/callback`. Sla de wijziging op. Zie [Discord over OAuth2 en redirect-URL’s](https://docs.discord.com/developers/topics/oauth2#authorization-code-grant).
3. [Voeg de bot toe aan je server](../README.md#discord-koppelen) en vul `DISCORD_TOKEN` en `DISCORD_GUILD_ID` in. Laat `DISCORD_ADMIN_IDS` leeg. Alleen de eigenaar en leden met **Administrator** of **Server beheren** op die server krijgen dan toegang. De login vraagt alleen de scope [`identify`](https://docs.discord.com/developers/topics/oauth2#shared-resources-oauth2-scopes). De bot controleert de [serverrechten](https://docs.discord.com/developers/topics/permissions).
4. Voor uitsluitend Discord-aanmelding laat je `BENGIE_ADMIN_PASSWORD` leeg in het paneel én in `.env`.

**Discord OAuth2 met vaste gebruikers-ID’s**

Wil je alleen specifieke accounts toelaten of eerst zonder bot-token testen? Vul bij stap 3 in `DISCORD_ADMIN_IDS` hun numerieke gebruikers-ID’s in, gescheiden door komma’s. Zet je eigen ID erbij als je zelf wilt inloggen. Een bestaande lijst blijft werken en vervangt de controle op serverrechten. Om over te stappen op serverrechten maak je dit veld leeg in het paneel én in `.env`, of vul je alleen `manage_guild` in. Combineer `manage_guild` nooit met ID’s.

**Wachtwoord**

Gebruik een uniek `BENGIE_ADMIN_PASSWORD` van 16 tot 512 tekens. Als je alleen deze methode wilt, laat dan alle drie de OAuth-velden leeg.

**Beveilig de serverbestanden.** Het egg verbergt gevoelige velden voor gewone paneelgebruikers. Beheerders en processen in de container kunnen de omgeving lezen. Beperk daarom bestanden, SFTP, opstartinstellingen en back-ups tot vertrouwde beheerders. Houd geheimen buiten het egg, de distributie-zip, de webmap en het startcommando. Zie [Pterodactyl over de zichtbaarheid van variabelen](https://docs.pterodactyl.io/v2/guides/egg-creation/egg-variables).

## De bot verbinden

Met `DISCORD_TOKEN` en `DISCORD_GUILD_ID` verbindt de bot automatisch. Beide zijn verplicht voor Discord-login met serverrechten. Je kunt dan via het dashboard alleen met die server verbinden. Gebruik je een vaste lijst of alleen een wachtwoord? Dan kun je beide botvelden leeg laten om in testmodus te starten. Verbind later via **Instellingen**. De [projecthandleiding](../README.md#discord-koppelen) beschrijft de benodigde Discord-rechten en intents.

## Bijwerken met één zip

1. Controleer of er voldoende schijfruimte is voor de nieuwe bestanden en een reservekopie van de applicatie en `data/`. Bewaar een eigen beveiligde back-up buiten de server, inclusief je eventuele `.env`, `.bengie-tls/` en `tls/`.
2. Open **Instellingen** in het dashboard en upload de ondertekende update-zip van maximaal 25 MiB. Laat het bestand ingepakt. Je kunt de klaargezette update in het dashboard annuleren zolang de server nog draait.
3. Kies **Restart** in Pterodactyl. De bot en het dashboard zijn tijdens de herstart kort offline.
4. Wacht op `BengieBot klaar`. Meld je opnieuw aan en controleer de versie en de Discord-verbinding.

**Via Files** kun je stap 2 ook handmatig uitvoeren. Upload het bestand naar de map `updates/` in de hoofdmap van de server. Maak de map aan als die ontbreekt. Geef het bestand na de upload exact de naam `BengieBot.zip`, zodat het pad `updates/BengieBot.zip` is. Ga daarna verder met stap 3.

Bij de start controleert BengieBot de handtekening, versie, bestandspaden en grootte. Vóór het vervangen van bestanden maakt de updater onder `backups/` een kopie van de te vervangen applicatiebestanden en `data/`. Je instellingen en uploads in `data/`, je `.env` en de mappen `.bengie-tls/` en `tls/` blijven behouden. Het nieuwe startscript controleert of er andere pakketten nodig zijn.

**Start de server na de updatepoging niet?** Lees de foutmelding in de console. Stop de server, verwijder via **Files** alleen `updates/BengieBot.zip` als dit bestand er nog staat en start opnieuw. Als het bestand al verwerkt is, controleer dan de melding en de beschikbare kopieën onder `backups/` voordat je bestanden terugzet.

**Bestaande installatie zonder updater** — Stop de server en vervang na een back-up eenmalig de applicatiebestanden door de uitgepakte volledige release. Behoud `data/`, `.env`, `.bengie-tls/` en `tls/`. Controleer in het paneel het startcommando `sh hosting/start.sh` en pas in de startconfiguratie van het BengieBot-egg de waarde van `done` aan naar `BengieBot klaar`. De melding blijft bij toekomstige versies gelijk.

## Starten en controleren

- De [officiële Node.js 24-image](https://github.com/pterodactyl/generic-eggs/blob/main/nodejs/egg-node-js-generic.json) is `ghcr.io/pterodactyl/yolks:nodejs_24`. Het [startscript](start.sh) controleert minimaal Node.js 24.13. Het stelt `BENGIE_HOSTED=1`, `BENGIE_DATA=./data` en `NODE_ENV=production` in. Wings levert de primaire poort via `SERVER_PORT`. BengieBot luistert binnen de container op `0.0.0.0`.
- Het script voert [`npm ci --omit=dev --no-audit --no-fund`](https://docs.npmjs.com/cli/v11/commands/npm-ci/) uit bij de eerste start en wanneer de pakketbestanden of het platform wijzigen. Daarna start het `node server/index.js`. Upload de volledige release inclusief `dist/` en zonder `node_modules/`. Houd de regeleinden van `hosting/start.sh` op LF.
- Gebruik **Stop** voor een normale afsluiting. Het egg stuurt [`^C` voor SIGINT](https://docs.pterodactyl.io/v2/guides/egg-creation/egg-config-parser). Maak daarna een beveiligde back-up van `data/`, je eventuele `.env` en de TLS-bestanden. Bewaar deze bij elke update en vervang alleen de applicatiebestanden.
- Bij een pakketfout kun je op een gestopte server het bestand `node_modules/.bengie-install` verwijderen en opnieuw starten om de installatie te herhalen.
- Bij **403** controleer je de exacte publieke hostnaam en poort. Controleer bij een proxy ook de headers `Host` en `X-Forwarded-Proto`. Bij een OAuth-fout vergelijk je de redirect in Discord met de publieke URL inclusief poort en callbackpad.
- Test vóór de livekoppeling een welkomstbericht, sla een instelling op en herstart de server. Meld je opnieuw aan en controleer of de instelling behouden bleef. De status **Running** bevestigt dat het programma draait. De Discord-verbinding zie je afzonderlijk in het dashboard.
