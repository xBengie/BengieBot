import React, { useState } from 'react'
import {
  Check,
  CircleHelp,
  Download,
  ExternalLink,
  FileText,
  FolderOpen,
  Layers,
  Lightbulb,
  LockKeyhole,
  MessageSquare,
  Plus,
  RefreshCw,
  Send,
  Settings2,
  Tags,
  ThumbsDown,
  ThumbsUp,
  Ticket,
  Trash2,
  X,
} from 'lucide-react'
import {
  Btn,
  Card,
  Channel,
  ColorField,
  date,
  EmbedFields,
  Empty,
  Input,
  Preview,
  Remove,
  Role,
  Roles,
  Select,
  Tabbar,
  Toggle,
  useApp,
} from './ui.jsx'

function DiscordLink({ channelId, messageId }) {
  const { test, guildId } = useApp()
  if (test || !guildId) return null
  const href = ['https://discord.com/channels', guildId, channelId, messageId].filter(Boolean).join('/')
  return (
    <a className="textlink" href={href} target="_blank" rel="noreferrer">
      Openen in Discord <ExternalLink size={14} />
    </a>
  )
}

function Publication({ id, c, item = c, execute, buttons = [], blocked = false }) {
  const { test, state, catalog, act } = useApp()
  const ref = id === 'embeds' ? 'embeds:' + item.id : id
  const post = state.panels[ref]
  const target = { key: id, ...(id === 'embeds' ? { id: item.id } : {}) }
  const channel = (channelId) => catalog.channels.find((ch) => ch.id === channelId)?.name || channelId
  const publish = () =>
    execute(
      'panel.publish',
      target,
      test
        ? undefined
        : 'Wil je dit bericht ' + (post ? 'bijwerken' : 'plaatsen') + ' in #' + channel(item.channelId) + '?',
    )
  const retract = () =>
    act(
      'panel.remove',
      target,
      'Wil je het bericht uit #' + channel(post.channelId) + ' verwijderen? Het ontwerp blijft beschikbaar.',
    )

  return (
    <Card title="Discord-voorbeeld" icon={MessageSquare}>
      <Preview cfg={item.embed} buttons={buttons} />
      {post ? (
        <>
          <div className="row split wrap">
            <small>
              {test ? 'Getest' : 'Gepubliceerd'} in #{channel(post.channelId)} · {date(post.updatedAt)}
            </small>
            <DiscordLink {...post} />
          </div>
          <p className="muted">
            {item.channelId && item.channelId !== post.channelId
              ? 'Bij opslaan verhuist het bericht naar #' + channel(item.channelId) + '.'
              : 'Bij opslaan werkt BengieBot dit bericht automatisch bij.'}
          </p>
        </>
      ) : (
        <p className="muted">
          {test
            ? 'Test de publicatie zonder iets naar Discord te sturen.'
            : 'Na publicatie werkt BengieBot dit bericht bij zodra je wijzigingen opslaat.'}
        </p>
      )}
      <div className="row wrap">
        <Btn
          primary
          icon={post ? RefreshCw : Send}
          disabled={!c.enabled || !item.channelId || blocked}
          onClick={publish}
        >
          {post ? 'Opnieuw synchroniseren' : test ? 'Publicatie testen' : 'Publiceren'}
        </Btn>
        {post && (
          <Btn danger onClick={retract}>
            Intrekken
          </Btn>
        )}
      </div>
    </Card>
  )
}

