import React, { useState } from 'react'
import { Plus, Shield } from 'lucide-react'
import { useApp, Btn, Card, Input, ColorField } from './ui.jsx'

export default function RoleCreator() {
  const { act, catalog, test, online } = useApp()
  const [name, setName] = useState('')
  const [color, setColor] = useState('#f4df47')
  const [created, setCreated] = useState('')
  const duplicate =
    name.trim() && catalog.roles.some((role) => role.name.toLowerCase() === name.trim().toLowerCase())
  async function create() {
    const result = await act(
      'role.create',
      { name: name.trim(), color },
      test
        ? null
        : 'De rol ‘' +
            name.trim() +
            '’ op Discord aanmaken zonder extra rechten? Er worden geen leden toegevoegd.',
    )
    if (result) {
      setCreated(name.trim())
      setName('')
    }
  }
  return (
    <div style={{ marginTop: 20 }}>
      <Card title="Nieuwe rol" icon={Shield}>
        <p>
          Maak een rol zonder extra rechten. Je kunt de rol vervolgens hierboven kiezen. BengieBot wijst hem
          nog aan niemand toe.
        </p>
        <div className="columns">
          <Input
            label="Naam nieuwe rol"
            maxLength={100}
            value={name}
            onChange={setName}
            placeholder="Bijvoorbeeld Evenementen"
            hint={
              duplicate ? 'Deze rol bestaat al. Kies de bestaande rol of geef een andere naam op.' : undefined
            }
          />
          <ColorField label="Rolkleur" value={color} onChange={setColor} />
        </div>
        <div className="row wrap">
          <Btn
            primary
            icon={Plus}
            disabled={!!duplicate || !name.trim() || !/^#[\da-f]{6}$/i.test(color) || (!test && !online)}
            onClick={create}
          >
            Rol aanmaken
          </Btn>
          {test && <small>Alleen in de simulator</small>}
          {created && <small role="status">‘{created}’ is beschikbaar in de rollenlijst.</small>}
        </div>
      </Card>
    </div>
  )
}
