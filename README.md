<img src="public/bengie.png" width="104" alt="BengieBot met geel-zwarte jas">

# BengieBot

**[Download de nieuwste basisversie](https://github.com/xBengie/BengieBot/releases/latest)** · [Installeren op Wings](hosting/EGG.md) · [Zelf testen](#eerst-uitproberen) · [Discord en support](https://discord.gg/MS8xuxSxM9)

Kies onder **Assets** de zip met de naam **BengieBot-Basis-…zip**. Deze bevat de broncode, de gebouwde webinterface, het Pterodactyl-egg en de digitale handtekening. De automatisch gegenereerde GitHub-archieven met broncode missen de handtekening en de gebouwde interface.

BengieBot beheert één Discord-server tegelijk. In het Nederlandstalige dashboard kun je alle modules instellen en uitproberen met voorbeeldleden. Voor de **testmodus** heb je geen Discord-account of token nodig.

## Over BengieBot

BengieBot is ontwikkeld door **xBengie**. Via **Systeem → Over BengieBot** en het Discord-commando `/bengiebot` vind je de geïnstalleerde versie, de [nieuwste download](https://github.com/xBengie/BengieBot/releases/latest), [Discord en support](https://discord.gg/MS8xuxSxM9), de [broncode](https://github.com/xBengie/BengieBot) en deze handleiding. Alleen degene die het commando gebruikt ziet het antwoord.

Je kiest bij **Modules** welke van de 13 communityfuncties je gebruikt. Ze staan bij een nieuwe installatie aan. Je instellingen blijven bewaard als je een module uitzet. Bestaande giveaways kunnen nog worden afgerond en open tickets blijven afsluitbaar. Automatische DM’s voor tickets, waarschuwingen en updates hebben elk hun eigen instelling.

## Zelf hosten per community

Elke community kan dezelfde broncode downloaden en op haar eigen host draaien. Gebruik per installatie een eigen Discord-applicatie, eigen aanmeldgegevens, een eigen beheeradres en een eigen gegevensmap. Je hoeft geen centrale BengieBot-dienst te gebruiken. Deel de release-zip met de broncode en het lege configuratievoorbeeld. Houd je eigen `.env`, bot-token, certificaten, gegevensmap en back-ups privé.

## Installatie op Pterodactyl

Met **één publieke TCP-poort** kun je BengieBot en het dashboard samen draaien. Vanaf 26.0.4 kan BengieBot zelf HTTPS aanvragen en vernieuwen met een gratis [DuckDNS-naam](https://www.duckdns.org/). Je hebt geen externe tunnel of centrale BengieBot-dienst nodig.

1. **Uploaden.** Gebruik het [BengieBot-egg](hosting/egg-bengiebot.json). Upload de basis-zip in **Files** en pak hem uit in de hoofdmap van je server.
2. **Instellen.** Maak bij DuckDNS een eigen naam aan en zet de IPv4 handmatig op het publieke IP-adres van je hoster. Vul bij **Startup** of in `.env` je eigen `BENGIE_PUBLIC_URL=https://jouwnaam.duckdns.org:30888` in met de toegewezen poort. Vul ook `BENGIE_DUCKDNS_TOKEN` in. Zet `BENGIE_ACCEPT_LE_TOS=1` als je akkoord gaat met de [voorwaarden van Let’s Encrypt](https://letsencrypt.org/repository/). Stel daarna de [aanmelding](hosting/EGG.md#aanmelden-bij-het-dashboard) in.
3. **Starten.** Klik op **Start**. Wacht bij de eerste aanvraag na `BengieBot klaar` ook op `Certificaat actief`. Open daarna je HTTPS-adres. Bewaar de map `.bengie-tls/` met de privésleutels net zo zorgvuldig als je bot-token.

**Hulp bij het instellen.** Pak de zip ook uit op je eigen pc en dubbelklik op [`hosting/Instellen.html`](hosting/Instellen.html). Deze offline hulp maakt je openbare URL, de exacte Discord-callback, een bot-uitnodiging en een voorbeeld van `.env`. Vul tokens en het clientgeheim alleen op je eigen host in.

Zie de [installatiehandleiding](hosting/EGG.md) voor alle stappen. Gebruik je een kaal IP-adres, eigen certificaat of bestaande HTTPS-proxy? Bekijk dan [de andere HTTPS-opties](hosting/IP-HTTPS.md).

**Inloggen met Discord** werkt standaard met je serverrechten. Vul `DISCORD_CLIENT_ID`, `DISCORD_CLIENT_SECRET`, `DISCORD_TOKEN` en `DISCORD_GUILD_ID` in. Laat `DISCORD_ADMIN_IDS` leeg. Alleen de eigenaar en leden met **Administrator** of **Server beheren** op die server krijgen toegang. [Discord OAuth2](https://docs.discord.com/developers/topics/oauth2) vraagt alleen de scope `identify`. De bot controleert de serverrechten.

Wil je zelf kiezen wie inlogt? Vul dan bij `DISCORD_ADMIN_IDS` één of meer gebruikers-ID’s in, gescheiden door komma’s. Alleen die accounts krijgen via Discord toegang. Een bestaande lijst blijft werken. De waarde `manage_guild` doet hetzelfde als een leeg veld en kan niet met ID’s worden gecombineerd.

Elke toegelaten beheerder krijgt volledig beheer. Laat `BENGIE_ADMIN_PASSWORD` leeg voor uitsluitend Discord-login. Een ingevuld wachtwoord geeft ook zonder Discord toegang. Een sessie duurt maximaal acht uur en eindigt bij uitloggen of herstarten.

Alle beheerders gebruiken hetzelfde dashboard. Ook de testmodus is gedeeld. Verbreek je de live verbinding om te testen, dan gaat de bot voor die Discord-server offline. Voor parallel ontwikkelen kun je de lokale simulator op Windows gebruiken.

## Lokaal starten op Windows

1. Pak de zip uit en installeer zo nodig [Node.js](https://nodejs.org/en/download) 24.13 of hoger met npm.
2. Dubbelklik in de projectmap op **Start BengieBot.cmd**. Bij de eerste start haalt de launcher de benodigde pakketten op. Hiervoor heb je internet nodig.
3. Open [het dashboard op deze computer](http://127.0.0.1:3010). Controleer of **Testmodus** actief is.
4. Laat het terminalvenster open. Je browser mag dicht. Stop de bot via **Instellingen → Bot en dashboard stoppen** of druk in de terminal op `Ctrl+C`.

Wil je de bot dag en nacht gebruiken? Dan moet de computer aan blijven en de bot verbonden blijven met Discord. De beheerinterface luistert alleen op deze computer. **Iedereen met toegang tot dit lokale dashboard kan beheeracties uitvoeren.** Gebruik het op een vertrouwde computer en stel de poort niet open via een tunnel of router.

## Eerst uitproberen

Open **Modules**, stel de gewenste opties in en sla ze op. Gebruik daarna het **Testcentrum** en de acties op de modulepagina's. In deze omgeving stuurt BengieBot geen berichten of wijzigingen naar Discord.

Een korte praktijktest met de oorspronkelijke voorbeeldgegevens werkt als volgt.

1. Simuleer dat **Noah** lid wordt via **Zara**. Controleer het welkomstbericht, de automatische rol en Zara's uitnodigingen.
2. Simuleer **70 berichten** van Zara. Met 15 XP per bericht en 100 XP per level levert dit 1.050 XP, level 10 en twee beloningsrollen op. Een simulatie telt elk bericht als een apart geldig XP-moment.
3. Start een giveaway met minimaal level 5 en één actieve uitnodiging. Laat Noah en Zara meedoen. Alleen Zara voldoet aan beide eisen. Beëindig de giveaway en controleer de uitslag.
4. Open een supportticket, vul de vraag in en sluit het ticket. Bekijk het transcript. Probeer ook een keuzerol, een suggestie met stemming en een waarschuwing uit.

In de **testmodus** simuleert BengieBot onder meer DM-bezorging, kanaaltoegang en het verwijderen van berichten. Voor controle van echte Discord-rechten, vormgeving en DM-bezorging gebruik je een aparte Discord-testserver. De testomgeving en elke live server hebben eigen instellingen, uploads en geschiedenis. Je kunt de voorbeeldgegevens herstellen bij **Instellingen**.

## Discord koppelen

1. Maak in het [Discord Developer Portal](https://discord.com/developers/applications) een applicatie aan voor BengieBot. Open **Bot** en kopieer het bottoken. Behandel dit als een wachtwoord. Deel het nooit in een chat of schermafbeelding.
2. Schakel op dezelfde pagina onder **Privileged Gateway Intents** de opties **Server Members Intent** en **Message Content Intent** in. Sla op. Discord kan hiervoor [aanvullende goedkeuring vragen](https://docs.discord.com/developers/events/gateway#privileged-intents).
3. Kies onder **Installation** voor **Guild Install** met de scopes `bot` en `applications.commands`. Selecteer de benodigde rechten uit de tabel hieronder. Kopieer de installatielink en voeg de bot toe aan je server. Zie ook [Discords installatiegids](https://docs.discord.com/developers/quick-start/getting-started).
4. Zet in de Discord-app de ontwikkelaarsmodus aan. Klik met rechts op het serverpictogram en kies **Server-ID kopiëren**. [Discord toont waar je deze instelling vindt](https://support.discord.com/hc/nl/articles/206346498-Waar-kan-ik-mijn-gebruiker-server-bericht-ID-vinden).
5. Gebruik je Discord-login met serverrechten? Vul het bottoken en server-ID bij **Startup** of in `.env` in en herstart de server. BengieBot verbindt automatisch met die server. Bij een lokale installatie of handmatige verbinding vul je beide gegevens in via **Instellingen** in het dashboard. Na het verbinden registreert de bot de slashcommando's en hebben acties **echt effect**.
6. Controleer de modules en wijs de echte Discord-kanalen en rollen toe. Publiceer de ticketknoppen, keuzerollen en losse embeds die je wilt gebruiken. Controleer daarna het **Activiteitenlog** op fouten.

Een token dat je via het dashboard invoert, gebruikt de bot alleen in het geheugen. Na een herstart verbind je opnieuw. Heb je per ongeluk een token gedeeld? Kies **Reset Token** in het Developer Portal en verbind met het nieuwe token.

### Botrechten

Geef de bot alleen de rechten die je gebruikt. Controleer ook de afzonderlijke kanalen en categorieën. Plaats de hoogste rol van BengieBot **boven** de rollen die hij uitdeelt en boven de leden die hij moet kunnen modereren. Zie [Discords uitleg over rechten en rolvolgorde](https://docs.discord.com/developers/topics/permissions#permission-hierarchy).

| Gebruik | Rechten van de bot |
| --- | --- |
| Berichten, embeds, bijlagen en logs | Kanalen bekijken, berichten versturen, berichtgeschiedenis lezen, links insluiten en bestanden bijvoegen |
| Uitnodigingen volgen | Server beheren. Geef ook Kanalen beheren waar nieuwe uitnodigingen worden gemaakt |
| Levelrollen, automatische rollen en keuzerollen | Rollen beheren |
| Kanalen maken en zichtbaarheid beheren | Kanalen bekijken, Kanalen beheren en Rollen beheren. Voor spraakkanalen en tellers ook Verbinden (Connect) |
| Bestaande tellers bijwerken | Kanalen bekijken en Kanalen beheren voor de gekozen spraakkanalen |
| Tickets | Kanalen beheren en rollen beheren voor de toegang. Zorg dat de gekozen tagrol kan worden vermeld |
| Purge | Berichten beheren in het doelkanaal |
| Time-out, kick en ban | Respectievelijk leden modereren, leden verwijderen en leden verbannen |

Gebruik aparte besloten kanalen voor transcripten en moderatielogs. Gebruik voor automatische rollen, levelbeloningen en keuzerollen alleen gewone ledenrollen. BengieBot blokkeert onder meer beheerrollen, ticketteamrollen en rollen die via de bot DM's mogen sturen.

## Modules instellen

**Basis instellen** verschijnt bovenaan een actieve module als er nog kanalen ontbreken. Sla je wijzigingen op, controleer de voorgestelde kanalen en bevestig. BengieBot maakt de kanalen aan en koppelt ze. Bestaande koppelingen blijven staan. Dit werkt bij Welkom, Giveaways, Invites, Chatlevels, Keuzerollen, Tickets, Suggesties, Moderatie en Embeds. Publiceer je panelen en embeds daarna zelf.

**Nieuwe rol** vind je onderaan bij Automatische rollen, Keuzerollen, Chatlevels, Tickets en Privéberichten. Vul een naam in, kies een kleur en klik op **Rol aanmaken**. De rol krijgt geen extra rechten of leden. Kies daarna in de module waarvoor je de rol wilt gebruiken en sla op. BengieBot heeft **Rollen beheren** nodig en kan alleen rollen onder zijn eigen hoogste rol uitdelen.

**Serverstats** kan ook spraakkanalen maken. Kies eventueel een bestaande categorie. Met **Tellerkanalen maken** maak en koppel je alle ontbrekende tellers tegelijk. Zet de tellers die je wilt overslaan eerst uit. Voor een gewone gespreksruimte vul je onder **Gewoon spraakkanaal** een naam en gebruikerslimiet van 0 tot 99 in. Met 0 stel je geen limiet in. Klik op **Spraakkanaal maken**.

Nieuwe kanalen zijn standaard **Privé**. De bot, de servereigenaar en leden met Administrator of aparte toegang kunnen ze zien. Bij **Kanalen voor deze module** kun je door BengieBot aangemaakte kanalen later **Openbaar maken** of **Privé maken**. Controleer eerst of bestaande berichten gedeeld mogen worden. Moderatielogs, invitelogs, transcripten en de aangemaakte ticketcategorie blijven hier privé.

| Module | Werking |
| --- | --- |
| Welkom | Kies een kanaal en stel de embed samen. Gebruik `{user}` voor een vermelding, `{username}` voor de gebruikersnaam, `{server}` voor de servernaam en `{count}` voor het ledenaantal. |
| Automatische rollen | Kies de rollen voor nieuwe leden. Als de server toelatingsvragen gebruikt, wacht de bot tot het lid de controle heeft afgerond. |
| Chatlevels | Kies XP per bericht, wachttijd in seconden, XP per level, beloningsrollen en eventueel een aankondigingskanaal. Laat de rol leeg en vul een naam in om de bot zelf een rol te laten maken. Dat kan vooraf of bij het bereiken van het level. Een wijziging van XP per level werkt ook door in bestaande levels. |
| Invites | De bot telt actieve uitnodigingen vanaf het moment dat hij ze kan volgen. Bij vertrek van een uitgenodigd lid daalt de teller. Discord meldt bij een join geen uitnodigingscode. BengieBot vergelijkt gebruikstellers en toont een onbekende uitnodiger als de herkomst onduidelijk is, bijvoorbeeld bij gelijktijdige joins of verlopen links. |
| Giveaways | Kies kanaal, prijs, duur in minuten, aantal winnaars en eventueel een minimumlevel en aantal actieve uitnodigingen. De knop **Meedoen** geeft een privéantwoord. Voorwaarden gelden bij aanmelden en bij de trekking. De bot controleert elke 30 seconden de eindtijden en zet de uitslag in het oorspronkelijke bericht. Na uitval verwerkt hij verstreken eindtijden zodra hij weer verbonden is. |
| Tickets | Stel een paneelkanaal en transcriptkanaal in. Maak maximaal 25 categorieën met elk maximaal 5 vragen, toegangsrollen en een optionele tagrol. Voeg de tagrol ook toe aan de toegangsrollen als die het gesprek moet kunnen lezen. Elk lid kan 3 tickets tegelijk open hebben. Wijzigingen in teamtoegang gelden ook voor open tickets. |
| Keuzerollen | Publiceer een embed met maximaal 25 rolknoppen. Nogmaals klikken verwijdert de gekozen rol. |
| Serverstats | Koppel voor totaal, mensen en bots elk een eigen spraakkanaal of laat BengieBot ze maken. Gebruik `{count}` in de naam. De bot ververst de namen ongeveer elke 6 minuten. Je kunt ook handmatig verversen. |
| Embeds | Publiceer een bericht één keer. Bij volgende opgeslagen wijzigingen werkt BengieBot het bericht automatisch bij. Dit geldt ook voor de ticket- en keuzerolpanelen. |
| Suggesties | Kies een suggestiekanaal en een uitkomstkanaal. Leden kunnen een tekstbericht plaatsen of `/suggestie` gebruiken. Ze stemmen met de knoppen. Dezelfde knop trekt de stem in. Na beoordeling gaat het besluit naar het uitkomstkanaal. |
| Privéberichten | Kies welke extra rollen het commando `/dm` mogen gebruiken. Controleer de ontvanger voor verzending. |
| Moderatie | Kies een logkanaal en bepaal of waarschuwingen ook per DM gaan. Het dashboard toont de recentste 1.000 moderatie- en purgeacties. |
| Purge | Selecteer het kanaal en het maximum per actie, van 1 tot 100. BengieBot controleert dat aantal recente berichten en slaat vastgezette berichten en berichten ouder dan [twee weken](https://docs.discord.com/developers/resources/message#bulk-delete-messages) over. |

**Ticket sluiten** archiveert eerst een tekstbestand in het transcriptkanaal. Mislukt dat, dan blijft het ticket open. Als je DM-bezorging hebt aangezet, probeert de bot vervolgens het bestand aan de opener te sturen. Bij geblokkeerde DM's verschijnt een waarschuwing. Na archivering verwijdert de bot het ticketkanaal. Het dashboard toont bij zeer lange gesprekken de eerste 100 kB. In Discord wordt de volledige tekst zo nodig over bestanden verdeeld. Het transcript bevat verwijzingen naar bijlagen. Bewaar belangrijke bestanden afzonderlijk.

### Randkleuren van embeds

Klik op de kleurkiezer, kies een kleurstaal of typ een zescijferige hexcode. De standaardkleur van BengieBot is `#F4DF47`. Bij een welkomstbericht, keuzerollen, het ticketpaneel en losse embeds zie je de verandering in het voorbeeld. Sla op om gepubliceerde panelen en losse embeds bij te werken. Voor het eerste bericht in een geopend ticket kun je apart een kleur kiezen.

Bij Giveaways en Moderatie vind je **Embedkleuren** in de instellingen van de module. Daar kies je de kleur per bericht of uitkomst. Ook de verschillende suggestiestatussen en de ranglijsten van Invites en Chatlevels hebben een eigen kleurinstelling.

### Botprofiel, beschrijving en afbeeldingen

Open **Botprofiel** en schrijf bij **Botbeschrijving** maximaal 400 tekens. Kies **Alleen beschrijving publiceren** om de [applicatiebeschrijving](https://docs.discord.com/developers/resources/application#edit-current-application) bij te werken. De naam en afbeeldingen op Discord blijven dan gelijk. Met **Toepassen op Discord** publiceer je het hele profiel. In de simulator kies je **Profiel testen**.

De standaardafbeeldingen zijn [het BengieBot-icoon](public/bengie.png) en [de pixelbanner](public/banner.png). Je kunt kiezen tussen **Met jas** en **Alleen hoofd**. Met **Bengie-stijl herstellen** zet je het standaardicoon en de banner terug.

Sleep je afbeeldingen naar de uploadvakken of selecteer ze via de bestandskiezer. Gebruik bij voorkeur een vierkante foto en een banner van 1200 × 480 pixels. Kies **Uitsnede aanpassen**, versleep de afbeelding en zoom in. Sla de wijzigingen op en synchroniseer het profiel met Discord. Deze wijziging geldt voor het botaccount op alle servers waar dat account actief is.

De beheerinterface accepteert PNG, JPG, WebP en GIF tot 8 MB en 32 megapixels per bestand. Uploads worden als stilstaand WebP-bestand opgeslagen. Bij een embed kun je ook een eigen banner en miniatuur kiezen of een HTTPS-afbeeldingslink invoeren.

## Slashcommando's in Discord

De velden tussen vierkante haken zijn optioneel. Toegang tot een opdracht hangt ook af van de ingestelde Discord-kanaalrechten en of de module aanstaat.

| Commando | Wie kan dit gebruiken? |
| --- | --- |
| `/bengiebot` | Iedereen. Toont de versie, ontwikkelaar en vier links in een privéantwoord, ook als alle communitymodules uitstaan |
| `/level` en `/invites` | Leden zien hun eigen score en de top tien |
| `/suggestie tekst` | Leden |
| `/uitkomst id status [reden]` | Leden met Berichten beheren |
| `/dm lid bericht` | Leden met Server beheren of een ingestelde DM-rol |
| `/warn lid reden` | Leden met Leden modereren |
| `/timeout lid minuten reden` | Leden met Leden modereren. Maximaal 28 dagen |
| `/kick lid reden` | Leden met Leden verwijderen |
| `/ban lid reden` | Leden met Leden verbannen |
| `/purge aantal [kanaal]` | Leden met Berichten beheren in het doelkanaal |

## Updates en meldingen

Open **Instellingen → Updatemeldingen**. De [vaste GitHub-link](https://docs.github.com/en/repositories/releasing-projects-on-github/linking-to-releases) naar `bengiebot.json` staat al ingevuld. Live controleert de bot deze openbare link iedere zes uur. Maak de link leeg en sla op om de controle uit te schakelen. De simulator controleert alleen op verzoek. Bij een controle ziet GitHub onder meer het IP-adres van de host. BengieBot stuurt geen Discord-tokens, server-ID's of ledenlijsten mee.

Wil je een DM? Schakel dit afzonderlijk in voor je live server. Bij een nieuwe ondertekende versie verschijnt er een melding in het dashboard. Als de DM-optie aanstaat, probeert BengieBot de eigenaar van de Discord-server **één keer per versie** te bereiken, met versienummer, wijzigingen en downloadknop. Bij een geblokkeerde DM verschijnt een waarschuwing in het activiteitenlog. De testmodus simuleert deze DM.

1. Maak een eigen back-up. Download de nieuwe **BengieBot-Basis-…zip** via de releasepagina of de DM.
2. Upload het ingepakte bestand onder **Instellingen → Updates**. De bot accepteert alleen nieuwere, geldig ondertekende pakketten van dezelfde uitgever. Annuleren kan tot de herstart.
3. Herstart via Pterodactyl of sluit lokaal af en open **Start BengieBot.cmd** opnieuw. De updater controleert het pakket nogmaals en maakt in `backups/` een kopie van de te vervangen programmabestanden en de gegevensmap. Instellingen, geschiedenis, eigen uploads en `.env` blijven behouden. Eigen wijzigingen in programmabestanden kunnen worden overschreven.
4. Controleer het versienummer en het activiteitenlog. Zie [herstel bij een mislukte update](hosting/EGG.md#bijwerken-met-één-zip). Bescherm ook je back-ups en verwijder oude kopieën wanneer ze niet meer nodig zijn.

Onder **Instellingen → Updates** kun je op een ongewijzigde installatie het schone basispakket opnieuw downloaden. De server controleert elk bestand tegen de ondertekende bestandslijst. De openbare route `/api/health` toont alleen de applicatienaam, versie, bereikbaarheid, testmodus en verbindingsstatus. Alle beheerfuncties vereisen op de host een beheerderssessie.

## Ontwikkelen en testen

Voer de opdrachten in PowerShell uit vanuit de projectmap. Draai één instantie tegelijk met dezelfde gegevensmap.

| Opdracht | Doel |
| --- | --- |
| `npm.cmd ci` | Installeer de vastgelegde pakketversies bij een nieuwe installatie |
| `npm.cmd run dev` | Start Vite en de bot op dezelfde lokale poort. De webinterface vernieuwt tijdens het bewerken. Bij serverwijzigingen start Node opnieuw |
| `npm.cmd test` | Draai de geautomatiseerde tests zonder Discord-token |
| `npm.cmd run test:ui` | Bouw de interface en test 20 pagina’s met Microsoft Edge in een aparte gegevensmap. Stel eventueel `BROWSER_PATH` in voor een andere Chromium-browser |
| `npm.cmd run test:install` | Test de offline installatiehulp op desktop- en telefoonformaat |
| `npm.cmd run test:https` | Controleer de gehoste aanmelding lokaal met Edge en een tijdelijk testcertificaat. Vereist OpenSSL |
| `npm.cmd run release` | Bouw als uitgever met de originele privésleutel het ondertekende pakket voor een nieuwe release |
| `npm.cmd run build` | Bouw de webinterface in `dist` |
| `npm.cmd start` | Start de bot met de gebouwde interface |

Als je zowel `DISCORD_TOKEN` als `DISCORD_GUILD_ID` als omgevingsvariabele meegeeft, probeert BengieBot bij het starten automatisch te verbinden. Dit geldt ook voor `npm.cmd run dev`. Laat beide variabelen weg om in de simulator te starten. Bewaar geheimen buiten de broncode. Met `PORT` kun je de standaardpoort 3010 wijzigen.

### Een versie uitbrengen als uitgever

De huidige uitgever is [xBengie/BengieBot](https://github.com/xBengie/BengieBot). Alleen de uitgever met de bijbehorende privésleutel kan geldige updates maken. Bewaar een aparte, beveiligde back-up van `%LOCALAPPDATA%\BengieBot-publisher\release-private.pem`. Deel die sleutel nooit. In de repository staat alleen de publieke controlesleutel.

1. Verhoog het versienummer, bijvoorbeeld met `npm.cmd version patch --no-git-tag-version`. Werk de documentatie bij en draai de tests.
2. Voer `npm.cmd run release -- --notes "Korte uitleg van de wijzigingen"` uit op de computer met de sleutel. Controleer de bestanden in `release/`.
3. Commit de broncode en push de geteste versie. Maak op GitHub een release bij de juiste commit met tag `v` gevolgd door de exacte versie, bijvoorbeeld `v26.0.4`.
4. Voeg **BengieBot-Basis-26.0.4.zip** en **bengiebot.json** uit `release/` samen toe. Gebruik de werkelijke bestandsnaam uit je build. Voeg desgewenst ook `hosting/egg-bengiebot.json` als los bestand toe. Publiceer als nieuwste stabiele versie. Test de link en kies **Nu controleren** in het dashboard.

### Gegevens en back-ups

Bewaar op je host `data/`, je eventuele `.env` en bij automatische HTTPS de verborgen map `.bengie-tls/`. Neem ze mee in je eigen beveiligde back-up, ook bij een verhuizing. Gebruik je een eigen certificaat, bewaar dan ook `tls/` of je zelfgekozen certificaatmap.

Open in Windows Verkenner `%LOCALAPPDATA%\BengieBot`. De map `test` bevat de simulatie. Elke gekoppelde server heeft een eigen map met het server-ID. In elke map staan de instellingen en geschiedenis in `state.json` en de afbeeldingen onder `uploads`. Met `BENGIE_DATA` kies je een andere hoofdmap.

Stop de bot voor je een back-up maakt of terugzet en kopieer de hele gegevensmap. Beperk de toegang. De bestanden kunnen namen, leden-ID's, moderatieredenen, ticketantwoorden en transcripttekst bevatten. De logs in Discord blijven afzonderlijk in de kanalen staan.
