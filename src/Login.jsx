import React, { useEffect, useRef, useState } from 'react'
import { ArrowRight, CircleAlert, Eye, EyeOff, LoaderCircle, LockKeyhole } from 'lucide-react'
import './login.css'

function DiscordMark() {
  return (
    <svg viewBox="0 0 24 24" width="21" height="21" fill="currentColor" aria-hidden="true">
      <path
        fillRule="evenodd"
        d="M4.6 5.3Q7 4.1 9.3 3.8l.6 1.3a19 19 0 0 1 4.2 0l.6-1.3q2.3.3 4.7 1.5Q23 11 22.8 17.4q-2.6 2-5.8 2.8l-1.2-1.9 1.8-1-.5-.4q-5.1 2.2-10.2 0l-.5.4 1.8 1L7 20.2q-3.2-.8-5.8-2.8Q1 11 4.6 5.3Zm5.6 7.3a1.9 2.2 0 1 0-3.8 0 1.9 2.2 0 1 0 3.8 0Zm7.4 0a1.9 2.2 0 1 0-3.8 0 1.9 2.2 0 1 0 3.8 0Z"
      />
    </svg>
  )
}

export default function Login({
  onLogin,
  passwordEnabled = true,
  discordEnabled = false,
  guildAccess = false,
  errorMessage = '',
}) {
  const password = useRef(null)
  const [visible, setVisible] = useState(false)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState('')
  const notice = errorMessage || (!discordEnabled && !passwordEnabled && 'Er is geen inlogmethode ingesteld.')

  useEffect(() => {
    if (error && !pending) password.current?.focus()
  }, [error, pending])

  async function submit(event) {
    event.preventDefault()
    if (pending) return
    const field = password.current
    if (!field.value) {
      setError('Vul je wachtwoord in.')
      field.focus()
      return
    }

    setError('')
    setVisible(false)
    setPending(true)
    try {
      await onLogin(field.value)
    } catch (err) {
      setError(err.message || 'Inloggen is niet gelukt. Probeer het opnieuw.')
    } finally {
      field.value = ''
      setPending(false)
    }
  }

  return (
    <main className="login-shell">
      <section className="login-card" aria-labelledby="login-title">
        <div className="login-art" aria-hidden="true">
          <img src="/bengie.png" alt="" />
        </div>
        <div className="login-body">
          <h1 id="login-title">
            Bengie<span>Bot</span>
          </h1>
          <p>
            {guildAccess
              ? 'Log in met een Discord-account dat op deze server de machtiging ‘Server beheren’ heeft.'
              : 'Log in om je Discord-server te beheren.'}
          </p>
          {notice && !error && !pending && (
            <p className="login-error login-notice" role="alert">
              <CircleAlert size={16} aria-hidden="true" />
              <span>{notice}</span>
            </p>
          )}
          {discordEnabled && (
            <a
              className="btn primary login-discord"
              href="/auth/discord"
              aria-disabled={pending}
              onClick={(event) => {
                if (pending) event.preventDefault()
              }}
            >
              <DiscordMark /> Inloggen met Discord
            </a>
          )}
          {discordEnabled && passwordEnabled && <div className="login-divider">of</div>}
          {passwordEnabled && (
            <form method="post" onSubmit={submit} noValidate aria-busy={pending}>
              <div className="field">
                <label className="fieldname" htmlFor="login-password">
                  Wachtwoord
                </label>
                <div className="login-password">
                  <LockKeyhole size={17} aria-hidden="true" />
                  <input
                    id="login-password"
                    name="password"
                    type={visible ? 'text' : 'password'}
                    autoComplete="current-password"
                    autoCapitalize="none"
                    autoCorrect="off"
                    spellCheck={false}
                    ref={password}
                    disabled={pending}
                    required
                    aria-invalid={Boolean(error)}
                    aria-describedby={error ? 'login-error' : undefined}
                    onChange={() => {
                      if (error) setError('')
                    }}
                  />
                  <button
                    type="button"
                    className="iconbtn"
                    aria-label={visible ? 'Wachtwoord verbergen' : 'Wachtwoord tonen'}
                    disabled={pending}
                    onClick={() => setVisible(!visible)}
                  >
                    {visible ? <EyeOff size={19} /> : <Eye size={19} />}
                  </button>
                </div>
                {error && (
                  <p className="login-error" id="login-error" role="alert">
                    <CircleAlert size={16} aria-hidden="true" />
                    <span>{error}</span>
                  </p>
                )}
              </div>
              <button type="submit" className={discordEnabled ? 'btn' : 'btn primary'} disabled={pending}>
                {pending ? (
                  <>
                    <LoaderCircle size={18} className="spin" aria-hidden="true" /> Inloggen…
                  </>
                ) : (
                  <>
                    Inloggen <ArrowRight size={18} aria-hidden="true" />
                  </>
                )}
              </button>
            </form>
          )}
        </div>
      </section>
    </main>
  )
}
