import React, { useState } from 'react'
import { Folder, Hash, LockKeyhole, Plus, Volume2, Globe, Settings2 } from 'lucide-react'
import { Btn, Card, useApp } from './ui.jsx'
import { Visibility } from './Voice.jsx'

function protectedKind(kind) {
  return kind === 'log' || kind === 'category'
}
export default function ModuleSetup({ id, c, execute }) {
  const { setupPlans, state, catalog, test, online } = useApp()
  const [visibility, choose] = useState('private')
  const plan = setupPlans?.[id] ?? []
  const managed = Object.values(state.managedChannels ?? {})
    .filter((ch) => ch.module === id)
    .map((ch) => ({ ...ch, name: catalog.channels.find((x) => x.id === ch.id)?.name }))
    .filter((ch) => ch.name)
  if (!managed.length && (!plan.length || !c.enabled)) return null
  const unsaved = JSON.stringify(c) !== JSON.stringify(state.config[id])
  const active = test || online
  const canChoose = plan.some((ch) => !protectedKind(ch.kind))
  const list = plan.map(
    (ch) =>
      (ch.kind === 'category' ? 'Categorie ' : '#') +
      ch.name +
      ' (' +
      (protectedKind(ch.kind) || visibility === 'private' ? 'privé' : 'openbaar') +
      ')',
  )
  async function setup() {
    await execute(
      'module.setup',
      { module: id, visibility },
      (test
        ? 'Deze kanalen in de simulator maken en koppelen? '
        : 'Deze kanalen in Discord maken en koppelen? ') +
        list.join(', ') +
        '. Bestaande koppelingen blijven behouden.',
    )
    choose('private')
  }
  function change(ch) {
    const show = ch.visibility === 'private'
    const question = show
      ? '‘' +
        ch.name +
        '’ openbaar maken? Alle leden kunnen het kanaal dan zien. Bestaande berichten kunnen ook zichtbaar worden.'
      : '‘' +
        ch.name +
        '’ privé maken? De servereigenaar, gebruikers met Administrator en de bot houden toegang.'
    return execute(
      'channel.visibility',
      { id: ch.id, visibility: show ? 'public' : 'private' },
      (test ? 'Simulator · ' : '') + question,
    )
  }
  return (
    <div style={plan.length ? { marginBottom: 20 } : { marginTop: 20 }}>
      <Card title="Kanalen voor deze module" icon={Settings2}>
        {unsaved && <small>Sla je wijzigingen op om het overzicht van de kanalen te vernieuwen.</small>}
        {c.enabled && plan.length > 0 && (
          <>
            <p>
              BengieBot maakt de ontbrekende kanalen en koppelt ze aan deze module. Bestaande kanalen en
              berichten blijven ongewijzigd.
            </p>
            <div className="row wrap">
              {plan.map((ch, index) => (
                <span key={ch.name + index} className="chip">
                  {list[index]}
                </span>
              ))}
            </div>
            {canChoose && <Visibility value={visibility} onChange={choose} />}
            <div className="row wrap">
              <Btn icon={Plus} primary onClick={setup} disabled={!active || unsaved}>
                Basis instellen
              </Btn>
              {test && <small>Alleen in de simulator</small>}
            </div>
          </>
        )}
        {managed.length > 0 && (
          <>
            <small>
              Hier zie je de zichtbaarheid die BengieBot heeft ingesteld. Aparte wijzigingen in Discord kunnen
              daarvan afwijken.
            </small>
            {managed.map((ch) => {
              const fixed = protectedKind(ch.kind)
              const Icon =
                ch.kind === 'category' ? Folder : ['counter', 'voice'].includes(ch.kind) ? Volume2 : Hash
              const hidden = ch.visibility === 'private'
              return (
                <div key={ch.id} className="row wrap split">
                  <div className="row wrap" style={{ minWidth: 0 }}>
                    <Icon size={16} />
                    <strong style={{ overflowWrap: 'anywhere' }}>{ch.name}</strong>
                    <span className="chip">{hidden ? 'Privé' : 'Openbaar'}</span>
                  </div>
                  {fixed ? (
                    <small>Blijft privé</small>
                  ) : (
                    <Btn
                      small
                      disabled={!active || unsaved}
                      icon={hidden ? Globe : LockKeyhole}
                      onClick={() => change(ch)}
                    >
                      {hidden ? 'Openbaar maken' : 'Privé maken'}
                    </Btn>
                  )}
                </div>
              )
            })}
          </>
        )}
      </Card>
    </div>
  )
}
