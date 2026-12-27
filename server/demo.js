export function dayKey(date = new Date()) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}
export function daysAgo(n) {
  const d = new Date()
  d.setDate(d.getDate() - n)
  return dayKey(d)
}
const people = [
  'Milan',
  'Nora',
  'Daan',
  'Luna',
  'Ravi',
  'Sophie',
  'Jayden',
  'Sam',
  'Fenno',
  'Zara',
  'Noah',
  'Olivia',
]
const members = people.map((name, i) => ({ name, id: String(i + 101), avatar: '' }))
const channels = [
  'welkom',
  'algemeen',
  'giveaways',
  'invite-log',
  'levels',
  'tickets',
  'transcripten',
  'kies-je-rollen',
  'suggesties',
  'uitkomsten',
  'mod-log',
  'info',
].map((name, i) => ({ id: String(i + 201), type: 'text', name }))
channels.push(
  { id: '220', name: 'Support', type: 'category' },
  ...['Alle leden', 'Leden', 'Bots'].map((name, i) => ({ id: String(i + 221), name, type: 'voice' })),
)
const roles = ['Lid', 'Support', 'Moderator', 'Gaming', 'Evenementen', 'Actief'].map((name, i) => ({
  id: String(i + 301),
  name,
  editable: true,
  color: ['#65db9f', '#58a6ff', '#f87171', '#a98bff', '#ffac54', '#ef77bb'][i],
}))