function Categories({ c, patch }) {
  const { confirm, state } = useApp()
  const [active, setActive] = useState('')
  const cat = c.categories.find((entry) => entry.id === active) || c.categories[0]
  const update = (changes) =>
    patch({ categories: c.categories.map((entry) => (entry === cat ? { ...cat, ...changes } : entry)) })
  const field = (key) => ({ value: cat[key], onChange: (value) => update({ [key]: value }) })

  function add() {
    const id = crypto.randomUUID()
    patch({
      categories: [
        ...c.categories,
        {
          id,
          name: 'Nieuwe categorie',
          parentId: '',
          tagRoleId: '',
          staffRoleIds: [],
          questions: [],
        },
      ],
    })
    setActive(id)
  }

  async function remove() {
    const saved = state.config.tickets.categories.some((entry) => entry.id === cat.id)
    if (
      saved &&
      !(await confirm(
        'Categorie ‘' +
          cat.name +
          '’ verwijderen? Bij opslaan verliezen de teamrollen ook toegang tot nog openstaande tickets in deze categorie.',
      ))
    )
      return
    patch({ categories: c.categories.filter((entry) => entry !== cat) })
    setActive('')
  }

  return (
    <Card
      title="Categorieën"
      icon={FolderOpen}
      extra={
        <Btn icon={Plus} small disabled={c.categories.length >= 25} onClick={add}>
          Categorie
        </Btn>
      }
    >
      {!cat ? (
        <Empty>Maak een categorie om tickets te ontvangen.</Empty>
      ) : (
        <>
          <Select label="Categorie bewerken" options={c.categories} value={cat.id} onChange={setActive} />
          <div className="fieldgrid">
            <Input label="Naam op de knop" maxLength={45} {...field('name')} />
            <Channel
              type="category"
              label="Discord-categorie"
              placeholder="Geen categorie"
              {...field('parentId')}
            />
          </div>
          <Roles
            label="Teamrollen met toegang"
            {...field('staffRoleIds')}
            hint="Geldt ook voor open tickets. De opener en beheerders houden altijd toegang."
          />
          <Role
            label="Rol om te taggen bij opening"
            {...field('tagRoleId')}
            hint="Selecteer deze rol ook bij de teamrollen voor toegang. Voor meldingen moet de rol vermeldbaar zijn of moet BengieBot in het ticket alle rollen mogen vermelden."
          />
          <div className="row split wrap">
            <strong>Intakevragen · {cat.questions.length}/5</strong>
            <Btn
              small
              icon={Plus}
              disabled={cat.questions.length >= 5}
              onClick={() => update({ questions: [...cat.questions, ''] })}
            >
              Vraag
            </Btn>
          </div>
          {!cat.questions.length && <small>Zonder vragen opent het ticket direct.</small>}
          {cat.questions.map((question, i) => (
            <div key={i} className="row">
              <div style={{ flex: 1 }}>
                <Input
                  placeholder={'Vraag ' + (i + 1)}
                  value={question}
                  maxLength={45}
                  onChange={(text) => update({ questions: cat.questions.with(i, text) })}
                />
              </div>
              <Remove
                title={'Vraag ' + (i + 1) + ' verwijderen'}
                onClick={() => update({ questions: cat.questions.filter((_, n) => n !== i) })}
              />
            </div>
          ))}
          <div className="row">
            <Btn small danger icon={Trash2} onClick={remove}>
              Categorie verwijderen
            </Btn>
          </div>
        </>
      )}
    </Card>
  )
}

