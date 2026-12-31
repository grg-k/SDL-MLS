// Fills the LOCAL emulators with fictional accounts and units.
// It refuses to run against anything that is not on this computer.
import { readFileSync } from 'node:fs'

const PROJECT = 'demo-mls'
const AUTH = 'http://127.0.0.1:9099'
const STORE = `http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents`
const { password, accounts } = JSON.parse(readFileSync(new URL('./dev-accounts.json', import.meta.url)))

async function call(url, body, method = 'POST') {
  const response = await fetch(url, {
    method,
    // "owner" is the emulator's built-in administrator token; real Firebase rejects it.
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
    body: body && JSON.stringify(body),
  })
  if (!response.ok) throw new Error(`${method} ${url}: ${response.status} ${await response.text()}`)
  return response.json()
}

const value = (v) => {
  if (v === null) return { nullValue: null }
  if (typeof v === 'string') return { stringValue: v }
  if (typeof v === 'boolean') return { booleanValue: v }
  if (typeof v === 'number') return { integerValue: String(v) }
  if (v instanceof Date) return { timestampValue: v.toISOString() }
  if (Array.isArray(v)) return { arrayValue: { values: v.map(value) } }
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, value(x)])) } }
}
const put = (path, data) =>
  call(`${STORE}/${path}`, { fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, value(v)])) }, 'PATCH')

await call(`${AUTH}/emulator/v1/projects/${PROJECT}/accounts`, undefined, 'DELETE')
await call(`http://127.0.0.1:8080/emulator/v1/projects/${PROJECT}/databases/(default)/documents`, undefined, 'DELETE')

const units = [
  ['meute-mowgli', 'Meute Mowgli', 'Meute', 'M'],
  ['meute-bagheera', 'Meute Bagheera', 'Meute', 'F'],
  ['troupe', 'Troupe Mousquetaires', 'Troupe', 'M'],
  ['clan', 'Clan Horizon', 'Clan', 'F'],
  ['meute-akela', 'Meute Akela', 'Meute', 'M'],
  ['meute-raksha', 'Meute Raksha', 'Meute', 'F'],
  ['troupe-phenix', 'Troupe Phénix', 'Troupe', 'F'],
  ['clan-cedres', 'Clan Cèdres', 'Clan', 'M'],
]
for (const [order, [id, name, type, sex]] of units.entries()) {
  await put(`groups/mls/units/${id}`, { name, type, sex, order, active: true })
}
const subUnits = [
  ['sizaine-1', 'meute-mowgli', 'Sizaine Grise', 'Sizaine'],
  ['sizaine-2', 'meute-bagheera', 'Sizaine Noire', 'Sizaine'],
  ['aigles', 'troupe', 'Patrouille Aigles', 'Patrouille'],
  ['lions', 'troupe', 'Patrouille Lions', 'Patrouille'],
  ['equipe-a', 'clan', 'Équipe Cèdre', 'Équipe'],
  ['sizaine-3', 'meute-mowgli', 'Sizaine Blanche', 'Sizaine'],
  ['sizaine-4', 'meute-bagheera', 'Sizaine Rousse', 'Sizaine'],
  ['sizaine-5', 'meute-akela', 'Sizaine Brune', 'Sizaine'],
  ['sizaine-6', 'meute-akela', 'Sizaine Fauve', 'Sizaine'],
  ['sizaine-7', 'meute-raksha', 'Sizaine Perle', 'Sizaine'],
  ['sizaine-8', 'meute-raksha', 'Sizaine Ambre', 'Sizaine'],
  ['cerfs', 'troupe-phenix', 'Patrouille Cerfs', 'Patrouille'],
  ['loutres', 'troupe-phenix', 'Patrouille Loutres', 'Patrouille'],
  ['equipe-b', 'clan', 'Équipe Sommet', 'Équipe'],
  ['equipe-c', 'clan-cedres', 'Équipe Rivière', 'Équipe'],
  ['equipe-d', 'clan-cedres', 'Équipe Vallée', 'Équipe'],
]
for (const [order, [id, unitId, name, type]] of subUnits.entries()) {
  await put(`groups/mls/subUnits/${id}`, { unitId, name, type, order, active: true })
}

const catalogs = JSON.parse(readFileSync(new URL('../src/config/starterCatalogs.json', import.meta.url)))
for (const [catalog, entries] of Object.entries(catalogs)) {
  for (const [order, [fr, en]] of entries.entries()) {
    await put(`groups/mls/catalogs/${catalog}/entries/starter-${order}`, {
      label: { fr, en },
      applicableUnitTypes: [],
      order,
      active: true,
    })
  }
}

