import React, { useRef, useState } from 'react'
import {
  BellRing,
  CircleCheck,
  Download,
  ExternalLink,
  LoaderCircle,
  PackageOpen,
  RefreshCw,
  Save,
  Upload,
  X,
} from 'lucide-react'
import { Btn, Card, date, Input, Toggle, useApp } from './ui.jsx'
import './updates.css'

function UpdatePackage() {
  const { hosted, busy, release, request } = useApp()
  const picker = useRef(null)
  const [uploading, setUploading] = useState(false)
  const [error, setError] = useState('')
  if (!release) return null
  const { version, packageAvailable, pendingVersion, lastUpdate } = release
  const invalidPackage = pendingVersion === 'ongeldig pakket'

  async function pick(event) {
    const file = event.target.files[0]
    event.target.value = ''
    if (!file || busy || uploading) return
    if (!/\.zip$/i.test(file.name)) {
      setError('Kies een ZIP-bestand met een ondertekende BengieBot-update.')
      return
    }
    if (file.size > 25 * 1024 * 1024) {
      setError('Het ZIP-bestand mag maximaal 25 MB groot zijn.')
      return
    }

    setError('')
    setUploading(true)
    const form = new FormData()
    form.append('file', file)
    try {
      await request(
        'update',
        form,
        'Wil je ‘' + file.name + '’ controleren en klaarzetten voor de volgende herstart?',
      )
    } finally {
      setUploading(false)
    }
  }

  function cancel() {
    request(
      'cancel-update',
      {},
      invalidPackage
        ? 'Wil je het ongeldige pakket verwijderen?'
        : 'Wil je de update naar versie ' + pendingVersion + ' annuleren? Je huidige versie blijft actief.',
    )
  }

  return (
    <Card title="Updates" icon={PackageOpen} extra={<span className="chip">Versie {version}</span>}>
      {pendingVersion && !invalidPackage && (
        <div className="update-ready row wrap" role="status">
          <CircleCheck size={18} aria-hidden="true" />
          <strong>Klaar voor herstart</strong>
          <span>Versie {pendingVersion}</span>
        </div>
      )}
      {invalidPackage ? (
        <p className="update-error" role="alert">
          Het pakket is ongeldig. Annuleer de update en upload een geldig ZIP-bestand.
        </p>
      ) : (
        <p>
          {!pendingVersion && 'Kies een ondertekend ZIP-bestand van maximaal 25 MB. '}
          {hosted ? (
            'De update wordt geïnstalleerd zodra je de server via je hostingpaneel herstart.'
          ) : (
            <>
              Sluit BengieBot af en open <code>Start BengieBot.cmd</code> om de update te installeren.
            </>
          )}{' '}
          Je instellingen en uploads blijven bewaard.
        </p>
      )}
      {pendingVersion ? (
        <Btn icon={X} danger onClick={cancel}>
          Update annuleren
        </Btn>
      ) : (
        <>
          <input
            ref={picker}
            type="file"
            accept=".zip"
            aria-label="Updatebestand"
            hidden
            disabled={busy || uploading}
            onChange={pick}
          />
          <Btn
            icon={uploading && busy ? LoaderCircle : Upload}
            className={uploading && busy ? 'update-busy' : ''}
            disabled={uploading}
            onClick={() => picker.current.click()}
          >
            {uploading && busy ? 'Update controleren…' : 'Update uploaden'}
          </Btn>
          {error && (
            <small className="update-error" role="alert">
              {error}
            </small>
          )}
          {lastUpdate && <small>Laatst bijgewerkt op {date(lastUpdate)}</small>}
        </>
      )}
      {packageAvailable && (
        <div className="update-download">
          <a className="textlink" href="/api/release" download>
            <Download size={16} aria-hidden="true" /> Basispakket downloaden
          </a>
          <small>Schone ZIP zonder je instellingen of uploads.</small>
        </div>
      )}
    </Card>
  )
}

function isGitHubLink(value) {
  try {
    const url = new URL(value)
    return (
      url.protocol === 'https:' &&
      !url.username &&
      !url.password &&
      !url.port &&
      ['github.com', 'raw.githubusercontent.com'].includes(url.hostname)
    )
  } catch {
    return false
  }
}

function UpdateNotifications() {
  const { state, request, act, test, busy } = useApp()
  const [draft, setDraft] = useState(null)
  const saved = state.config.updates
  if (!saved) return null
  const { latestRelease, lastReleaseCheck } = state
  const settings = draft || saved
  const feedUrl = settings.feedUrl.trim()
  const invalid = Boolean(feedUrl) && !isGitHubLink(feedUrl)
  const changed = feedUrl !== saved.feedUrl || settings.notifyOwner !== saved.notifyOwner

  async function save() {
    if (!changed) return true
    const result = await request('config', {
      key: 'updates',
      config: { feedUrl, notifyOwner: settings.notifyOwner },
    })
    if (result) setDraft(null)
    return Boolean(result)
  }

  async function check() {
    if (await save()) await act('updates.check', {})
  }

  return (
    <Card title="Updatemeldingen" icon={BellRing}>
      <Input
        type="url"
        label="Openbare GitHub-feed (optioneel)"
        value={settings.feedUrl}
        onChange={(value) => setDraft({ ...settings, feedUrl: value })}
        disabled={busy}
        placeholder="https://github.com/…/bengiebot.json"
        hint="Gebruik de link naar de gepubliceerde bengiebot.json op GitHub. Laat dit veld leeg om controles uit te zetten."
        aria-invalid={invalid}
      />
      {invalid && (
        <small className="update-error" role="alert">
          Gebruik een openbare HTTPS-link op github.com of raw.githubusercontent.com.
        </small>
      )}
      <div className="row split">
        <strong>DM naar servereigenaar</strong>
        <Toggle
          label="DM naar servereigenaar"
          value={settings.notifyOwner}
          onChange={(notifyOwner) => setDraft({ ...settings, notifyOwner })}
        />
      </div>
      <p>
        BengieBot controleert de feed elke 6 uur. Met meldingen aan krijgt de eigenaar één DM per nieuwe
        versie.
        {test && ' In de testmodus simuleert BengieBot de DM.'}
      </p>
      <div className="row wrap update-actions">
        <Btn icon={Save} disabled={!changed || invalid} onClick={save}>
          Opslaan
        </Btn>
        <Btn icon={RefreshCw} disabled={!feedUrl || invalid} onClick={check}>
          Nu controleren
        </Btn>
      </div>
      {lastReleaseCheck ? <small>Laatst gecontroleerd op {date(lastReleaseCheck)}</small> : null}
      {latestRelease && (
        <div className="update-download" role="status">
          {isGitHubLink(latestRelease.url) ? (
            <a className="textlink" href={latestRelease.url} target="_blank" rel="noopener noreferrer">
              Versie {latestRelease.version} op GitHub <ExternalLink size={15} aria-hidden="true" />
            </a>
          ) : (
            <strong>Versie {latestRelease.version}</strong>
          )}
          {latestRelease.notes && <p className="update-notes">{latestRelease.notes}</p>}
        </div>
      )}
    </Card>
  )
}

export default function Updates() {
  return (
    <>
      <UpdatePackage />
      <UpdateNotifications />
    </>
  )
}
