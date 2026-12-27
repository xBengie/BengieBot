import React, { useEffect, useState } from 'react'
import {
  Save,
  Plus,
  Gift,
  FlaskConical,
  Trash2,
  Send,
  ShieldCheck,
  RefreshCw,
  Radio,
  UserRoundCheck,
} from 'lucide-react'
import {
  useApp,
  Card,
  Head,
  BadgeIcon,
  Btn,
  Toggle,
  Input,
  Role,
  Roles,
  Select,
  Member,
  Channel,
  Remove,
  Empty,
  UploadBox,
  Preview,
  ColorField,
  EmbedFields,
  number,
  date,
} from './ui.jsx'
import Panels from './Panels.jsx'
import Voice from './Voice.jsx'
import ModuleSetup from './ModuleSetup.jsx'
import RoleCreator from './RoleCreator.jsx'

export default function Editor({ id }) {
  const { test, state, request, act, dirty, confirm, setupPlans } = useApp()
  const saved = state.config[id]
  const [draft, setDraft] = useState(null)
  const c = draft || saved
  const changed = JSON.stringify(c) !== JSON.stringify(saved)
  useEffect(() => {
    dirty.current = changed
    return () => {
      dirty.current = false
    }
  }, [changed])
  const patch = (values) => setDraft({ ...c, ...values })
  const field = (k) => ({ value: c[k], onChange: (v) => patch({ [k]: v }) })
  async function save(quiet = false) {
    // A reverted draft must not mask channel IDs returned by the next action.
    if (!changed) {
      setDraft(null)
      return true
    }
    const result = await request('config', { key: id, config: c }, null, quiet)
    if (result) setDraft(null)
    return !!result
  }
  async function execute(type, payload = {}, question) {
    if (question && !(await confirm(question))) return null
    if (!(await save(true))) return null
    return act(type, payload)
  }
  const props = { id, c, patch, field, execute }
  const View = ['roles', 'tickets', 'suggestions', 'embeds'].includes(id)
    ? Panels
    : id === 'profile'
      ? Profile
      : id === 'giveaways'
        ? Giveaways
        : ['dm', 'purge', 'moderation'].includes(id)
          ? Actions
          : Community
  return (
    <>
      <Head
        id={id}
        desc={
          id === 'profile' ? 'Pas de naam, beschrijving, profielfoto en banner van BengieBot aan.' : undefined
        }
      >
        {test && (
          <Btn
            icon={FlaskConical}
            onClick={async () => {
              if (await save(true)) {
                dirty.current = false
                location.hash = 'test/' + id
              }
            }}
          >
            {changed ? 'Opslaan en testen' : 'Testen'}
          </Btn>
        )}
        <Btn primary icon={Save} onClick={() => save()} disabled={!changed}>
          Opslaan
        </Btn>
      </Head>
      {id !== 'profile' && (
        <div className="card switchcard">
          <div className="row">
            <BadgeIcon id={id} size={19} />
            <strong>{c.enabled ? 'Module actief' : 'Module uitgeschakeld'}</strong>
          </div>
          <Toggle label="Module actief" {...field('enabled')} />
        </div>
      )}
      {c.enabled && setupPlans?.[id]?.length > 0 && <ModuleSetup id={id} c={c} execute={execute} />}
      <View {...props} />
      {!(c.enabled && setupPlans?.[id]?.length > 0) && <ModuleSetup id={id} c={c} execute={execute} />}
      {['autorole', 'roles', 'tickets', 'dm', 'levels'].includes(id) && <RoleCreator />}
      {changed && (
        <div className="savebar">
          <span>Niet-opgeslagen wijzigingen</span>
          <div className="row">
            <Btn small onClick={() => setDraft(null)}>
              Annuleren
            </Btn>
            <Btn small primary icon={Save} onClick={() => save()}>
              Opslaan
            </Btn>
          </div>
        </div>
      )}
    </>
  )
}
function Ranking({ id }) {
  const { state } = useApp()
  const invites = id === 'invites'
  const key = invites ? 'invites' : 'xp'
  const rows = Object.values(state.members)
    .filter((m) => m[key] > 0)
    .sort((a, b) => b[key] - a[key])
    .slice(0, 20)
  return (
    <Card
      title={invites ? 'Meeste invites' : 'Hoogste chatlevels'}
      extra={<code>{invites ? '/invites' : '/level'}</code>}
    >
      {rows.length ? (
        rows.map((m, i) => (
          <div className="row split rank" key={m.id}>
            <div className="row">
              <small>{i + 1}</small>
              <strong>{m.name}</strong>
            </div>
            <div className="row">
              {!invites && <small>Level {Math.floor(m.xp / state.config.levels.perLevel)}</small>}
              <span>
                {number(m[key])} {invites ? 'invites' : 'XP'}
              </span>
            </div>
          </div>
        ))
      ) : (
        <Empty>Nog geen scores geregistreerd.</Empty>
      )}
    </Card>
  )
}
function Community({ id, c, patch, field, execute }) {
  const { catalog, test } = useApp()
  if (id === 'welcome')
    return (
      <div className="columns">
        <Card title="Welkomstbericht">
          <Channel label="Welkomstkanaal" {...field('channelId')} />
          <EmbedFields welcome {...field('embed')} />
        </Card>
        <Card title="Discord-voorbeeld">
          <Preview cfg={c.embed} />
          <p>
            Elk nieuw lid ontvangt dit bericht in het gekozen kanaal. Gebruik <code>{'{user}'}</code> voor een
            vermelding en <code>{'{username}'}</code> voor de gebruikersnaam.
          </p>
        </Card>
      </div>
    )
  if (id === 'autorole')
    return (
      <div className="columns">
        <Card title="Rollen bij binnenkomst">
          <Roles label="Automatisch toekennen" {...field('roleIds')} />
          <p>
            BengieBot wacht tot het lid de regels heeft geaccepteerd. Kies rollen zonder beheerrechten die
            onder de botrol staan.
          </p>
        </Card>
        <Card title="Voorbeeld">
          <p>Een nieuw lid krijgt de volgende rollen.</p>
          <div className="roles">
            {catalog.roles
              .filter((r) => c.roleIds.includes(r.id))
              .map((r) => (
                <span key={r.id}>
                  <i style={{ background: r.color }} />
                  {r.name}
                </span>
              ))}
            {c.roleIds.length === 0 && <small>Geen rollen geselecteerd.</small>}
          </div>
        </Card>
      </div>
    )
  if (id === 'stats') return <Voice c={c} patch={patch} execute={execute} />
  if (id === 'invites')
    return (
      <div className="columns">
        <Card title="Invitelogger">
          <Channel label="Logkanaal" placeholder="Geen logkanaal" {...field('channelId')} />
          <ColorField label="Randkleur van /invites" {...field('color')} />
          <p>
            Een invite telt zolang het uitgenodigde lid op de server blijft. De meting start bij de
            verbinding. Bij onduidelijke of gelijktijdige uitnodigingen kan de uitnodiger onbekend blijven.
          </p>
        </Card>
        <Ranking id={id} />
      </div>
    )
  const edit = (index, values) =>
    patch({ rewards: c.rewards.map((r, i) => (i === index ? { ...r, ...values } : r)) })
  return (
    <div className="columns">
      <div className="stack">
        <Card title="XP en levels">
          <div className="fieldgrid">
            <Input type="number" label="XP per bericht" min={1} max={1000} {...field('xp')} />
            <Input label="Wachttijd (seconden)" type="number" min={0} max={86400} {...field('cooldown')} />
          </div>
          <Input label="XP per level" min={1} max={100000} type="number" {...field('perLevel')} />
          <Channel label="Levelmeldingen" placeholder="Geen meldingen" {...field('channelId')} />
          <ColorField label="Randkleur van /level" {...field('color')} />
        </Card>
        <Card
          title="Levelrollen"
          extra={
            <Btn
              icon={Plus}
              small
              disabled={c.rewards.length >= 50}
              onClick={() =>
                patch({
                  rewards: [
                    ...c.rewards,
                    {
                      level: Math.max(0, ...c.rewards.map((r) => Number(r.level))) + 5,
                      name: 'Nieuwe rol',
                      roleId: '',
                    },
                  ],
                })
              }
            >
              Toevoegen
            </Btn>
          }
        >
          {c.rewards.map((r, i) => (
            <div key={i} className="subbox">
              <div className="row split">
                <strong>Beloning {i + 1}</strong>
                <Remove onClick={() => patch({ rewards: c.rewards.filter((_, idx) => idx !== i) })} />
              </div>
              <div className="fieldgrid">
                <Input
                  type="number"
                  label="Level"
                  min={1}
                  max={10000}
                  value={r.level}
                  onChange={(level) => edit(i, { level })}
                />
                <Role
                  label="Rol"
                  value={r.roleId}
                  onChange={(roleId) =>
                    edit(i, { roleId, name: catalog.roles.find((o) => o.id === roleId)?.name || r.name })
                  }
                  placeholder="Nieuw aanmaken"
                />
              </div>
              {!r.roleId && (
                <Input
                  label="Naam nieuwe rol"
                  value={r.name}
                  maxLength={100}
                  onChange={(name) => edit(i, { name })}
                />
              )}
            </div>
          ))}
          <p>
            Nieuwe rollen worden automatisch aangemaakt bij het behalen van het level. Je kunt dit ook nu
            doen.
          </p>
          <Btn
            icon={UserRoundCheck}
            onClick={() =>
              execute('levels.roles', {}, test ? null : 'Ontbrekende levelrollen nu aanmaken op Discord?')
            }
          >
            Rollen aanmaken
          </Btn>
        </Card>
      </div>
      <Ranking id={id} />
    </div>
  )
}
function Giveaways({ c, field, execute }) {
  const { test, state, catalog } = useApp()
  const [prize, set] = useState('')
  const name = (id) => catalog.members.find((m) => m.id === id)?.name || id
  return (
    <div className="columns">
      <Card title="Nieuwe giveaway">
        <Input
          label="Prijs"
          maxLength={200}
          value={prize}
          onChange={set}
          placeholder="Bijvoorbeeld een maand Discord Nitro"
        />
        <Channel {...field('channelId')} />
        <div className="fieldgrid">
          {Object.entries({
            duration: ['Duur (minuten)', 1, 525600],
            winners: ['Winnaars', 1, 20],
            minLevel: ['Minimaal level', 0, 10000],
            minInvites: ['Minimale invites', 0, 10000],
          }).map(([k, [label, min, max]]) => (
            <Input key={k} label={label} type="number" min={min} max={max} {...field(k)} />
          ))}
        </div>
        <details className="subbox">
          <summary>Embedkleuren</summary>
          <div className="stack">
            {Object.entries({
              color: 'Giveawaybericht',
              successColor: 'Deelname gelukt',
              failureColor: 'Deelname geweigerd',
              resultColor: 'Uitslag',
            }).map(([k, label]) => (
              <ColorField key={k} label={label} {...field(k)} />
            ))}
          </div>
        </details>
        <p>
          Met 0 vervalt die eis. Deelnemers krijgen een privébevestiging via de knop Meedoen. Bij de trekking
          controleert de bot de eisen opnieuw.
        </p>
        <Btn
          icon={Gift}
          primary
          disabled={!prize.trim() || !c.enabled}
          onClick={async () => {
            if (
              await execute(
                'giveaways.start',
                { prize },
                test ? null : 'Geef ' + prize + ' weg in het geselecteerde kanaal?',
              )
            )
              set('')
          }}
        >
          Giveaway starten
        </Btn>
      </Card>
      <Card title="Giveaways">
        {!state.giveaways.length && <Empty>Nog geen giveaways.</Empty>}
        {state.giveaways.map((g) => (
          <div className="subbox" key={g.id}>
            <div className="row split">
              <strong>{g.prize}</strong>
              <span className="chip">{g.result === null ? 'Actief' : 'Afgelopen'}</span>
            </div>
            <p>
              {g.participants.length} deelnemers · {g.winners} winnaar(s) · {date(g.endsAt)}
            </p>
            <small>
              Level {g.minLevel}+ · {g.minInvites} invites vereist
            </small>
            {g.result === null ? (
              <div className="row wrap">
                {test && (
                  <a className="btn small" href={'#test/giveaways/' + g.id}>
                    Meedoen testen
                  </a>
                )}
                <Btn
                  small
                  onClick={() =>
                    execute(
                      'giveaways.end',
                      { id: g.id },
                      'Nu de winnaar(s) trekken en deze giveaway beëindigen?',
                    )
                  }
                >
                  Nu trekken
                </Btn>
              </div>
            ) : (
              <strong>
                {g.result.length
                  ? 'Gewonnen door ' + g.result.map(name).join(', ')
                  : 'Geen geldige deelnemers'}
              </strong>
            )}
          </div>
        ))}
      </Card>
    </div>
  )
}
function Profile({ c, field, execute, patch }) {
  const { test, release, discordDescription } = useApp()
  const available = test || typeof discordDescription === 'string'
  const text = available ? (c.description ?? '') : ''
  const publish = !test && available && text !== discordDescription
  const question =
    publish && !text
      ? 'Je wist de beschrijving op Discord en past het profiel op alle servers aan. Doorgaan?'
      : 'Dit past het profiel van de bot op alle Discord-servers aan. Doorgaan?'
  return (
    <div className="columns">
      <Card title="Uiterlijk">
        <Input label="Botnaam" maxLength={32} {...field('name')} />
        {available ? (
          <>
            <Input
              label="Botbeschrijving"
              area
              rows={4}
              maxLength={400}
              placeholder="Ik help je met tickets, giveaways en keuzerollen."
              hint={text.length + ' / 400 tekens · Zichtbaar op het Discord-profiel van je bot.'}
              {...field('description')}
            />
            {(text || publish) && (
              <div className="row wrap">
                {text && (
                  <Btn small icon={Trash2} onClick={() => patch({ description: '' })}>
                    Beschrijving wissen
                  </Btn>
                )}
                {publish && (
                  <Btn small icon={RefreshCw} onClick={() => patch({ description: discordDescription })}>
                    Discord-tekst gebruiken
                  </Btn>
                )}
              </div>
            )}
            {publish && (
              <div className="profile-current">
                <strong>
                  {text ? 'Huidige beschrijving op Discord' : 'Bij toepassen wis je deze beschrijving'}
                </strong>
                <p>{discordDescription || 'Nog geen beschrijving.'}</p>
                <Btn
                  small
                  primary
                  icon={Send}
                  onClick={() =>
                    execute(
                      'profile.sync',
                      { description: text, previousDescription: discordDescription, descriptionOnly: true },
                      text
                        ? 'Alleen de beschrijving bijwerken op het openbare botprofiel voor alle servers?'
                        : 'De openbare botbeschrijving op alle servers wissen?',
                    )
                  }
                >
                  {text ? 'Alleen beschrijving publiceren' : 'Beschrijving op Discord wissen'}
                </Btn>
              </div>
            )}
          </>
        ) : (
          <div className="notice">
            <p>De beschrijving kon niet worden opgehaald en blijft op Discord ongewijzigd.</p>
            <Btn small icon={RefreshCw} onClick={() => execute('profile.fetch')}>
              Opnieuw ophalen
            </Btn>
          </div>
        )}
        <div className="row wrap presets">
          {[
            ['/bengie.png', 'Met jas'],
            ['/bengie-hoofd.png', 'Alleen hoofd'],
          ].map(([avatar, label]) => (
            <button
              type="button"
              className="btn"
              aria-pressed={c.avatar === avatar}
              key={avatar}
              onClick={() => patch({ avatar })}
            >
              <img width="34" height="34" alt="" src={avatar} />
              {label}
            </button>
          ))}
        </div>
        <UploadBox label="Profielfoto" ratio="Vierkant · 512 × 512" {...field('avatar')} />
        <UploadBox label="Profielbanner" ratio="Liggend · 1200 × 480" {...field('banner')} />
        <div className="row wrap">
          <Btn small icon={RefreshCw} onClick={() => patch({ avatar: '/bengie.png', banner: '/banner.png' })}>
            Bengie-stijl herstellen
          </Btn>
        </div>
        <p>
          PNG, JPG, WebP of GIF. Na het uploaden kun je de uitsnede aanpassen. Animaties worden als stilstaand
          beeld bewaard. Opslaan bewaart het ontwerp lokaal.
        </p>
        <Btn
          primary
          icon={test ? FlaskConical : Radio}
          onClick={() =>
            execute(
              'profile.sync',
              publish ? { description: text, previousDescription: discordDescription } : {},
              test ? null : question,
            )
          }
        >
          {test ? 'Profiel testen' : 'Toepassen op Discord'}
        </Btn>
      </Card>
      <Card title="Profielvoorbeeld">
        <div className="profilebox">
          <div className="banner">{c.banner && <img src={c.banner} alt="Botbanner" />}</div>
          <img className="profilepic" alt="Botavatar" src={c.avatar || '/bengie.png'} />
          <div>
            <h2>
              {c.name}
              <span className="apptag">APP</span>
            </h2>
            <p>Communitybot{release?.version && ' · v' + release.version}</p>
            {text && <p className="profile-description">{text}</p>}
          </div>
        </div>
        <small>
          Dit profiel geldt voor alle servers van je bot.{' '}
          {test
            ? 'In de testmodus blijft alles lokaal.'
            : 'Kies ‘Toepassen op Discord’ om je ontwerp te publiceren.'}
        </small>
      </Card>
    </div>
  )
}
const kinds = [
  { id: 'warn', name: 'Waarschuwing' },
  { id: 'timeout', name: 'Time-out' },
  { id: 'kick', name: 'Kick' },
  { id: 'ban', name: 'Ban' },
]
export function CommandForm({ id, execute, max = 100 }) {
  const { catalog, test } = useApp()
  const [userId, user] = useState(test ? '110' : ''),
    [text, write] = useState(''),
    [channelId, channel] = useState(test ? '202' : ''),
    [amount, count] = useState(5),
    [type, choose] = useState('warn'),
    [minutes, duration] = useState(10)
  const dm = id === 'dm',
    purge = id === 'purge'
  const name = dm
    ? 'Privébericht versturen'
    : purge
      ? 'Berichten verwijderen'
      : {
          warn: 'Waarschuwing geven',
          timeout: 'Time-out geven',
          kick: 'Lid verwijderen',
          ban: 'Lid verbannen',
        }[type]
  const action = dm ? 'dm' : purge ? 'purge' : 'moderate'
  async function run() {
    const target = purge
      ? '#' + catalog.channels.find((c) => c.id === channelId)?.name
      : catalog.members.find((m) => m.id === userId)?.name
    const payload = dm
      ? { userId, text }
      : purge
        ? { channelId, amount }
        : { type, userId, reason: text, minutes }
    const result = await execute(
      action,
      payload,
      test ? null : name + ' · ' + target + (purge ? ' · ' + amount + ' berichten' : '') + '. Doorgaan?',
    )
    if (result) write('')
  }
  return (
    <Card
      title={dm ? 'Nieuw bericht' : purge ? 'Kanaal opschonen' : 'Nieuwe maatregel'}
      extra={<code>/{dm || purge ? id : type}</code>}
    >
      {purge ? (
        <>
          <Channel value={channelId} onChange={channel} />
          <Input
            label="Aantal berichten"
            type="number"
            min={1}
            max={max}
            value={amount}
            onChange={count}
            hint={
              'Maximaal ' + max + '. Vastgezette berichten en berichten ouder dan 14 dagen blijven staan.'
            }
          />
        </>
      ) : (
        <>
          <Member value={userId} onChange={user} />
          {!dm && <Select label="Maatregel" options={kinds} value={type} onChange={choose} />}
          {!dm && type === 'timeout' && (
            <Input
              label="Duur in minuten"
              type="number"
              min={1}
              max={40320}
              value={minutes}
              onChange={duration}
            />
          )}
          <Input
            area
            rows="4"
            label={dm ? 'Bericht' : 'Reden'}
            maxLength={dm ? 2000 : 450}
            value={text}
            onChange={write}
          />
        </>
      )}
      <Btn
        primary={dm || test}
        danger={!dm && !test}
        icon={dm ? Send : purge ? Trash2 : ShieldCheck}
        disabled={purge ? !channelId : !userId || !text.trim()}
        onClick={run}
      >
        {test ? 'Simuleer • ' : ''}
        {name}
      </Btn>
    </Card>
  )
}
function Actions({ id, c, field, execute }) {
  const { state } = useApp()
  const [filter, set] = useState('')
  const cases = state.cases.filter(
    (a) => (id !== 'purge' || a.type === 'purge') && (!filter || a.type === filter),
  )
  return (
    <div className="stack">
      <div className="columns">
        <Card title="Instellingen">
          {id === 'dm' ? (
            <Roles
              label="Rollen met toegang tot /dm"
              {...field('roleIds')}
              hint="Leden met Server beheren kunnen dit commando altijd gebruiken als de module aanstaat."
            />
          ) : id === 'purge' ? (
            <Input
              label="Maximum per opdracht"
              min={1}
              max={100}
              type="number"
              hint="1 tot 100 berichten. Vereist Berichten beheren in het gekozen kanaal."
              {...field('max')}
            />
          ) : (
            <>
              <Channel label="Logkanaal" placeholder="Geen logkanaal" {...field('logChannelId')} />
              <div className="row split">
                Waarschuwing per DM
                <Toggle label="Waarschuwing per DM" {...field('warnDm')} />
              </div>
              <details className="subbox">
                <summary>Embedkleuren</summary>
                <div className="stack">
                  {Object.entries({
                    warnColor: 'Waarschuwing en DM',
                    timeoutColor: 'Time-out',
                    kickColor: 'Kick',
                    banColor: 'Ban',
                    purgeColor: 'Purge',
                  }).map(([k, label]) => (
                    <ColorField key={k} label={label} {...field(k)} />
                  ))}
                </div>
              </details>
              <p>Gebruik /warn, /timeout, /kick en /ban in Discord of voer de maatregel hier uit.</p>
            </>
          )}
        </Card>
        <CommandForm id={id} execute={execute} max={c.max} />
      </div>
      {id !== 'dm' && (
        <Card
          title="Moderatiegeschiedenis"
          extra={
            id !== 'purge' && (
              <Select
                options={[...kinds, { id: 'purge', name: 'Purge' }]}
                placeholder="Alle acties"
                value={filter}
                onChange={set}
              />
            )
          }
        >
          {!cases.length && <Empty>Geen acties geregistreerd.</Empty>}
          {cases.map((a) => (
            <div className="subbox" key={a.id}>
              <div className="row split">
                <strong>
                  {a.name} · {kinds.find((k) => k.id === a.type)?.name || 'Purge'}{' '}
                  {a.minutes > 0 && ' · ' + a.minutes + ' min'}
                </strong>
                <small>{date(a.at)}</small>
              </div>
              <p>{a.reason}</p>
              <small>Door {a.moderator}</small>
            </div>
          ))}
        </Card>
      )}
    </div>
  )
}