// Invented names only. Never put a real person in this file.
const firstNames = ['Alex', 'Sam', 'Robin', 'Camille', 'Noa', 'Charlie', 'Lou', 'Maxime', 'Sacha', 'Eden']
const lastNames = ['Exemple', 'Fictif', 'Modèle', 'Essai', 'Démo', 'Test']
// Forty members in each unit, spread over its sizaines, patrouilles or équipes.
const places = units.flatMap(([unitId]) => {
  const own = subUnits.filter((s) => s[1] === unitId)
  return Array.from({ length: 40 }, (_, i) => [unitId, own[i % own.length][0]])
})
const roster = []
for (const [i, [unitId, subUnitId]] of places.entries()) {
  const firstName = firstNames[i % firstNames.length]
  const lastName = lastNames[(i + Math.floor(i / firstNames.length)) % lastNames.length]
  roster.push({ id: `demo-${i}`, name: `${firstName} ${lastName}`, unitId, subUnitId })
  await put(`groups/mls/members/demo-${i}`, {
    firstName,
    lastName,
    unitId,
    subUnitId,
    active: true,
    joinedAt: new Date(Date.UTC(2024, i % 12, 1 + (i % 27), 12)),
    archivedAt: null,
    lastTransferId: null,
    updatedBy: 'seed',
    updatedAt: new Date(),
  })
}

// Four past weekly meetings per unit, plus one unfinished sheet for the Troupe.
const meeting = async (id, unitId, daysAgo, state) => {
  const date = new Date()
  date.setUTCDate(date.getUTCDate() - daysAgo)
  date.setUTCHours(12, 0, 0, 0)
  const members = roster.filter((m) => m.unitId === unitId)
  const statuses = ['present', 'present', 'present', 'late', 'present', 'absent', 'present', 'excused']
  await put(`groups/mls/sessions/${id}`, {
    title: 'Réunion hebdomadaire',
    date,
    type: 'meeting',
    unitId,
    subUnitId: null,
    state,
    rosterIds: members.map((m) => m.id),
    records: Object.fromEntries(
      members.map((m, i) => [
        m.id,
        { name: m.name, subUnitId: m.subUnitId, status: state === 'draft' ? 'unmarked' : statuses[(i + daysAgo) % statuses.length], reasonId: null },
      ]),
    ),
    createdBy: 'seed',
    updatedBy: 'seed',
    updatedAt: new Date(),
  })
}
for (const [unitId] of units) {
  for (let week = 1; week <= 4; week++) await meeting(`${unitId}-${week}`, unitId, week * 7, 'finalized')
}
await meeting('troupe-draft', 'troupe', 0, 'draft')

// Invented progression: a few Troupe members.
const troupe = roster.filter((m) => m.unitId === 'troupe')
for (const [i, m] of troupe.slice(0, 5).entries()) {
  const award = (status) => ({
    status, awardDate: status === 'awarded' ? new Date(Date.UTC(2025, i, 10, 12)) : null,
    unitId: m.unitId, subUnitId: m.subUnitId, by: 'seed', at: new Date(),
  })
  await put(`groups/mls/progression/${m.id}`, {
    milestones: { 'starter-0': award('awarded'), ...(i < 3 ? { 'starter-3': award('inProgress') } : {}) },
    badges: i < 2 ? { 'starter-1': award(i ? 'inProgress' : 'awarded') } : {},
    lastCatalog: 'milestones', lastEntry: 'starter-0', updatedBy: 'seed', updatedAt: new Date(),
  })
}