function DownloadTranscript({ ticket }) {
  function download() {
    const href = URL.createObjectURL(new Blob([ticket.transcript], { type: 'text/plain;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = href
    link.download = 'ticket-' + ticket.id + '.txt'
    link.click()
    setTimeout(() => URL.revokeObjectURL(href), 1000)
  }
  return (
    <>
      <textarea aria-label="Transcript" rows="12" value={ticket.transcript} readOnly />
      <div className="row">
        <Btn icon={Download} onClick={download}>
          {ticket.truncated ? 'Fragment downloaden' : 'Transcript downloaden'}
        </Btn>
      </div>
    </>
  )
}

function TicketList({ tickets, closed, execute, onClosed }) {
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState('')
  const filtered = tickets.filter((t) =>
    ('#' + t.id + ' ' + t.username + ' ' + t.categoryName).toLowerCase().includes(query.trim().toLowerCase()),
  )
  const ticket = filtered.find((t) => t.id === selected) || filtered[0]
  const [limit, setLimit] = useState(10)

  async function close() {
    const result = await execute(
      'ticket.close',
      { id: ticket.id },
      'Ticket #' +
        ticket.id +
        ' sluiten? Na het opslaan van het transcript wordt het ticketkanaal verwijderd.',
    )
    if (result) onClosed(ticket.id)
  }

  if (!tickets.length)
    return (
      <Card>
        <Empty>{closed ? 'Nog geen gesloten tickets.' : 'Er staan geen tickets open.'}</Empty>
      </Card>
    )
  return (
    <div className="columns">
      <Card title={closed ? 'Archief' : 'Open tickets'} icon={Ticket}>
        <Input placeholder="Zoek op nummer, lid of categorie" value={query} onChange={setQuery} />
        {filtered.slice(0, limit).map((t) => (
          <div className="row split wrap subbox" key={t.id}>
            <div>
              <strong>
                #{t.id} · {t.username}
              </strong>
              <p className="muted">
                {t.categoryName} · {date(t.closedAt || t.createdAt)}
              </p>
            </div>
            <Btn small primary={ticket === t} onClick={() => setSelected(t.id)}>
              {ticket === t ? 'Geselecteerd' : 'Bekijken'}
            </Btn>
          </div>
        ))}
        {!filtered.length && <Empty>Geen tickets gevonden.</Empty>}
        {filtered.length > limit && (
          <Btn small onClick={() => setLimit(limit + 10)}>
            Meer tonen
          </Btn>
        )}
      </Card>
      {ticket && (
        <Card title={'Ticket #' + ticket.id} icon={closed ? FileText : CircleHelp}>
          <strong>
            {ticket.username} · {ticket.categoryName}
          </strong>
          <small>
            Geopend op {date(ticket.createdAt)}
            {closed && ' · Gesloten op ' + date(ticket.closedAt)}
          </small>
          {closed ? (
            <>
              <p className="muted">
                {ticket.dmSent ? 'Transcript ook per DM verstuurd.' : 'Geen DM verstuurd.'}
              </p>
              {ticket.transcript && <DownloadTranscript ticket={ticket} />}
            </>
          ) : (
            <>
              {ticket.questions.map((q, idx) => (
                <div className="subbox" key={idx}>
                  <strong>{q}</strong>
                  <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{ticket.answers[idx]}</p>
                </div>
              ))}
              {!ticket.questions.length && <p className="muted">Geen intakevragen voor dit ticket.</p>}
              <div className="row split wrap">
                <DiscordLink channelId={ticket.channelId} />
                <Btn danger icon={LockKeyhole} onClick={close}>
                  Ticket sluiten
                </Btn>
              </div>
            </>
          )}
        </Card>
      )}
    </div>
  )
}

function Tickets(props) {
  const { c, field, execute } = props
  const { state } = useApp()
  const [tab, setTab] = useState('config')
  const open = state.tickets.filter((t) => t.status === 'open')
  const archive = state.tickets.filter((t) => t.status === 'closed').sort((a, b) => b.closedAt - a.closedAt)
  return (
    <div className="stack">
      <Tabbar
        value={tab}
        onChange={setTab}
        items={[
          ['config', 'Instellingen'],
          ['panel', 'Ticketpaneel'],
          ['open', 'Open (' + open.length + ')'],
          ['closed', 'Archief'],
        ]}
      />
      {tab === 'config' && (
        <div className="columns">
          <div className="stack">
            <Card title="Kanalen" icon={Settings2}>
              <Channel label="Kanaal voor het ticketpaneel" {...field('channelId')} />
              <Channel
                label="Transcriptkanaal"
                {...field('transcriptChannelId')}
                hint="Kies een besloten kanaal voor het team. Het transcript bevat het hele gesprek."
              />
              <div className="row split">
                <span>Transcript per DM naar de opener</span>
                <Toggle label="Transcript per DM naar de opener" {...field('dm')} />
              </div>
              <ColorField label="Randkleur van nieuwe tickets" {...field('ticketColor')} />
            </Card>
            <Card title="Ticketpaneel" icon={Ticket}>
              <Preview cfg={c.embed} buttons={c.categories.map((cat) => cat.name)} />
              <Btn onClick={() => setTab('panel')}>Paneel bewerken en publiceren</Btn>
            </Card>
          </div>
          <Categories {...props} />
        </div>
      )}
      {tab === 'panel' && (
        <div className="columns">
          <Card title="Ticketpaneel" icon={Ticket}>
            <Channel label="Kanaal voor het ticketpaneel" {...field('channelId')} />
            <EmbedFields {...field('embed')} />
          </Card>
          <div className="stack">
            <Publication
              {...props}
              buttons={c.categories.map((cat) => cat.name)}
              blocked={!c.categories.length || !c.transcriptChannelId}
            />
            {(!c.categories.length || !c.transcriptChannelId) && (
              <Btn onClick={() => setTab('config')}>Categorie en transcriptkanaal instellen</Btn>
            )}
          </div>
        </div>
      )}
      {(tab === 'open' || tab === 'closed') && (
        <TicketList
          key={tab}
          tickets={tab === 'open' ? open : archive}
          closed={tab === 'closed'}
          execute={execute}
          onClosed={() => setTab('closed')}
        />
      )}
    </div>
  )
}

function ChoiceRoles(props) {
  const { catalog, state } = useApp()
  const { c, patch, field } = props
  const restricted = new Set([
    ...state.config.tickets.categories.flatMap((cat) => cat.staffRoleIds),
    ...state.config.dm.roleIds,
    ...c.options.map((option) => option.roleId),
  ])
  const available = catalog.roles.filter((r) => r.editable !== false && !restricted.has(r.id))
  const roleName = (id) => catalog.roles.find((r) => r.id === id)?.name || 'Onbekende rol'
  function add(roleId) {
    if (roleId) patch({ options: [...c.options, { roleId, label: roleName(roleId).slice(0, 80) }] })
  }
  return (
    <div className="columns">
      <div className="stack">
        <Card title="Rollen en knoppen" icon={Tags}>
          <Channel label="Kanaal voor keuzerollen" {...field('channelId')} />
          <Select
            label="Rol toevoegen"
            placeholder={available.length ? 'Kies een rol' : 'Geen rollen beschikbaar'}
            options={available}
            value=""
            onChange={add}
            disabled={c.options.length >= 25 || !available.length}
            hint="Kies maximaal 25 rollen zonder beheerrechten. De botrol moet hoger staan."
          />
          {c.options.map((option, i) => (
            <div key={option.roleId} className="row">
              <div style={{ flex: 1 }}>
                <Input
                  label={'Knoptekst voor ' + roleName(option.roleId)}
                  maxLength={80}
                  value={option.label}
                  onChange={(label) => patch({ options: c.options.with(i, { ...option, label }) })}
                />
              </div>
              <Remove
                title={roleName(option.roleId) + ' verwijderen'}
                onClick={() => patch({ options: c.options.filter((o) => o !== option) })}
              />
            </div>
          ))}
        </Card>
        <Card title="Bericht" icon={MessageSquare}>
          <EmbedFields {...field('embed')} />
        </Card>
      </div>
      <div className="stack">
        <Publication {...props} buttons={c.options.map((o) => o.label)} blocked={!c.options.length} />
      </div>
    </div>
  )
}

function Embeds(props) {
  const { c, patch } = props
  const { state, confirm } = useApp()
  const [active, setActive] = useState('')
  const item = c.items.find((entry) => entry.id === active) || c.items[0]
  const published = item && state.panels['embeds:' + item.id]
  const field = (key) => ({
    value: item[key],
    onChange: (value) =>
      patch({ items: c.items.map((entry) => (entry === item ? { ...item, [key]: value } : entry)) }),
  })

  function add() {
    const id = crypto.randomUUID()
    patch({
      items: [
        ...c.items,
        {
          id,
          name: 'Nieuwe embed',
          channelId: '',
          embed: {
            title: 'Nieuw bericht',
            description: '',
            footer: '',
            color: '#f4df47',
            image: '',
            thumbnail: '',
          },
        },
      ],
    })
    setActive(id)
  }

  async function remove() {
    if (published) return
    const saved = state.config.embeds.items.some((entry) => entry.id === item.id)
    if (saved && !(await confirm('Ontwerp ‘' + item.name + '’ verwijderen?'))) return
    patch({ items: c.items.filter((entry) => entry !== item) })
    setActive('')
  }

  return (
    <div className="columns">
      <div className="stack">
        <Card
          title="Mijn embeds"
          icon={Layers}
          extra={
            <Btn icon={Plus} small disabled={c.items.length >= 50} onClick={add}>
              Nieuwe embed
            </Btn>
          }
        >
          {item ? (
            <>
              <Select label="Embed bewerken" options={c.items} value={item.id} onChange={setActive} />
              <div className="fieldgrid">
                <Input label="Naam in het overzicht" maxLength={80} {...field('name')} />
                <Channel {...field('channelId')} />
              </div>
              <EmbedFields {...field('embed')} />
              {published ? (
                <small>Trek het gepubliceerde bericht eerst in om dit ontwerp te verwijderen.</small>
              ) : (
                <div className="row">
                  <Btn small danger icon={Trash2} onClick={remove}>
                    Ontwerp verwijderen
                  </Btn>
                </div>
              )}
            </>
          ) : (
            <Empty>Maak je eerste embed en kies waar je die wilt publiceren.</Empty>
          )}
        </Card>
      </div>
      <div className="stack">{item && <Publication {...props} item={item} />}</div>
    </div>
  )
}

function SuggestionDetails({ item, execute, disabled }) {
  const [reason, setReason] = useState('')
  const label = { accepted: 'Goedgekeurd', rejected: 'Afgewezen' }
  function decide(status) {
    execute(
      'suggestion.resolve',
      { id: item.id, status, reason },
      'Wil je suggestie #' +
        item.id +
        (status === 'accepted' ? ' goedkeuren' : ' afwijzen') +
        '? De stemming sluit en het besluit verschijnt in het uitkomstkanaal.',
    )
  }
  return (
    <>
      <div className="subbox stack">
        <div className="row split wrap">
          <strong>
            #{item.id} · {item.username}
          </strong>
          <small>{date(item.createdAt)}</small>
        </div>
        <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{item.text}</p>
        <DiscordLink {...item} />
        <div className="row wrap">
          <span className="row">
            <ThumbsUp size={16} /> {item.up.length} voor
          </span>
          <span className="row">
            <ThumbsDown size={16} /> {item.down.length} tegen
          </span>
        </div>
      </div>
      {item.status === 'open' ? (
        <>
          <Input
            label="Toelichting voor de server"
            value={reason}
            onChange={setReason}
            area
            rows={3}
            placeholder="Optioneel"
            maxLength={1000}
          />
          <div className="row wrap">
            <Btn primary icon={Check} disabled={disabled} onClick={() => decide('accepted')}>
              Goedkeuren
            </Btn>
            <Btn danger icon={X} disabled={disabled} onClick={() => decide('rejected')}>
              Afwijzen
            </Btn>
          </div>
        </>
      ) : (
        <>
          <strong>
            {label[item.status]}
            {item.resolvedAt && ' · ' + date(item.resolvedAt)}
          </strong>
          {item.reason && <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{item.reason}</p>}
        </>
      )}
    </>
  )
}

function Suggestions({ c, field, execute }) {
  const { state } = useApp()
  const [tab, setTab] = useState('open')
  const [active, setActive] = useState('')
  const open = state.suggestions.filter((s) => s.status === 'open')
  const items =
    tab === 'open'
      ? open
      : state.suggestions.filter((s) => s.status !== 'open').sort((a, b) => b.resolvedAt - a.resolvedAt)
  const item = items.find((s) => s.id === active) || items[0]
  return (
    <div className="columns">
      <div className="stack">
        <Card title="Kanalen" icon={Settings2}>
          <Channel
            label="Suggestiekanaal"
            {...field('channelId')}
            hint="BengieBot voegt bij elk tekstbericht in dit kanaal een stemming toe."
          />
          <Channel
            label="Uitkomstkanaal"
            {...field('logChannelId')}
            hint="Hier verschijnen de uitslag, het besluit en je toelichting."
          />
          <ColorField label="Open voor stemmen" {...field('openColor')} />
          <ColorField label="Goedgekeurd" {...field('acceptedColor')} />
          <ColorField label="Afgewezen" {...field('rejectedColor')} />
          <div className="subbox stack">
            <p>
              Met <strong>/suggestie</strong> kunnen leden ook vanuit een ander kanaal een idee indienen.
            </p>
            <p>
              Moderators met de bevoegdheid om berichten te beheren kunnen beslissen via{' '}
              <strong>/uitkomst</strong>.
            </p>
          </div>
        </Card>
      </div>
      <div className="stack">
        <Card title="Ideeën van leden" icon={Lightbulb}>
          <Tabbar
            value={tab}
            onChange={setTab}
            items={[
              ['open', 'Open (' + open.length + ')'],
              ['closed', 'Besloten'],
            ]}
          />
          {item ? (
            <>
              {items.length > 1 && (
                <Select
                  label="Suggestie"
                  value={item.id}
                  onChange={setActive}
                  options={items.map((s) => ({ id: s.id, name: '#' + s.id + ' · ' + s.text.slice(0, 55) }))}
                />
              )}
              <SuggestionDetails
                key={item.id}
                item={item}
                execute={execute}
                disabled={!c.enabled || !c.logChannelId}
              />
              {!c.logChannelId && tab === 'open' && <small>Kies eerst een uitkomstkanaal.</small>}
            </>
          ) : (
            <Empty>{tab === 'open' ? 'Geen open suggesties.' : 'Nog geen besluiten.'}</Empty>
          )}
        </Card>
      </div>
    </div>
  )
}

const views = { tickets: Tickets, roles: ChoiceRoles, embeds: Embeds, suggestions: Suggestions }

export default function Panels(props) {
  const View = views[props.id]
  return <View {...props} />
}
