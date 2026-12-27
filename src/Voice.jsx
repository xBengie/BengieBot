import React, { useState } from 'react'
import { ChartNoAxesCombined, Check, Plus, RefreshCw, Volume2 } from 'lucide-react'
import { Btn, Card, Channel, Input, Select, Toggle, useApp } from './ui.jsx'

const counters = [
  { key: 'all', title: 'Alle leden' },
  { key: 'humans', title: 'Leden zonder bots' },
  { key: 'bots', title: 'Alleen bots' },
]

export function Visibility({ value = 'private', onChange }) {
  const { busy } = useApp()
  return (
    <Select
      label="Zichtbaarheid"
      options={[
        { id: 'private', name: 'Privé' },
        { id: 'public', name: 'Openbaar' },
      ]}
      value={value}
      onChange={onChange}
      disabled={busy}
      hint={
        value === 'private'
          ? 'Zichtbaar voor de bot, de servereigenaar, leden met Administrator en wie extra toegang krijgt.'
          : 'Ook zichtbaar voor leden zonder extra toegang.'
      }
    />
  )
}

function CounterSetup({ c, missing, execute }) {
  const { catalog, test, busy } = useApp()
  const [categoryId, setCategory] = useState('')
  const [visibility, setVisibility] = useState('private')
  const [skipped, setSkipped] = useState([])
  const keys = missing.filter((key) => !skipped.includes(key))
  const totals = { all: catalog.count, humans: catalog.count - catalog.bots, bots: catalog.bots }
  const preview = (key) => c[key].label.replaceAll('{count}', String(totals[key]))

  async function create() {
    const names = keys.map(preview).join(' · ')
    const access = visibility === 'private' ? 'privé' : 'openbaar'
    const result = await execute(
      'stats.create',
      { keys, categoryId, visibility },
      test ? null : 'Instellingen opslaan en deze tellers ' + access + ' aanmaken op Discord? ' + names,
    )
    if (result) setVisibility('private')
  }

  return (
    <Card title="Tellerkanalen" icon={ChartNoAxesCombined}>
      <p>
        {missing.length
          ? 'Kies de ontbrekende tellers. BengieBot maakt de spraakkanalen aan en koppelt ze automatisch.'
          : 'Alle tellers zijn gekoppeld. Kies ‘Geen teller’ om een koppeling te vervangen. Het oude kanaal blijft bestaan.'}
      </p>
      <div className="subbox">
        {counters.map(({ key, title }) => (
          <div className="row split" key={key}>
            <span className="row">
              <Volume2 size={17} />
              {preview(key)}
            </span>
            {missing.includes(key) ? (
              <Toggle
                label={title + ' aanmaken'}
                value={keys.includes(key)}
                onChange={(on) => setSkipped(on ? skipped.filter((k) => k !== key) : [...skipped, key])}
              />
            ) : (
              <small className="row">
                <Check size={14} /> Gekoppeld
              </small>
            )}
          </div>
        ))}
      </div>
      {missing.length > 0 && (
        <>
          <Channel
            type="category"
            label="Categorie voor tellers"
            placeholder="Geen categorie"
            value={categoryId}
            onChange={setCategory}
            disabled={busy}
          />
          <Visibility value={visibility} onChange={setVisibility} />
        </>
      )}
      {!c.enabled && <small>Zet Serverstats aan om tellers te maken of bij te werken.</small>}
      <Btn primary icon={Plus} onClick={create} disabled={!c.enabled || !keys.length}>
        Tellerkanalen maken
      </Btn>
    </Card>
  )
}

function CreateVoice() {
  const { act, test, busy } = useApp()
  const [name, setName] = useState('')
  const [categoryId, setCategory] = useState('')
  const [userLimit, setLimit] = useState(0)
  const [visibility, setVisibility] = useState('private')
  const validLimit = Number.isInteger(userLimit) && userLimit >= 0 && userLimit <= 99

  async function create() {
    const access = visibility === 'private' ? 'privé' : 'openbaar'
    const result = await act(
      'voice.create',
      { name: name.trim(), categoryId, userLimit, visibility },
      test ? null : 'Spraakkanaal ‘' + name.trim() + '’ ' + access + ' aanmaken op Discord?',
    )
    if (result) {
      setName('')
      setLimit(0)
      setVisibility('private')
    }
  }

  return (
    <Card title="Gewoon spraakkanaal" icon={Volume2}>
      <p>Maak een plek om te praten, zonder ledenteller.</p>
      <Input
        label="Naam spraakkanaal"
        placeholder="Bijvoorbeeld Lounge"
        value={name}
        onChange={setName}
        maxLength={100}
        disabled={busy}
      />
      <div className="fieldgrid">
        <Channel
          type="category"
          label="Categorie voor spraakkanaal"
          placeholder="Geen categorie"
          value={categoryId}
          onChange={setCategory}
          disabled={busy}
        />
        <Input
          label="Gebruikerslimiet"
          type="number"
          min={0}
          max={99}
          step={1}
          value={userLimit}
          onChange={setLimit}
          disabled={busy}
          aria-invalid={!validLimit}
          hint={validLimit ? '0 voor onbeperkt' : 'Kies een heel getal van 0 tot 99.'}
        />
      </div>
      <Visibility value={visibility} onChange={setVisibility} />
      <Btn icon={Plus} onClick={create} disabled={!name.trim() || !validLimit}>
        Spraakkanaal maken
      </Btn>
    </Card>
  )
}

export default function Voice({ c, patch, execute }) {
  const { catalog, busy } = useApp()
  const missing = counters
    .map(({ key }) => key)
    .filter((key) => !catalog.channels.some((ch) => ch.type === 'voice' && ch.id === c[key].channelId))
  return (
    <div className="columns">
      <div className="stack">
        <CounterSetup c={c} missing={missing} execute={execute} />
        <CreateVoice />
      </div>
      <Card title="Tellers instellen">
        <p>
          Koppel een bestaand spraakkanaal of pas de naam van een nieuwe teller aan. Gebruik{' '}
          <code>{'{count}'}</code> voor het aantal. BengieBot werkt de namen ongeveer elke zes minuten bij.
        </p>
        {counters.map(({ key, title }) => (
          <div className="subbox" key={key}>
            <Channel
              type="voice"
              label={title}
              placeholder="Geen teller"
              value={c[key].channelId}
              onChange={(channelId) => patch({ [key]: { ...c[key], channelId } })}
              disabled={busy}
            />
            <Input
              label={'Kanaalnaam · ' + title}
              maxLength={88}
              value={c[key].label}
              onChange={(label) => patch({ [key]: { ...c[key], label } })}
              disabled={busy}
            />
          </div>
        ))}
        <Btn
          icon={RefreshCw}
          onClick={() => execute('stats.sync')}
          disabled={!c.enabled || missing.length === counters.length}
        >
          Tellers bijwerken
        </Btn>
      </Card>
    </div>
  )
}