// Invented equipment. Quantities are stored in thousandths.
const day = 86400000
const soon = new Date(Date.now() + 10 * day)
const gear = async (id, name, category, unitIds, measure, total, over = {}) => {
  const { out = 0, damaged = 0, minStock = 0, ...fields } = over
  await put(`groups/mls/inventory/${id}`, {
    name,
    categoryId: `starter-${category}`,
    unitIds,
    kind: 'reusable',
    measure,
    condition: 'good',
    code: '',
    responsible: '',
    lendable: false,
    needsApproval: false,
    total: total * 1000,
    available: (total - out - damaged) * 1000,
    damaged: damaged * 1000,
    minStock: minStock * 1000,
    location: 'Local du groupe',
    expiryDate: null,
    active: true,
    lastMoveId: 'seed',
    updatedBy: 'seed',
    updatedAt: new Date(),
    ...fields,
  })
  await put(`groups/mls/inventory/${id}/moves/seed`, {
    type: 'create', quantity: total * 1000, deltaTotal: total * 1000, deltaAvailable: total * 1000, deltaDamaged: 0,
    totalAfter: total * 1000, availableAfter: total * 1000, damagedAfter: 0, itemId: id, itemName: name, ownerUnitIds: unitIds,
    unitId: null, loanId: null, note: '', changes: null, actorUid: 'seed', actorName: 'Georges Groupe',
    date: new Date(Date.now() - 30 * day),
  })
}
const dayNo = (date) => Math.floor(date.getTime() / day)
await put('groups/mls/activities/camp', {
  title: 'Week-end de campement', unitId: 'troupe', capacity: 20, count: 0, lastMember: null, place: 'Forêt de démonstration', fromDate: soon, toDate: new Date(soon.getTime() + day),
  state: 'preparation', createdBy: 'seed', updatedAt: new Date(),
  typeId: 'camp-ete', subUnitId: null, sections: ['programme', 'materials', 'budget', 'menu', 'participants', 'documents', 'tasks', 'bilan'],
  ready: ['documents'], driveUrl: 'https://drive.google.com/drive/folders/demonstration', leads: 'Ursula Unité', archived: false, sourceId: null,
  lines: [
    { key: 'a', itemId: 'marmites', what: 'Grandes marmites', quantity: 2 },
    { key: 'b', itemId: 'baches', what: 'Bâches', quantity: 2 },
    { key: 'c', itemId: null, what: 'Bois de feu', quantity: 1 },
  ],
})

await put('groups/mls/activities/camp/documents/jeux', {
  title: 'Grand jeu', url: 'https://docs.google.com/document/d/demonstration', category: 'games', section: null,
  note: 'Exemple fictif', updatedBy: 'seed', updatedAt: new Date(),
})
await put('groups/mls/activities/patrouille', {
  title: 'Journée des Aigles', unitId: 'troupe', capacity: null, count: 0, lastMember: null, place: 'Parc de démonstration', fromDate: soon, toDate: soon,
  state: 'preparation', createdBy: 'seed', updatedAt: new Date(), lines: [], typeId: 'journee-patrouille', subUnitId: 'aigles',
  sections: ['programme', 'materials', 'budget', 'documents', 'participants', 'tasks'], ready: [], driveUrl: '', leads: 'Paul Patrouille', archived: false, sourceId: null,
})
await put('groups/mls/activities/reunion', {
  title: 'Réunion', unitId: 'troupe', capacity: null, count: 0, lastMember: null, place: 'Local du groupe', fromDate: soon, toDate: soon,
  state: 'scheduled', createdBy: 'seed', updatedAt: new Date(), lines: [], typeId: 'reunion', subUnitId: null,
  sections: ['programme', 'materials', 'budget', 'documents'], ready: [], driveUrl: '', leads: '', archived: false, sourceId: null,
})

const loan = async (id, fields) => {
  const since = new Date(Date.now() - 3 * day)
  const data = {
    needId: null, itemId: null, measure: 'piece', quantityReturned: 0, quantityLost: 0, createdBy: 'seed',
    decidedBy: 'seed', createdAt: since, checkoutAt: since, expectedReturnAt: soon, returnedAt: null, state: 'open',
    opIds: [], startDay: 0, days: 0, booked: 0, rev: 0, ...fields,
  }
  if (data.itemId) {
    // An offer keeps its days; only a loan or reservation holds them.
    data.startDay = data.state === 'offered' ? dayNo(soon) : dayNo(new Date())
    data.days = data.state === 'offered' ? 3 : dayNo(soon) - data.startDay + 1
    if (data.state === 'open') {
      data.booked = data.quantityOut
      data.rev = 1
      const held = Object.fromEntries(Array.from({ length: data.days }, (_, i) => [String(data.startDay + i), data.booked]))
      await put(`groups/mls/inventory/${data.itemId}/calendar/days`, { days: held, lastOp: `${id}:1` })
    }
  }
  await put(`groups/mls/loans/${id}`, data)
}
await gear('lampes', 'Lampes frontales', 2, [], 'piece', 8, { out: 5, minStock: 4 })
await loan('lampes-troupe', { itemId: 'lampes', name: 'Lampes frontales', lenderUnitIds: [], borrowerUnitId: 'troupe', quantityOut: 5000 })
await gear('riz', 'Riz', 0, [], 'kg', 12.5, { kind: 'consumable', minStock: 5, expiryDate: soon })
await gear('rechauds', 'Réchauds', 0, [], 'piece', 4, { minStock: 2 })
await gear('trousse', 'Trousse de premiers secours', 4, [], 'box', 3, { kind: 'consumable', minStock: 2 })
await gear('tentes', 'Tentes 6 places', 2, ['troupe'], 'piece', 6, { minStock: 4 })
await gear('marmites', 'Grandes marmites', 0, ['troupe', 'clan'], 'piece', 3)
await gear('fanion', 'Fanion et mât', 2, ['troupe'], 'piece', 1, { subUnitId: 'aigles', location: 'Coffre des Aigles' })
await gear('ballons', 'Ballons', 3, ['meute-mowgli'], 'piece', 5, { damaged: 1, minStock: 2 })
await gear('baches', 'Bâches', 2, ['clan'], 'piece', 4, { lendable: true })
await gear('groupe-electrogene', 'Groupe électrogène', 2, [], 'piece', 1, { code: 'GE-01', responsible: 'Georges Groupe', condition: 'worn', needsApproval: true })

