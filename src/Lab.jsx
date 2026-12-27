import React, { useState } from 'react'
import {
  FlaskConical,
  Plug,
  Unplug,
  RotateCcw,
  ArrowRight,
  ThumbsDown,
  ThumbsUp,
  Settings,
  ExternalLink,
  ShieldCheck,
} from 'lucide-react'
import {
  useApp,
  Head,
  Card,
  BadgeIcon,
  Btn,
  Input,
  Member,
  Select,
  Empty,
  Preview,
  nav,
  keys,
} from './ui.jsx'
import { CommandForm } from './Editor.jsx'
import Updates from './Updates.jsx'

export function SettingsPage() {
  const {
    test,
    online,
    catalog,
    guildId,
    request,
    busy,
    hosted,
    logout,
    adminName,
    savedConnection,
    guildAccess,
    https,
  } = useApp()
  const [token, tokenSet] = useState(''),
    [id, idSet] = useState('')
  function connect() {
    request(
      'connect',
      { token, guildId: id.trim() },
      'Verbind BengieBot met deze server en registreer de slashcommando’s. Acties hebben dan echt effect op Discord.',
    ).then(() => tokenSet(''))
  }
  return (
    <>
      <Head id="settings" />
      <div className="columns">
        <div className="stack">
          <Card
            title="Discord-verbinding"
            icon={Plug}
            extra={<span className="chip">{test ? 'Testmodus' : online ? 'Online' : 'Offline'}</span>}
          >
            {test ? (
              <>
                {savedConnection && (
                  <>
                    <Btn
                      primary
                      icon={Plug}
                      onClick={() =>
                        request(
                          'reconnect',
                          {},
                          'De ingestelde Discord-verbinding starten? De bot gaat live.',
                        )
                      }
                    >
                      Opnieuw verbinden met Discord
                    </Btn>
                    <small>
                      {guildAccess
                        ? 'Deze installatie is gekoppeld aan één Discord-server.'
                        : 'Je kunt ook handmatig met andere gegevens verbinden.'}
                    </small>
                  </>
                )}
                {!guildAccess && (
                  <>
                    <Input
                      label="Server-ID"
                      value={id}
                      onChange={idSet}
                      inputMode="numeric"
                      placeholder="Kopieer het ID van je Discord-server"
                      autoComplete="off"
                    />
                    <Input
                      label="Bot-token"
                      value={token}
                      onChange={tokenSet}
                      placeholder="Plak je bot-token"
                      type="password"
                      autoComplete="new-password"
                      hint="Alleen in het geheugen. Na een herstart verbind je opnieuw."
                    />
                    <Btn primary icon={Plug} disabled={!token.trim() || !id.trim()} onClick={connect}>
                      {busy ? 'Bezig…' : 'Verbinden met Discord'}
                    </Btn>
                  </>
                )}
              </>
            ) : (
              <>
                <strong>{catalog.name}</strong>
                <small>Server-ID {guildId}</small>
                <p>
                  Je acties hebben nu effect op Discord. Verbreek de verbinding om terug te gaan naar de
                  lokale testomgeving.
                </p>
                <Btn
                  icon={Unplug}
                  danger
                  onClick={() =>
                    request(
                      'disconnect',
                      {},
                      'Verbinding stoppen? De live bot gaat offline en je opent de testomgeving.',
                    )
                  }
                >
                  Verbinding verbreken
                </Btn>
              </>
            )}
          </Card>
          {test && (
            <Card title="Testgegevens" icon={FlaskConical}>
              <p>
                De simulator en elke Discord-server bewaren hun eigen instellingen. Herstellen vervangt alleen
                de lokale testgegevens.
              </p>
              <Btn
                danger
                icon={RotateCcw}
                onClick={() =>
                  request(
                    'reset',
                    {},
                    'Alle huidige testinstellingen en testresultaten vervangen door de voorbeeldgegevens?',
                  )
                }
              >
                Voorbeeldgegevens herstellen
              </Btn>
            </Card>
          )}
          {hosted ? (
            <Card title="Dashboard en hosting">
              <p>Je bent ingelogd als {adminName}. Herstart de bot en het dashboard via je hostingpaneel.</p>
              {guildAccess && (
                <p>
                  De servereigenaar en iedereen met ‘Server beheren’ of ‘Administrator’ op deze Discord-server
                  kunnen via Discord inloggen. BengieBot controleert deze rechten opnieuw bij wijzigingen.
                </p>
              )}
              <Btn onClick={logout}>Uitloggen</Btn>
            </Card>
          ) : (
            <Card title="BengieBot stoppen">
              <p>Sluit de lokale server en de bot af. Je instellingen blijven bewaard.</p>
              <Btn
                danger
                icon={Unplug}
                onClick={() => request('shutdown', {}, 'BengieBot stoppen en het dashboard afsluiten?')}
              >
                Bot en dashboard stoppen
              </Btn>
            </Card>
          )}
          {hosted && https && (
            <Card
              title="HTTPS"
              icon={ShieldCheck}
              extra={
                <span className="chip">
                  {https.method === 'proxy'
                    ? 'Via hoster'
                    : https.method === 'file'
                      ? 'Eigen certificaat'
                      : 'Automatisch'}
                </span>
              }
            >
              <a href={https.website} className="textlink" style={{ overflowWrap: 'anywhere' }}>
                {https.website}
              </a>
              {https.expires ? (
                <>
                  <p>
                    Let’s Encrypt via {https.method === 'dns-01' ? 'DuckDNS' : 'poort 80'}. Geldig tot{' '}
                    {new Date(https.expires).toLocaleString('nl-NL')}.
                  </p>
                  <small>
                    Automatisch verlengen vanaf {new Date(https.renew).toLocaleString('nl-NL')}. De bot blijft
                    online.
                  </small>
                  {https.warning && <p role="alert">{https.warning}</p>}
                </>
              ) : (
                <p>
                  {https.method === 'proxy'
                    ? 'De HTTPS-proxy verzorgt de beveiligde verbinding. De hoster beheert het certificaat.'
                    : 'Deze server gebruikt je eigen certificaatbestanden. Herstart na het vervangen van het certificaat.'}
                </p>
              )}
            </Card>
          )}
        </div>
        <div className="stack">
          <Updates />
          <Card title="Discord instellen">
            <ol className="steps">
              <li>
                Maak een bot in het{' '}
                <a
                  target="_blank"
                  rel="noreferrer"
                  className="textlink"
                  href="https://discord.com/developers/applications"
                >
                  Developer Portal <ExternalLink size={14} />
                </a>
                .
              </li>
              <li>
                Zet bij Bot de opties <b>Server Members Intent</b> en <b>Message Content Intent</b> aan.
              </li>
              <li>
                Installeer de bot op je server met <code>bot</code> en <code>applications.commands</code>. De
                benodigde rechten staan per module in README.md.
              </li>
              <li>Zet de rol van BengieBot boven de rollen die hij mag uitdelen of modereren.</li>
              <li>
                Kopieer je server-ID via de ontwikkelaarsmodus in Discord. Verbind en stel de echte kanalen en
                rollen in.
              </li>
            </ol>
            <small>
              {hosted
                ? 'Voor automatisch verbinden na een herstart stel je DISCORD_TOKEN en DISCORD_GUILD_ID in op de server.'
                : 'Het beheerpaneel is bedoeld voor vertrouwd lokaal gebruik. Iedereen met toegang tot dit paneel kan de bot beheren.'}
            </small>
          </Card>
        </div>
      </div>
    </>
  )
}
export function Lab() {
  const { test, state, catalog, act } = useApp()
  const path = location.hash.split('/')
  const [scene, setScene] = useState([...keys, 'profile'].includes(path[1]) ? path[1] : 'welcome')
  const [userId, user] = useState('110'),
    [inv, invite] = useState('101')
  const [count, num] = useState(10),
    [target, setTarget] = useState(path[2] || '')
  const [answers, answer] = useState({}),
    [text, write] = useState(''),
    [out, show] = useState(null)
  if (!test)
    return (
      <>
        <Head id="test" />
        <Card title="Live verbonden">
          <p>
            Om de simulator te openen moet je eerst de verbinding met Discord verbreken. Je live instellingen
            blijven bewaard.
          </p>
          <a className="textlink" href="#settings">
            Verbinding beheren <ArrowRight size={16} />
          </a>
        </Card>
      </>
    )
  const c = state.config[scene]
  const g = state.giveaways.filter((g) => g.result === null)
  const active = g.find((t) => t.id === target) || g[0]
  const cat =
    state.config.tickets.categories.find((c) => c.id === target) || state.config.tickets.categories[0]
  const item = state.config.embeds.items.find((c) => c.id === target) || state.config.embeds.items[0]
  const m = state.members[userId]
  const name = catalog.members.find((u) => u.id === userId)?.name
  const roles = state.testMemberRoles[userId] || []
  const shouldPick = !['stats', 'profile', 'embeds', 'dm', 'moderation', 'purge'].includes(scene)
  async function run(type, payload) {
    const r = await act(type, payload)
    if (r) show(r)
    return r
  }
  function change(key) {
    setScene(key)
    setTarget('')
    show(null)
    answer({})
    history.replaceState(null, '', '#test/' + key)
  }
  return (
    <>
      <Head id="test">
        <a className="btn" href="#settings">
          <Settings size={16} />
          Testgegevens
        </a>
      </Head>
      <div className="notice row">
        <FlaskConical size={18} />
        <span>Lokale simulator met voorbeeldleden. Er gaat niets naar Discord.</span>
      </div>
      <div className="columns">
        <div className="stack">
          <Card
            title="Scenario"
            extra={
              <a className="textlink" href={'#' + scene}>
                Instellen <ArrowRight size={15} />
              </a>
            }
          >
            <Select
              label="Module"
              value={scene}
              options={[...keys, 'profile'].map((id) => ({ id, name: nav[id][0] }))}
              onChange={change}
            />
            {c.enabled === false && (
              <p className="notice">Deze module staat uit. Zet hem aan via Instellen.</p>
            )}
            {shouldPick && (
              <Member
                label="Testlid"
                value={userId}
                onChange={(id) => {
                  user(id)
                  show(null)
                }}
              />
            )}
            {['welcome', 'invites', 'autorole'].includes(scene) && (
              <>
                <Member label="Uitgenodigd door" placeholder="Onbekend" value={inv} onChange={invite} />
                <p>
                  Bij binnenkomst test je het welkomstbericht, de automatische rollen en de uitnodiging
                  tegelijk.
                </p>
                <div className="row wrap">
                  <Btn primary onClick={() => run('test.join', { userId, inviterId: inv })}>
                    Lid laten toetreden
                  </Btn>
                  <Btn onClick={() => run('test.leave', { userId })}>Lid laten vertrekken</Btn>
                </div>
              </>
            )}
            {scene === 'levels' && (
              <>
                <Input
                  label="Aantal berichten"
                  type="number"
                  min={1}
                  max={1000}
                  value={count}
                  onChange={num}
                  hint="Elk bericht telt als een apart geldig XP-moment."
                />
                <Btn primary onClick={() => run('test.message', { count, userId })}>
                  Berichten simuleren
                </Btn>
              </>
            )}
            {scene === 'giveaways' &&
              (active ? (
                <>
                  <Select
                    label="Actieve giveaway"
                    value={active.id}
                    onChange={setTarget}
                    options={g.map((t) => ({ id: t.id, name: t.prize }))}
                  />
                  <p>
                    Minimaal level {active.minLevel} en {active.minInvites} actieve invites.
                  </p>
                  <Btn primary onClick={() => run('test.participate', { id: active.id, userId })}>
                    Meedoen
                  </Btn>
                </>
              ) : (
                <a className="textlink" href="#giveaways">
                  Start eerst een giveaway <ArrowRight size={16} />
                </a>
              ))}
            {scene === 'roles' && (
              <div className="row wrap">
                {c.options.length ? (
                  c.options.map((o) => (
                    <Btn
                      primary={roles.includes(o.roleId)}
                      key={o.roleId}
                      onClick={() => run('test.role', { userId, roleId: o.roleId })}
                    >
                      {o.label}
                    </Btn>
                  ))
                ) : (
                  <p>Maak eerst een keuzerol.</p>
                )}
              </div>
            )}
            {scene === 'tickets' &&
              (cat ? (
                <>
                  <Select
                    label="Ticketcategorie"
                    value={cat.id}
                    onChange={(v) => {
                      setTarget(v)
                      answer({})
                    }}
                    options={c.categories}
                  />
                  {cat.questions.map((q, i) => (
                    <Input
                      key={i}
                      label={q}
                      area
                      rows="2"
                      maxLength={1000}
                      value={answers[i] || ''}
                      onChange={(v) => answer({ ...answers, [i]: v })}
                    />
                  ))}
                  <Btn
                    primary
                    onClick={() =>
                      run('test.ticket', {
                        userId,
                        categoryId: cat.id,
                        answers: cat.questions.map((_, i) => answers[i] || ''),
                      })
                    }
                  >
                    Ticket openen
                  </Btn>
                  {state.tickets
                    .filter((t) => t.userId === userId && t.status === 'open')
                    .map((t) => (
                      <Btn small key={t.id} onClick={() => run('ticket.close', { id: t.id })}>
                        #{t.id} sluiten en transcript maken
                      </Btn>
                    ))}
                </>
              ) : (
                <p>Maak eerst een categorie.</p>
              ))}
            {scene === 'suggestions' && (
              <>
                <Input area label="Suggestie" maxLength={2000} value={text} onChange={write} />
                <Btn
                  primary
                  disabled={!text.trim()}
                  onClick={async () => {
                    if (await run('test.suggest', { userId, text })) write('')
                  }}
                >
                  Suggestie indienen
                </Btn>
                {state.suggestions
                  .filter((s) => s.status === 'open')
                  .map((s) => (
                    <div key={s.id} className="subbox">
                      <strong>{s.text}</strong>
                      <div className="row">
                        <Btn
                          small
                          icon={ThumbsUp}
                          primary={s.up.includes(userId)}
                          onClick={() => run('test.vote', { userId, id: s.id, vote: 'up' })}
                        >
                          {s.up.length}
                        </Btn>
                        <Btn
                          small
                          icon={ThumbsDown}
                          primary={s.down.includes(userId)}
                          onClick={() => run('test.vote', { userId, id: s.id, vote: 'down' })}
                        >
                          {s.down.length}
                        </Btn>
                      </div>
                    </div>
                  ))}
              </>
            )}
            {scene === 'stats' && (
              <Btn primary onClick={() => run('stats.sync', {})}>
                Tellers bijwerken
              </Btn>
            )}
            {scene === 'profile' && (
              <Btn primary onClick={() => run('profile.sync', {})}>
                Profiel testen
              </Btn>
            )}
            {scene === 'embeds' &&
              (item ? (
                <>
                  <Select label="Embed" options={c.items} value={item.id} onChange={setTarget} />
                  <Btn primary onClick={() => run('panel.publish', { key: 'embeds', id: item.id })}>
                    Publicatie testen
                  </Btn>
                </>
              ) : (
                <p>Maak eerst een embed aan.</p>
              ))}
          </Card>
          {['moderation', 'dm', 'purge'].includes(scene) && (
            <CommandForm key={scene} id={scene} execute={run} max={c.max} />
          )}
        </div>
        <div className="stack">
          <Card title="Testresultaat" icon={FlaskConical}>
            {!out ? (
              <Empty>Voer een actie uit om de reactie te bekijken.</Empty>
            ) : (
              <>
                <p>{out.message}</p>
                {out.embed && <Preview cfg={out.embed} privateReply={scene === 'giveaways'} />}
                {out.transcript && <textarea value={out.transcript} readOnly rows="9" />}
                {out.channels?.map((ch) => (
                  <strong key={ch.id}>{ch.name}</strong>
                ))}
              </>
            )}
          </Card>
          {shouldPick && (
            <Card title={name}>
              <div className="row wrap">
                <span className="chip">Level {Math.floor((m?.xp || 0) / state.config.levels.perLevel)}</span>
                <span className="chip">{m?.xp || 0} XP</span>
                <span className="chip">{m?.invites || 0} invites</span>
              </div>
              <div className="roles">
                {catalog.roles
                  .filter((r) => roles.includes(r.id))
                  .map((r) => (
                    <span key={r.id}>{r.name}</span>
                  ))}
                {!roles.length && <small>Geen rollen</small>}
              </div>
            </Card>
          )}
          <Card title="Laatste acties">
            {state.activity.slice(0, 4).map((a, i) => (
              <div className="row" key={i}>
                <BadgeIcon size={16} id={a.key} />
                <p>{a.text}</p>
              </div>
            ))}
          </Card>
        </div>
      </div>
    </>
  )
}
