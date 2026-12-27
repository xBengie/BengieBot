import React, { useState } from 'react'
import {
  Users,
  MessagesSquare,
  Ticket,
  Gift,
  TrendingUp,
  TrendingDown,
  ArrowRight,
  ChevronDown,
  ChevronRight,
  CalendarDays,
  Search,
  UserRoundPlus,
} from 'lucide-react'
import { useApp, nav, keys, Head, Card, BadgeIcon, Toggle, Select, Empty, number, date, time } from './ui.jsx'

function points(values, w, h, max, offset = 0) {
  return values.map((value, i) => [
    (i * w) / (values.length - 1),
    h - ((value - offset) * h) / Math.max(1, max - offset),
  ])
}
function curve(points) {
  return points.reduce((path, [x, y], i) => {
    if (!i) return 'M' + x + ' ' + y
    const [a, b] = points[i - 1]
    const d = (x - a) * 0.44
    return path + ' C' + (a + d) + ' ' + b + ',' + (x - d) + ' ' + y + ',' + x + ' ' + y
  }, '')
}
function Spark({ values, id, color }) {
  const low = Math.min(...values),
    high = Math.max(...values)
  const line = curve(points(values, 96, 28, high, low))
  return (
    <svg className="spark" viewBox="-1 -2 98 37" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <linearGradient id={id} x2="0" y2="1">
          <stop stopColor={color} stopOpacity=".33" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={line + ' L96 35 L0 35Z'} fill={'url(#' + id + ')'} />
      <path
        d={line}
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
    </svg>
  )
}
function Metric({ title, value, color, icon, delta, values, id, foot }) {
  return (
    <div className="card metric" style={{ '--tone': color }}>
      <div className="row">
        <BadgeIcon icon={icon} color={color} size={19} />
        <span>{title}</span>
      </div>
      <div className="metricline">
        <strong>{number(value)}</strong>
        {delta !== undefined && delta !== 0 && (
          <span className={'delta ' + (delta < 0 ? 'negative' : '')}>
            {delta >= 0 ? <TrendingUp size={13} /> : <TrendingDown size={13} />}
            {Math.abs(delta).toLocaleString('nl-NL', { maximumFractionDigits: 1 })}%
          </span>
        )}
      </div>
      <div className="metricfoot">{foot}</div>
      {values && <Spark values={values} id={id} color={color} />}
    </div>
  )
}
function Chart({ days }) {
  const [metric, setMetric] = useState('messages')
  const [hover, setHover] = useState(null)
  const series = days.map((d) => d[metric]),
    top = Math.max(...series, 1)
  const step = 10 ** Math.floor(Math.log10(top / 4))
  const max = Math.ceil(top / 4 / step) * 4 * step
  const color = metric === 'messages' ? '#f4df47' : '#83d8c0'
  const coords = points(series, 640, 200, max)
  const path = curve(coords)
  const active = coords[hover]
  const labels = new Set(Array.from({ length: 7 }, (_, i) => Math.round((i * (days.length - 1)) / 6)))
  return (
    <section className="card chart">
      <div className="sectionhead row split">
        <h2>Serveractiviteit</h2>
        <div className="charttabs">
          {[
            ['messages', 'Berichten'],
            ['joins', 'Nieuwe leden'],
          ].map(([key, title]) => (
            <button key={key} className={metric === key ? 'current' : ''} onClick={() => setMetric(key)}>
              {title}
            </button>
          ))}
        </div>
      </div>
      <div
        className={days.length > 7 ? 'plot dense' : 'plot'}
        onPointerLeave={() => setHover(null)}
        onPointerMove={(e) => {
          const b = e.currentTarget.getBoundingClientRect()
          setHover(
            Math.max(
              0,
              Math.min(series.length - 1, Math.round(((e.clientX - b.left) / b.width) * (series.length - 1))),
            ),
          )
        }}
      >
        {[0, 1, 2, 3, 4].map((i) => (
          <div key={i} className="gridline" style={{ top: i * 25 + '%' }}>
            <span>{number((max * (4 - i)) / 4)}</span>
          </div>
        ))}
        <svg viewBox="0 0 640 200" preserveAspectRatio="none" className="graph">
          <defs>
            <linearGradient id="area" x2="0" y2="1">
              <stop stopColor={color} stopOpacity=".30" />
              <stop offset="1" stopColor={color} stopOpacity="0.015" />
            </linearGradient>
          </defs>
          <path d={path + 'L640 200H0Z'} fill="url(#area)" />
          <path
            d={path}
            fill="none"
            strokeWidth="2.8"
            vectorEffect="non-scaling-stroke"
            strokeLinecap="round"
            stroke={color}
          />
        </svg>
        {coords.map(([x, y], i) => (
          <React.Fragment key={i}>
            {labels.has(i) && (
              <span className="xlabel" style={{ left: x / 6.4 + '%' }}>
                {days[i].label}
              </span>
            )}
            {(days.length <= 7 || hover === i) && (
              <span
                className={'dot ' + (hover === i ? 'hover' : '')}
                style={{ top: y / 2 + '%', left: x / 6.4 + '%', background: color }}
              />
            )}
          </React.Fragment>
        ))}
        {active && (
          <div className="cross" style={{ left: active[0] / 6.4 + '%' }}>
            <div
              className="tip"
              style={{
                top: Math.max(0, active[1] / 2 - 23) + '%',
                ...(hover > series.length / 2 ? { right: 12 } : { left: 12 }),
              }}
            >
              {days[hover].full}
              <strong>
                {number(series[hover])} {metric === 'messages' ? 'berichten' : 'nieuwe leden'}
              </strong>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
export function Feed({ limit, filter = '' }) {
  const {
    state: { activity },
  } = useApp()
  const labels = {
    welcome: 'Nieuw lid',
    giveaways: 'Giveaway',
    tickets: 'Ticket',
    levels: 'Chatlevel',
    roles: 'Keuzerol',
    suggestions: 'Suggestie',
    invites: 'Uitnodiging',
  }
  const rows = activity.filter((a) => !filter || a.key === filter).slice(0, limit)
  return rows.length ? (
    <div className="feed">
      {rows.map((a, i) => (
        <div className="event" key={i}>
          <BadgeIcon
            id={a.key}
            icon={a.key === 'welcome' ? UserRoundPlus : undefined}
            color={a.kind === 'error' ? '#ff7379' : undefined}
            size={17}
          />
          <div>
            <strong>
              {(a.text.endsWith('bijgewerkt') ? 'Instellingen' : labels[a.key]) ||
                nav[a.key]?.[0] ||
                'Systeem'}
            </strong>
            <p className={limit ? 'ellipsis' : ''}>{a.text}</p>
          </div>
          <small title={date(a.at)}>{limit ? time(a.at) : date(a.at)}</small>
        </div>
      ))}
    </div>
  ) : (
    <Empty>Nog geen activiteit.</Empty>
  )
}
export function ActivityPage() {
  const [filter, set] = useState('')
  return (
    <>
      <Head id="activity">
        <Select
          placeholder="Alle modules"
          options={[...keys, 'profile', 'updates', 'system'].map((id) => ({
            id,
            name: nav[id]?.[0] || 'Systeem',
          }))}
          value={filter}
          onChange={set}
        />
      </Head>
      <Card>
        <Feed filter={filter} />
      </Card>
    </>
  )
}
export function Modules({ home = false }) {
  const {
    state: { config },
    request,
  } = useApp()
  const [filter, set] = useState(''),
    [q, search] = useState('')
  const list = keys.filter(
    (k) =>
      nav[k][0].toLowerCase().includes(q.toLowerCase()) && (!filter || String(config[k].enabled) === filter),
  )
  const count = keys.filter((k) => config[k].enabled).length
  const top = home ? (
    <div className="row split sectionlabel">
      <h2>
        Modules <span className="pill-count">{count} actief</span>
      </h2>
      <a className="textlink" href="#modules">
        Alle modules <ArrowRight size={16} />
      </a>
    </div>
  ) : (
    <Head id="modules">
      <div className="search">
        <Search size={16} />
        <input
          placeholder="Zoek een module"
          aria-label="Zoek een module"
          value={q}
          onChange={(e) => search(e.target.value)}
        />
      </div>
      <Select
        value={filter}
        onChange={set}
        placeholder="Alle modules"
        options={[
          { id: 'true', name: 'Actief' },
          { id: 'false', name: 'Uitgeschakeld' },
        ]}
      />
    </Head>
  )
  return (
    <>
      {top}
      <div className="modulegrid">
        {list.slice(0, home ? 6 : undefined).map((k) => (
          <div className="card module" key={k}>
            <div className="row split">
              <BadgeIcon id={k} />
              <Toggle
                label={nav[k][0]}
                value={config[k].enabled}
                onChange={(enabled) => request('config', { key: k, config: { ...config[k], enabled } })}
              />
            </div>
            <a href={'#' + k}>
              <h3>
                {nav[k][0]}
                <ChevronRight size={16} />
              </h3>
              <p>{nav[k][2]}</p>
            </a>
          </div>
        ))}
      </div>
      {!list.length && <Empty>Geen modules gevonden.</Empty>}
    </>
  )
}
function getDay(ago, table) {
  const d = new Date()
  d.setDate(d.getDate() - ago)
  const key = [
    d.getFullYear(),
    String(d.getMonth() + 1).padStart(2, '0'),
    String(d.getDate()).padStart(2, '0'),
  ].join('-')
  return {
    label: d.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' }).replace('.', ''),
    full: d.toLocaleDateString('nl-NL', { day: 'numeric', month: 'long' }),
    t: d.getTime(),
    joins: 0,
    leaves: 0,
    messages: 0,
    ...table[key],
  }
}
export default function Dashboard() {
  const { state, catalog } = useApp()
  const [n, setN] = useState(7)
  const all = Array.from({ length: n * 2 }, (_, i) => getDay(n * 2 - 1 - i, state.daily))
  const days = all.slice(n),
    prev = all.slice(0, n)
  const sum = (arr, key) => arr.reduce((s, d) => s + d[key], 0)
  const change = (x, y) => (y ? ((x - y) * 100) / y : undefined)
  const total = sum(days, 'messages'),
    gained = sum(days, 'joins'),
    net = gained - sum(days, 'leaves')
  const open = state.tickets.filter((t) => t.status === 'open').length
  const gifts = state.giveaways.filter((g) => g.result === null)
  const counts = days.map(
    (d, i) => catalog.count - sum(days.slice(i + 1), 'joins') + sum(days.slice(i + 1), 'leaves'),
  )
  return (
    <>
      <Head id="dashboard" desc="Een overzicht van je server en botactiviteit.">
        <div className="period">
          <CalendarDays size={16} />
          <select aria-label="Periode" value={n} onChange={(e) => setN(+e.target.value)}>
            {[7, 14, 30].map((m) => (
              <option key={m} value={m}>
                Laatste {m} dagen
              </option>
            ))}
          </select>
          <ChevronDown size={15} />
        </div>
      </Head>
      <div className="metrics">
        <Metric
          title="Totaal leden"
          value={catalog.count}
          icon={Users}
          color="#f4df47"
          delta={change(catalog.count, catalog.count - net)}
          foot={number(gained) + ' nieuwe leden'}
          values={counts}
          id="members"
        />
        <Metric
          title="Berichten"
          value={total}
          icon={MessagesSquare}
          color="#e0e0e3"
          delta={change(total, sum(prev, 'messages'))}
          foot={'Afgelopen ' + n + ' dagen'}
          values={days.map((d) => d.messages)}
          id="msgs"
        />
        <Metric
          title="Open tickets"
          value={open}
          icon={Ticket}
          color="#74d7b3"
          foot={
            state.tickets.filter((t) => t.closedAt > all[n - 1].t).length + ' gesloten in ' + n + ' dagen'
          }
          values={days.map(
            (d) =>
              state.tickets.filter((t) => t.createdAt <= d.t && (!t.closedAt || t.closedAt > d.t)).length,
          )}
          id="tickets"
        />
        <Metric
          title="Giveaways"
          value={gifts.length}
          icon={Gift}
          color="#ecb963"
          foot={number(gifts.reduce((n, g) => n + g.participants.length, 0)) + ' deelnames'}
          values={days.map(
            (d) =>
              state.giveaways.filter((g) => (g.createdAt || g.endsAt - 3600000) <= d.t && g.endsAt > d.t)
                .length,
          )}
          id="gifts"
        />
      </div>
      <div className="dashboardgrid">
        <Chart days={days} />
        <Card
          className="recent"
          title="Recente activiteit"
          extra={
            <a className="textlink" href="#activity">
              Alles <ArrowRight size={15} />
            </a>
          }
        >
          <Feed limit={5} />
        </Card>
      </div>
      <Modules home />
    </>
  )
}