export function mockCatalog(s) {
  return {
    name: 'Bengie Community',
    icon: '/banner.png',
    count: s.demoCount,
    bots: 18,
    channels: [...channels, ...(s.testChannels ?? [])].map((c) => ({
      ...c,
      name: s.channelNames[c.id] || c.name,
    })),
    roles: [...roles, ...s.testRoles],
    members,
  }
}
export function fillDemo(s) {
  s.demoCount = 2847
  s.channelNames = {}
  const c = s.config
  for (const [key, channel] of Object.entries({
    welcome: '201',
    giveaways: '203',
    invites: '204',
    levels: '205',
    tickets: '206',
    roles: '208',
    suggestions: '209',
  }))
    c[key].channelId = channel
  c.autorole.roleIds = ['301']
  c.levels.rewards = [
    { level: 5, name: 'Actief', roleId: '306' },
    { level: 10, name: 'Veteraan', roleId: '' },
  ]
  Object.assign(c.tickets, {
    transcriptChannelId: '207',
    categories: [
      {
        id: 'support',
        name: 'Algemene hulp',
        parentId: '220',
        staffRoleIds: ['302'],
        tagRoleId: '302',
        questions: ['Waarmee kunnen we je helpen?'],
      },
    ],
  })
  c.roles.options = [
    { roleId: '304', label: 'Gaming' },
    { roleId: '305', label: 'Evenementen' },
  ]
  c.suggestions.logChannelId = '210'
  c.moderation.logChannelId = '211'
  for (const [i, key] of ['all', 'humans', 'bots'].entries()) c.stats[key].channelId = String(221 + i)
  c.embeds.items = [
    {
      id: 'info',
      name: 'Serverregels',
      channelId: '212',
      embed: {
        title: 'Welkom bij Bengie Community!',
        description:
          '1. Ga respectvol met elkaar om.\n2. Gebruik het juiste kanaal.\n3. Deel geen privégegevens.',
        color: '#f4df47',
        image: '',
        thumbnail: '',
        footer: 'Veel plezier op de server!',
      },
    },
  ]
  for (const [i, m] of members.slice(0, 9).entries())
    s.members[m.id] = {
      ...m,
      xp: [824, 2150, 421, 1200, 0, 1800, 680, 550, 1630][i],
      invites: [7, 15, 2, 9, 0, 4, 6, 3, 11][i],
      lastXp: 0,
      invitedBy: '',
    }
  const ago = (m) => Date.now() - 60000 * m
  for (let i = 0; i < 60; i++) {
    s.daily[daysAgo(i)] = {
      messages: [3240, 2250, 2960, 1540, 2310, 1190, 1680][i] ?? 1000 + ((i * 241) % 1777),
      joins: [34, 17, 28, 21, 24, 12, 16][i] ?? 10 + ((i * 13) % 17),
      leaves: 4 + ((i * 33) % 7),
    }
  }
  s.tickets = members.slice(0, 4).map((m, i) => ({
    id: String(128 - i),
    userId: m.id,
    username: m.name,
    categoryId: 'support',
    categoryName: 'Algemene hulp',
    channelId: String(430 + i),
    questions: ['Waarmee kunnen we je helpen?'],
    answers: [
      [
        'Hoe kan ik de rol Gaming krijgen?',
        'Waar kan ik een idee delen?',
        'Hoe werkt de giveaway?',
        'Ik krijg geen XP.',
      ][i],
    ],
    createdAt: ago([8, 45, 95, 170][i]),
    status: 'open',
  }))
  s.giveaways = [
    {
      id: '501',
      prize: 'Discord Nitro',
      channelId: '203',
      createdAt: ago(23),
      endsAt: ago(-2880),
      winners: 1,
      minLevel: 2,
      minInvites: 0,
      participants: ['101', '102', '103', '104', '106', '107'],
      result: null,
      messageId: '502',
    },
  ]
  // Afgeronde voorbeelden geven de grafieken en het archief direct inhoud.
  for (const [i, n] of [2, 3, 1, 4, 2, 3].entries())
    for (let j = 0; j < n; j++) {
      const id = String(124 - s.tickets.length),
        m = members[(i + j) % members.length]
      s.tickets.push({
        id,
        userId: m.id,
        username: m.name,
        categoryId: 'support',
        categoryName: 'Algemene hulp',
        channelId: String(800 + Number(id)),
        questions: ['Waarmee kunnen we je helpen?'],
        answers: ['Hoe kies ik een rol?'],
        createdAt: ago((i + 1) * 1440 + 240),
        closedAt: ago((i + 1) * 1440 - 160),
        dmSent: true,
        status: 'closed',
        transcript:
          'Voorbeeldticket #' +
          id +
          ' · ' +
          m.name +
          '\nHoe kies ik een rol?\nSupport • Kijk in #kies-je-rollen en klik op de knop.\n' +
          m.name +
          ' • Gelukt, bedankt!',
      })
    }
  for (const [i, n] of [2, 1, 3, 2, 1, 2].entries()) {
    const id = String(560 + i)
    s.giveaways.push({
      id,
      prize: ['Gamepas', 'Cadeaubon', 'VIP-rol', 'Serverboost', 'Steam-tegoed', 'Filmticket'][i],
      channelId: '203',
      createdAt: ago((i + 1) * 1440 + 150),
      endsAt: ago((i + 1 - n) * 1440 + 240),
      winners: 1,
      minLevel: 0,
      minInvites: 0,
      participants: ['101', '102', '103'],
      result: ['101'],
      messageId: id,
    })
  }
  s.suggestions = [
    {
      id: '1',
      userId: '104',
      username: 'Luna',
      text: 'Zullen we op vrijdag een gameavond organiseren?',
      createdAt: ago(35),
      channelId: '209',
      messageId: '503',
      status: 'open',
      up: ['101', '102', '103'],
      down: [],
    },
  ]
  s.activity = [
    ['welcome', 'Zara is lid geworden', 2],
    ['tickets', 'Milan opende ticket #128', 8],
    ['levels', 'Nora heeft level 21 bereikt', 14],
    ['giveaways', 'Giveaway Discord Nitro gestart', 23],
    ['suggestions', 'Luna plaatste een suggestie', 35],
    ['tickets', 'Nora opende ticket #127', 45],
    ['roles', 'Daan koos de rol Gaming', 51],
    ['invites', 'Sam nodigde Ravi uit', 65],
  ].map(([key, text, m]) => ({ key, text, at: ago(m), kind: 'info' }))
  return s
}