// The Troupe needs tarps and the Clan has offered some; the Clan is looking for rope.
const need = async (id, what, quantity, borrowerUnitId, toUnitIds) => {
  await put(`groups/mls/needs/${id}`, {
    itemId: null, what, quantity: quantity * 1000, measure: 'piece', fromDate: soon, toDate: new Date(soon.getTime() + 2 * day),
    borrowerUnitId, toUnitIds, note: '', requestedBy: 'seed', createdAt: new Date(Date.now() - day), state: 'open',
  })
}
await need('baches-troupe', 'Bâches', 2, 'troupe', ['clan'])
await loan('baches-offer', {
  needId: 'baches-troupe', itemId: 'baches', name: 'Bâches', lenderUnitIds: ['clan'], borrowerUnitId: 'troupe',
  quantityOut: 2000, decidedBy: null, checkoutAt: null, state: 'offered',
  expectedReturnAt: new Date(soon.getTime() + 2 * day),
})
await need('cordes-clan', 'Cordes', 4, 'clan', [])

for (const account of accounts) {
  let uid
  if (account.provider === 'google') {
    const token = JSON.stringify({ sub: account.key, email: account.email, email_verified: true, name: account.name })
    const result = await call(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signInWithIdp?key=demo-key`, {
      requestUri: 'http://localhost',
      postBody: `id_token=${encodeURIComponent(token)}&providerId=google.com`,
      returnSecureToken: true,
    })
    uid = result.localId
    await put(`platformAccess/${uid}`, { role: 'platformOwner', enabled: true })
  } else {
    const result = await call(`${AUTH}/identitytoolkit.googleapis.com/v1/accounts:signUp?key=demo-key`, {
      email: account.email,
      password,
      displayName: account.name,
    })
    uid = result.localId
    await call(`${AUTH}/identitytoolkit.googleapis.com/v1/projects/${PROJECT}/accounts:update`, {
      localId: uid,
      emailVerified: true,
    })
  }
  account.uid = uid
  await put(`users/${uid}`, { displayName: account.name, email: account.email, language: 'fr', createdAt: new Date() })
  if (account.role) {
    await put(`groups/mls/access/${uid}`, {
      role: account.role,
      unitIds: account.unitIds,
      subUnitIds: account.subUnitIds,
      enabled: account.enabled ?? true,
      auditId: 'seed',
      updatedBy: 'seed',
      updatedAt: new Date(),
    })
  }
}
// Oldest first, as the site lists them. Written once the accounts exist, so that each has its author.
const notice = (id, title, message, unitIds, forCps, role, priority, daysAgo, target = '') => {
  const author = accounts.find((a) => a.role === role)
  return put(`groups/mls/announcements/${id}`, {
    title, message, priority, category: '', pinned: false, needsAck: false, picture: '', link: '', target,
    publishAt: new Date(Date.now() - daysAgo * day), expiresOn: null, everyone: unitIds.length === 0, unitIds, roles: [], forCps,
    authorUid: author.uid, authorName: author.name, authorRole: role, updatedBy: author.uid, updatedAt: new Date(),
  })
}
await notice('pour-tous', 'Aux chefs', 'Conseil de groupe le mois prochain (exemple fictif).', [], false, 'groupLeader', 'normal', 3, '/calendar')
await notice('pour-cp', 'Aux CP de la Troupe', 'Préparez la journée de patrouille (exemple fictif).', ['troupe'], true, 'unitLeader', 'important', 2, '/events/patrouille')
await notice('appel', 'Appel en retard', 'Finalisez les présences de la dernière réunion (exemple fictif).', ['troupe'], false, 'groupLeader', 'urgent', 1, '/attendance')
console.log(`Seeded ${accounts.length} fictional accounts.`)
