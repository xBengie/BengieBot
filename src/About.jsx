import React from 'react'
import { ArrowUpRight, BookOpen, Download, GitBranch, MessagesSquare, SquareTerminal } from 'lucide-react'
import { BadgeIcon, Head, useApp } from './ui.jsx'
import './about.css'

const links = [
  {
    key: 'discord',
    title: 'Discord & support',
    description: 'Stel je vraag, deel een idee of praat mee met andere serverbeheerders.',
    icon: MessagesSquare,
    color: '#9daaff',
  },
  {
    key: 'github',
    title: 'GitHub',
    description: 'Bekijk de broncode, volg wijzigingen en meld een probleem.',
    icon: GitBranch,
    color: '#d8dbe5',
  },
  {
    key: 'guide',
    title: 'Installatiehandleiding',
    description: 'Lees stap voor stap hoe je BengieBot installeert en koppelt aan Discord.',
    icon: BookOpen,
    color: '#74d7b3',
  },
]

export default function About() {
  const { about } = useApp()
  if (!about) return <Head id="about" desc="De informatie over deze installatie is niet beschikbaar." />

  return (
    <div className="about-page">
      <header className="about-hero">
        <div className="about-landscape" aria-hidden="true">
          <img src="/bengie.png" alt="" />
        </div>
        <div className="about-intro">
          <h1>
            Over Bengie<span>Bot</span>
          </h1>
          <dl className="about-details">
            <div>
              <dt>Ontwikkelaar</dt>
              <dd>{about.developer}</dd>
            </div>
            <div>
              <dt>Actieve versie</dt>
              <dd>{about.version}</dd>
            </div>
          </dl>
          <a className="btn primary" href={about.download} target="_blank" rel="noopener noreferrer">
            <Download size={18} aria-hidden="true" />
            Download nieuwste versie
          </a>
          <p>
            Kies op GitHub onder <b>Assets</b> het bestand <code>BengieBot-Basis-…zip</code>.
          </p>
        </div>
      </header>
      <div className="about-links">
        {links.map(({ key, title, description, icon, color }) => (
          <a
            key={key}
            className="card about-link"
            href={about[key]}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={title}
          >
            <div className="row split" aria-hidden="true">
              <BadgeIcon icon={icon} color={color} />
              <ArrowUpRight size={19} />
            </div>
            <div>
              <h2>{title}</h2>
              <p>{description}</p>
            </div>
          </a>
        ))}
      </div>
      <div className="about-command">
        <SquareTerminal size={21} aria-hidden="true" />
        <p>
          Typ <code>/bengiebot</code> in Discord om deze informatie en links op te vragen. Alleen jij ziet het
          antwoord.
        </p>
      </div>
    </div>
  )
}
