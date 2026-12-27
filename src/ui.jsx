import React, { createContext, useContext, useState, useRef } from 'react'
import {
  LayoutDashboard,
  Gift,
  Ticket,
  Link2,
  Trophy,
  ChartNoAxesCombined,
  ShieldCheck,
  Lightbulb,
  Tags,
  Bot,
  Activity,
  FlaskConical,
  Settings,
  Info,
  PackageOpen,
  Trash2,
  Upload,
  X,
  ChevronDown,
  Plus,
  UserRoundCheck,
  Send,
  Layers,
  Hand,
} from 'lucide-react'

import CropButton from './Crop.jsx'
export const Context = createContext(null)
export const useApp = () => useContext(Context)
export const nav = {
  dashboard: ['Dashboard', LayoutDashboard],
  test: ['Testcentrum', FlaskConical, 'Simuleer Discord-acties met je opgeslagen instellingen.', '#f4df47'],
  welcome: ['Welkom', Hand, 'Begroet nieuwe leden met een persoonlijk bericht.', '#f4df47'],
  giveaways: ['Giveaways', Gift, 'Organiseer een trekking met deelnamevoorwaarden.', '#ecb963'],
  invites: ['Invites', Link2, 'Volg uitnodigingen en ontdek je beste wervers.', '#59c4f6'],
  levels: ['Chatlevels', Trophy, 'Beloon actieve leden met XP en levelrollen.', '#f4df47'],
  tickets: ['Tickets', Ticket, 'Beheer hulpvragen, toegang en transcripten.', '#74d7b3'],
  suggestions: ['Suggesties', Lightbulb, 'Verzamel ideeën en deel je beslissing.', '#e0e0e3'],
  autorole: ['Automatische rollen', UserRoundCheck, 'Geef nieuwe leden direct de juiste rollen.', '#6de3cd'],
  roles: ['Keuzerollen', Tags, 'Laat leden zelf hun rollen kiezen via knoppen.', '#eb88b6'],
  stats: ['Serverstats', ChartNoAxesCombined, 'Toon live ledentellers in spraakkanalen.', '#70a5ff'],
  embeds: ['Embeds', Layers, 'Maak berichten die automatisch mee veranderen.', '#879bff'],
  dm: ['Privéberichten', Send, 'Stuur een persoonlijk bericht namens de bot.', '#6acbea'],
  moderation: ['Moderatie', ShieldCheck, 'Beheer waarschuwingen, time-outs, kicks en bans.', '#ff8978'],
  purge: ['Purge', Trash2, 'Verwijder meerdere berichten uit een kanaal.', '#ed90b0'],
  profile: ['Botprofiel', Bot, 'Personaliseer de naam, profielfoto en banner van BengieBot.', '#f4df47'],
  settings: ['Instellingen', Settings, 'Beheer je Discord-verbinding, updates en testomgeving.'],
  about: ['Over BengieBot', Info],
  updates: ['Updates', PackageOpen],
  activity: ['Activiteitenlog', Activity, 'Bekijk de laatste 300 gebeurtenissen van je bot.'],
  modules: ['Modules', Layers, 'Stel elke module apart in en bepaal wat er actief is.'],
}
export const groups = [
  ['Algemeen', 'dashboard', 'modules', 'test'],
  ['Community', 'welcome', 'giveaways', 'invites', 'levels', 'tickets', 'suggestions'],
  ['Serverbeheer', 'autorole', 'roles', 'stats', 'embeds', 'dm', 'moderation', 'purge'],
  ['Systeem', 'profile', 'activity', 'settings', 'about'],
]
export const keys = [
  'welcome',
  'giveaways',
  'tickets',
  'levels',
  'invites',
  'suggestions',
  'roles',
  'autorole',
  'stats',
  'embeds',
  'dm',
  'moderation',
  'purge',
]
export const number = (n) => Number(n).toLocaleString('nl-NL')
export const date = (t) =>
  new Date(t).toLocaleString('nl-NL', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
export function time(t) {
  const mins = Math.floor((Date.now() - t) / 60000)
  if (mins < 1) return 'Zojuist'
  if (mins < 60) return mins + ' min'
  if (mins < 1440) return Math.floor(mins / 60) + ' uur'
  return Math.floor(mins / 1440) + ' d'
}
export function BadgeIcon({ id, size = 20, color, icon }) {
  const Icon = icon || nav[id]?.[1] || Activity
  return (
    <span className="badge-icon" style={{ '--tone': color || nav[id]?.[3] || '#f4df47' }}>
      <Icon size={size} />
    </span>
  )
}
export function Btn({ children, icon: Icon, primary, danger, small, className = '', ...rest }) {
  const { busy } = useApp()
  return (
    <button
      type="button"
      className={
        'btn ' + (primary ? 'primary ' : '') + (danger ? 'danger ' : '') + (small ? 'small ' : '') + className
      }
      {...rest}
      disabled={busy || rest.disabled}
    >
      {Icon && <Icon size={small ? 15 : 17} />} {children}
    </button>
  )
}
export function Toggle({ value, onChange, label }) {
  const { busy } = useApp()
  return (
    <button
      type="button"
      disabled={busy}
      className={'toggle ' + (value ? 'on' : '')}
      role="switch"
      aria-label={label}
      aria-checked={value}
      onClick={(e) => {
        e.preventDefault()
        e.stopPropagation()
        onChange(!value)
      }}
    >
      <span />
    </button>
  )
}
export function Card({ title, extra, children, className = '', icon: Icon }) {
  return (
    <section className={'card ' + className}>
      {title && (
        <div className="row split sectionhead">
          <h2>
            {Icon && <Icon size={19} />}
            {title}
          </h2>
          {extra}
        </div>
      )}
      {children}
    </section>
  )
}
export function Head({ id, children, title, desc }) {
  return (
    <header className="heading">
      <div>
        <h1>{title || nav[id]?.[0]}</h1>
        {(desc || nav[id]?.[2]) && <p>{desc || nav[id]?.[2]}</p>}
      </div>
      <div className="row wrap">{children}</div>
    </header>
  )
}
export function Field({ label, hint, children }) {
  return (
    <div className="field">
      {label && <span className="fieldname">{label}</span>}
      {children}
      {hint && <small>{hint}</small>}
    </div>
  )
}
export function Input({ label, hint, value, onChange, area, type = 'text', ...rest }) {
  const Tag = area ? 'textarea' : 'input'
  return (
    <Field label={label} hint={hint}>
      <Tag
        aria-label={label || rest.placeholder}
        type={type}
        value={value ?? ''}
        onChange={(e) =>
          onChange(type === 'number' && e.target.value !== '' ? Number(e.target.value) : e.target.value)
        }
        {...rest}
      />
    </Field>
  )
}
export function Select({ label, hint, options, value, onChange, placeholder, ...rest }) {
  return (
    <Field label={label} hint={hint}>
      <div className="select">
        <select
          aria-label={label || placeholder}
          value={value ?? ''}
          onChange={(e) => onChange(e.target.value)}
          {...rest}
        >
          {placeholder !== undefined && <option value="">{placeholder}</option>}
          {value && !options.some((o) => o.id === value) && <option value={value}>{value} (onbekend)</option>}
          {options.map((o) => (
            <option key={o.id} value={o.id}>
              {o.name}
            </option>
          ))}
        </select>
        <ChevronDown size={16} />
      </div>
    </Field>
  )
}
export function Channel({ type = 'text', ...props }) {
  const { catalog } = useApp()
  return (
    <Select
      options={catalog.channels
        .filter((c) => c.type === type)
        .map((c) => ({ ...c, name: (type === 'text' ? '#  ' : '') + c.name }))}
      label="Kanaal"
      placeholder="Kies een kanaal"
      {...props}
    />
  )
}
export function Member(props) {
  const { catalog } = useApp()
  return (
    <Select
      options={catalog.members.map((m) =>
        m.username ? { ...m, name: m.name + ' (@' + m.username + ')' } : m,
      )}
      label="Lid"
      placeholder="Kies een lid"
      {...props}
    />
  )
}
export function Role(props) {
  const { catalog } = useApp()
  return <Select options={catalog.roles} label="Rol" placeholder="Geen rol" {...props} />
}
export function Roles({ label, value, onChange, hint }) {
  const { catalog } = useApp()
  return (
    <Field label={label} hint={hint}>
      <div className="roles">
        {catalog.roles.map((r) => (
          <button
            type="button"
            key={r.id}
            aria-pressed={value.includes(r.id)}
            className={value.includes(r.id) ? 'picked' : ''}
            onClick={() =>
              onChange(value.includes(r.id) ? value.filter((id) => id !== r.id) : [...value, r.id])
            }
          >
            <i style={{ background: r.color }} />
            {r.name}
            {value.includes(r.id) ? <X size={13} /> : <Plus size={13} />}
          </button>
        ))}
        {!catalog.roles.length && <p>Geen rollen beschikbaar.</p>}
      </div>
    </Field>
  )
}
export function Remove({ onClick, title = 'Verwijderen' }) {
  return (
    <button className="iconbtn remove" onClick={onClick} type="button" title={title} aria-label={title}>
      <Trash2 size={17} />
    </button>
  )
}
export function Empty({ children }) {
  return <div className="empty">{children}</div>
}
export function UploadBox({ value, label, onChange, ratio, link = false }) {
  const input = useRef(null)
  const { upload } = useApp()
  const [drag, setDrag] = useState(false)
  async function send(file) {
    if (!file) return
    const path = await upload(file)
    if (path) onChange(path)
  }
  return (
    <Field label={label}>
      <div
        className={'upload ' + (drag ? 'drag' : '')}
        onDragOver={(e) => {
          e.preventDefault()
          setDrag(true)
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDrag(false)
          send(e.dataTransfer.files[0])
        }}
      >
        <input
          hidden
          ref={input}
          type="file"
          accept="image/jpeg,image/png,image/webp,image/gif"
          aria-label={'Upload ' + label}
          onChange={(e) => {
            send(e.target.files[0])
            e.target.value = ''
          }}
        />
        {value && <img src={value} alt="" className="thumb" />}
        <button className="uploader" type="button" onClick={() => input.current.click()}>
          <Upload size={19} />
          <span>
            <b>{value ? 'Vervangen' : 'Afbeelding uploaden'}</b>
            <small>{ratio || 'Sleep een bestand hierheen'} · max. 8 MB</small>
          </span>
        </button>
        {value && <Remove onClick={() => onChange('')} />}
      </div>
      {ratio && value.startsWith('/uploads/') && (
        <CropButton label={label} value={value} banner={label === 'Profielbanner'} onChange={onChange} />
      )}
      {link && (
        <input
          aria-label={label + ' URL'}
          type="url"
          placeholder="Of plak een https://-link"
          value={value.startsWith('/uploads/') ? '' : value}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
    </Field>
  )
}
export function Preview({ cfg, buttons = [], privateReply = false }) {
  const {
    catalog,
    state: {
      config: { profile },
    },
  } = useApp()
  const fmt = (s) =>
    s
      ?.replaceAll('{user}', '@Milan')
      .replaceAll('{username}', 'Milan')
      .replaceAll('{server}', catalog.name)
      .replaceAll('{count}', catalog.count)
      .replace(/<@!?(\d+)>/g, (_, id) => '@' + (catalog.members.find((m) => m.id === id)?.name || id))
      .replace(/<t:(\d+):[a-zA-Z]>/g, (_, v) => date(v * 1000))
      .replaceAll('**', '')
  const url = (s) => (typeof s === 'string' ? s : s?.url)?.replace('attachment://', '/uploads/')
  const color = typeof cfg.color === 'number' ? '#' + cfg.color.toString(16).padStart(6, '0') : cfg.color
  return (
    <div className="discord">
      <img alt="" className="avatar" src={profile.avatar || '/bengie.png'} />
      <div>
        <div className="row">
          {profile.name}
          <span className="apptag">APP</span>
          <small>Vandaag</small>
        </div>
        <div className="embed" style={{ borderColor: color }}>
          {url(cfg.thumbnail) && <img alt="" className="embedicon" src={url(cfg.thumbnail)} />}
          <strong>{fmt(cfg.title)}</strong>
          <div>{fmt(cfg.description)}</div>
          {cfg.fields?.map((field, i) => (
            <div key={i}>
              <b>{fmt(field.name)}</b>
              <br />
              {fmt(field.value)}
            </div>
          ))}
          {url(cfg.image) && <img className="embedimage" alt="" src={url(cfg.image)} />}
          <small>{fmt(cfg.footer?.text ?? cfg.footer)}</small>
        </div>
        {buttons.length > 0 && (
          <div className="row wrap">
            {buttons.map((b, i) => (
              <span className="discordbtn" key={i}>
                {b}
              </span>
            ))}
          </div>
        )}
        {privateReply && <small>Alleen jij kunt dit zien</small>}
      </div>
    </div>
  )
}
const palette = [
  '#f4df47',
  '#d2b734',
  '#161616',
  '#ffffff',
  '#53ce9e',
  '#609af6',
  '#a881fd',
  '#f08bac',
  '#ef5f61',
]
export function ColorField({ label = 'Randkleur', value, onChange }) {
  const valid = /^#[0-9a-f]{6}$/i.test(value)
  return (
    <Field label={label}>
      <div className="colors">
        <div className="hexcode">
          <input
            aria-label={label + ' kiezen'}
            type="color"
            value={valid ? value : '#f4df47'}
            onChange={(e) => onChange(e.target.value)}
          />
          <input
            type="text"
            spellCheck={false}
            aria-invalid={!valid}
            aria-label={label + ' hexcode'}
            maxLength={7}
            value={value || ''}
            onChange={(e) => {
              const s = e.target.value.trim()
              onChange(!s || s.startsWith('#') ? s : '#' + s)
            }}
          />
        </div>
        <div className="swatches">
          {palette.map((tone) => (
            <button
              type="button"
              aria-label={label + ' ' + tone}
              title={tone}
              key={tone}
              style={{ background: tone }}
              aria-pressed={tone === value?.toLowerCase()}
              onClick={() => onChange(tone)}
            />
          ))}
        </div>
      </div>
      {!valid && <small>Gebruik zes cijfers of letters, bijvoorbeeld #F4DF47.</small>}
    </Field>
  )
}
export function EmbedFields({ value: v, onChange, welcome }) {
  const field = (key) => ({ value: v[key] || '', onChange: (x) => onChange({ ...v, [key]: x }) })
  return (
    <>
      <Input label="Titel" maxLength={256} {...field('title')} />
      <Input
        label="Beschrijving"
        area
        rows="4"
        maxLength={4096}
        {...field('description')}
        hint={welcome ? 'Variabelen • {user}, {username}, {server}, {count}' : undefined}
      />
      <Input label="Voettekst" maxLength={1000} {...field('footer')} />
      <ColorField {...field('color')} />
      <UploadBox label="Banner" link {...field('image')} />
      <UploadBox label="Profielfoto / miniatuur" link {...field('thumbnail')} />
    </>
  )
}
export function Tabbar({ value, onChange, items }) {
  return (
    <div className="tabbar">
      {items.map(([id, n]) => (
        <button
          key={id}
          type="button"
          className={id === value ? 'selected' : ''}
          onClick={() => onChange(id)}
        >
          {n}
        </button>
      ))}
    </div>
  )
}
