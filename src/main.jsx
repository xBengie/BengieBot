import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Menu,
  ArrowRight,
  PackageOpen,
  Info,
  ChevronDown,
  Bell,
  FlaskConical,
  Settings,
  X,
  TriangleAlert,
  CircleCheck,
  Radio,
  LoaderCircle,
  SlidersHorizontal,
  Server,
} from 'lucide-react'
import { Context, useApp, nav, keys, groups, Btn } from './ui.jsx'
import Dashboard, { ActivityPage, Modules, Feed } from './Dashboard.jsx'
import Editor from './Editor.jsx'
import { Lab, SettingsPage } from './Lab.jsx'
import './style.css'
import Login from './Login.jsx'
import About from './About.jsx'

const getRoute = () => location.hash.slice(1).split('/')[0] || 'dashboard'

function Shell({ children }) {
  const { test, state, catalog, online, error, route, busy, hosted, adminName, logout, release } = useApp()
  const [open, setOpen] = useState(false)
  const [menu, setMenu] = useState('')
  const [seen, mark] = useState(Number(localStorage.getItem('bengie-read') || 0))
  const unread = seen < (state.activity[0]?.at || 0)
  function toggle(id) {
    setMenu((m) => (m === id ? '' : id))
    if (id === 'bell') {
      const t = Date.now()
      mark(t)
      localStorage.setItem('bengie-read', t)
    }
  }
  useEffect(() => {
    setOpen(false)
    setMenu('')
    window.scrollTo(0, 0)
    const nav = document.querySelector('nav')
    const current = nav?.querySelector('a.active')
    if (current) {
      const pos = current.getBoundingClientRect(),
        box = nav.getBoundingClientRect()
      if (route === 'dashboard') nav.scrollTop = 0
      else if (pos.bottom > box.bottom - 8 || pos.top < box.top + 8)
        nav.scrollTop += pos.top - box.top - box.height / 2
    }
  }, [route])
  useEffect(() => {
    const key = (e) => {
      if (e.key === 'Escape') {
        setMenu('')
        setOpen(false)
      }
    }
    const out = (e) => {
      if (!e.target.closest('.menuhost')) setMenu('')
    }
    window.addEventListener('keydown', key)
    window.addEventListener('pointerdown', out)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener('pointerdown', out)
    }
  }, [])
  const mode = test ? 'Testmodus' : online ? 'Live' : 'Offline'
  const name = state.config.profile.name
  const availableVersion = state.latestRelease?.version
  const updateAvailable =
    availableVersion &&
    release?.version &&
    !release.pendingVersion &&
    availableVersion.localeCompare(release.version, 'nl', { numeric: true }) > 0
  return (
    <div className={'shell ' + (open ? 'open' : '')}>
      {open && <div className="shade" onClick={() => setOpen(false)} />}
      <aside>
        <a className="brand" href="#dashboard">
          <img alt="" src="/bengie.png" />
          <span>
            Bengie<span>Bot</span>
          </span>
        </a>
        <nav onClick={() => setOpen(false)}>
          {groups.map(([group, ...ids]) => (
            <div className="navgroup" key={group}>
              <div className="groupname">{group}</div>
              {ids.map((id) => {
                const [label, Icon] = nav[id]
                return (
                  <a
                    key={id}
                    href={'#' + id}
                    className={id === route ? 'active' : ''}
                    aria-current={id === route ? 'page' : undefined}
                  >
                    <Icon size={18} />
                    {label}
                    {id === 'tickets' && state.tickets.some((t) => t.status === 'open') && (
                      <span className="navcount">
                        {state.tickets.filter((t) => t.status === 'open').length}
                      </span>
                    )}
                  </a>
                )
              })}
            </div>
          ))}
        </nav>
        <div className="sidefoot">
          <a href="#profile" title="Botprofiel">
            <div className="botavatar">
              <img src={state.config.profile.avatar || '/bengie.png'} alt="" />
              <i className={test || online ? '' : 'off'} />
            </div>
            <div>
              <strong className="ellipsis">{name}</strong>
              <small>{release?.version ? 'Versie ' + release.version : 'Communitybot'}</small>
            </div>
          </a>
          <a href="#settings" className="iconbtn" aria-label="Instellingen">
            <Settings size={19} />
          </a>
        </div>
      </aside>
      <main>
        <div className="top">
          <div className="row">
            <button className="iconbtn mobile" aria-label="Menu" onClick={() => setOpen(true)}>
              <Menu size={22} />
            </button>
            <div className="menuhost">
              <button className="guild row" onClick={() => toggle('guild')}>
                <img alt="" src={catalog.icon || '/banner.png'} />
                <b className="ellipsis">{catalog.name || 'Geen server'}</b>
                <ChevronDown size={16} />
              </button>
              {menu === 'guild' && (
                <div className="dropdown left">
                  <strong>{catalog.name}</strong>
                  <small>{test ? 'Lokale testserver' : catalog.count + ' leden'}</small>
                  <a href="#settings">
                    <Server size={16} /> Discord-verbinding
                  </a>
                  <a href="#stats">
                    <SlidersHorizontal size={16} /> Serverstats
                  </a>
                </div>
              )}
            </div>
          </div>
          <div className="actions row">
            {busy && <LoaderCircle className="spin" size={18} />}
            <div className="menuhost">
              <button className={'mode ' + (!test ? 'live' : '')} onClick={() => toggle('mode')}>
                {test ? <FlaskConical size={16} /> : <Radio size={16} />}
                {mode}
                <ChevronDown size={14} />
              </button>
              {menu === 'mode' && (
                <div className="dropdown">
                  <strong>{mode}</strong>
                  <p>
                    {test
                      ? 'Je werkt met voorbeeldgegevens. Discord ontvangt geen acties.'
                      : 'Wijzigingen gelden voor je Discord-server.'}
                  </p>
                  {test && (
                    <a href="#test">
                      <FlaskConical size={16} />
                      Open testcentrum
                    </a>
                  )}
                  <a href="#settings">
                    <Settings size={16} />
                    {test ? 'Discord verbinden' : 'Verbinding beheren'}
                  </a>
                </div>
              )}
            </div>
            <div className="menuhost">
              <button className="bell iconbtn" onClick={() => toggle('bell')} aria-label="Meldingen">
                <Bell size={20} />
                {unread && <i />}
              </button>
              {menu === 'bell' && (
                <div className="dropdown notifications">
                  <strong>Meldingen</strong>
                  <Feed limit={5} />
                  <a href="#activity">
                    Activiteitenlog <ArrowRight size={15} />
                  </a>
                </div>
              )}
            </div>
            <div className="divider" />
            <div className="menuhost">
              <button className="user row" aria-label="Beheerdersmenu" onClick={() => toggle('user')}>
                <img className="avatar" alt="" src="/admin.svg" />
                <ChevronDown size={16} />
              </button>
              {menu === 'user' && (
                <div className="dropdown">
                  <strong>{adminName || 'Lokale beheerder'}</strong>
                  {hosted && (
                    <button className="btn small" onClick={logout}>
                      Uitloggen
                    </button>
                  )}
                  <a href="#profile">
                    <img src="/bengie.png" width="18" alt="" /> Botprofiel
                  </a>
                  <a href="#settings">
                    <Settings size={16} />
                    Instellingen
                  </a>
                  <a href="#about">
                    <Info size={16} />
                    Over BengieBot
                  </a>
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="container" onClick={() => setMenu('')}>
          {error && <p className="notice">{error}</p>}
          {route !== 'settings' && updateAvailable && (
            <a className="textlink update-link" href="#settings">
              <PackageOpen size={16} /> BengieBot {availableVersion} is beschikbaar <ArrowRight size={15} />
            </a>
          )}
          {children}
        </div>
      </main>
    </div>
  )
}

function App() {
  const [loginScreen, requireLogin] = useState(null)
  const [loginError, loginMessage] = useState(() => {
    const code = new URLSearchParams(location.search).get('login')
    if (!code) return ''
    history.replaceState(null, '', location.pathname + location.hash)
    return code === 'denied'
      ? 'Dit Discord-account heeft geen toegang.'
      : 'Discord-aanmelding is niet gelukt. Probeer opnieuw.'
  })
  const [stopped, setStopped] = useState(false)
  const [data, setData] = useState(null),
    [route, go] = useState(getRoute),
    [busy, wait] = useState(false),
    [toast, setToast] = useState(null),
    [offline, setOffline] = useState(false),
    [dialog, setDialog] = useState(null)
  const pending = useRef(false),
    to = useRef(null),
    generation = useRef(0),
    dirty = useRef(false)
  function notify(message, failed = false) {
    clearTimeout(to.current)
    setToast({ message, failed })
    to.current = setTimeout(() => setToast(null), failed ? 7200 : 4200)
  }
  function confirm(text) {
    return new Promise((resolve) =>
      setDialog({
        text,
        close: (ok) => {
          setDialog(null)
          resolve(ok)
        },
      }),
    )
  }
  function lock(options) {
    setData(null)
    requireLogin(options)
    setToast(null)
    setDialog(null)
    setOffline(false)
  }
  async function login(password) {
    loginMessage('')
    const res = await fetch('/api/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    })
    if (!res.ok) throw Error((await res.json()).error || 'Inloggen mislukt.')
    requireLogin(null)
  }
  async function logout() {
    if (dirty.current && !(await confirm('Uitloggen en niet-opgeslagen wijzigingen weggooien?'))) return
    const result = await request('logout', {})
    if (result) location.replace('/')
  }
  async function read() {
    if (pending.current) return
    const serial = ++generation.current
    try {
      const r = await fetch('/api/state', { cache: 'no-store' })
      if (r.status === 401) {
        const options = await r.json()
        if (serial === generation.current) lock(options)
        return
      }
      if (!r.ok) throw Error()
      const json = await r.json()
      if (serial === generation.current) {
        setData(json)
        setOffline(false)
      }
    } catch {
      if (serial === generation.current) setOffline(true)
    }
  }
  useEffect(() => {
    if (stopped || loginScreen) return
    read()
    const timer = setInterval(() => {
      if (!document.hidden && !stopped) read()
    }, 12000)
    const hash = () => {
      if (
        dirty.current &&
        getRoute() !== route &&
        !window.confirm('Je hebt nog niet opgeslagen. Wijzigingen weggooien?')
      ) {
        history.replaceState(null, '', '#' + route)
        return
      }
      go(getRoute())
    }
    const warn = (e) => {
      if (dirty.current) {
        e.preventDefault()
        e.returnValue = ''
      }
    }
    window.addEventListener('hashchange', hash)
    window.addEventListener('beforeunload', warn)
    return () => {
      window.removeEventListener('hashchange', hash)
      window.removeEventListener('beforeunload', warn)
      clearInterval(timer)
    }
  }, [route, stopped, loginScreen])
  async function request(endpoint, body, question, quiet = false) {
    if (pending.current) return null
    if (question && !(await confirm(question))) return null
    pending.current = true
    wait(true)
    generation.current++
    let refresh = false
    try {
      const headers = { 'X-Bengie-Instance': data.instance }
      const multipart = body instanceof FormData
      if (!multipart) headers['Content-Type'] = 'application/json'
      const res = await fetch('/api/' + endpoint, {
        method: 'POST',
        headers,
        body: multipart ? body : JSON.stringify(body),
      })
      const json = await res.json()
      if (res.status === 401) {
        lock(json)
        return null
      }
      if (!res.ok) throw new Error(json.error || 'Actie mislukt.')
      if (endpoint === 'logout') return json
      if (json.stopped) {
        setStopped(true)
        return json
      }
      if (endpoint === 'upload' || endpoint === 'crop') return json.url
      const { result, ...latest } = json
      setData(latest)
      if (!quiet) notify(result.message, result.ok === false)
      return result
    } catch (e) {
      notify(e.message, true)
      refresh = true
      return null
    } finally {
      pending.current = false
      wait(false)
      if (refresh) read()
    }
  }
  const act = (type, payload = {}, question) => request('action', { type, payload }, question)
  const upload = (file) => {
    const form = new FormData()
    form.append('file', file)
    return request('upload', form)
  }
  const value = { ...data, route, busy, notify, act, request, upload, confirm, dirty, logout }
  if (loginScreen) return <Login {...loginScreen} errorMessage={loginError} onLogin={login} />
  if (stopped)
    return (
      <div className="loading">
        <img width="72" alt="" src="/bengie.png" />
        <h2>BengieBot is gestopt</h2>
        <p>Je kunt dit tabblad sluiten.</p>
      </div>
    )
  if (!data)
    return (
      <div className="loading">
        <img width="72" alt="" src="/bengie.png" />
        {offline ? 'Geen verbinding met BengieBot. Controleer of de server draait.' : 'BengieBot laden…'}
        {offline && <button onClick={read}>Opnieuw proberen</button>}
      </div>
    )
  const contents =
    route === 'modules' ? (
      <Modules />
    ) : route === 'activity' ? (
      <ActivityPage />
    ) : route === 'test' ? (
      <Lab />
    ) : route === 'settings' ? (
      <SettingsPage />
    ) : route === 'about' ? (
      <About />
    ) : keys.includes(route) || route === 'profile' ? (
      <Editor key={route} id={route} />
    ) : (
      <Dashboard />
    )
  return (
    <Context.Provider value={value}>
      <Shell key={data.instance}>{contents}</Shell>
      {(toast || offline) && (
        <div className={'toast ' + (toast?.failed || offline ? 'fail' : '')} role="status">
          {toast?.failed || offline ? <TriangleAlert size={20} /> : <CircleCheck size={20} />}
          <span>{offline ? 'Verbinding met de server verbroken.' : toast.message}</span>
          <button
            aria-label="Sluiten"
            onClick={() => {
              setToast(null)
              if (offline) read()
            }}
          >
            <X size={16} />
          </button>
        </div>
      )}
      {dialog && (
        <div
          className="modalbg"
          onClick={() => dialog.close(false)}
          onKeyDown={(e) => e.key === 'Escape' && dialog.close(false)}
        >
          <div
            className="modal card"
            role="dialog"
            aria-modal="true"
            aria-label="Bevestigen"
            onClick={(e) => e.stopPropagation()}
          >
            <h2>Bevestigen</h2>
            <p>{dialog.text}</p>
            <div className="row">
              <Btn autoFocus onClick={() => dialog.close(false)}>
                Annuleren
              </Btn>
              <Btn primary onClick={() => dialog.close(true)}>
                Doorgaan
              </Btn>
            </div>
          </div>
        </div>
      )}
    </Context.Provider>
  )
}
createRoot(document.getElementById('root')).render(<App />)
