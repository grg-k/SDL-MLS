import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { CATALOGS, COLLECTIONS, encode, isBackupPath, parseBackup, SINGLES, toRest } from '../../src/backup/format'
import { CATALOG_IDS } from '../../src/data/catalogs'

describe('backup file', () => {
  it('covers every collection the rules know about', () => {
    const rules = readFileSync('firestore.rules', 'utf8')
    const named = [...rules.matchAll(/match \/(\w+)\/(?:\{\w+\}|current|runtime|public)/g)].map((m) => m[1]!)
    const saved = new Set([...COLLECTIONS, ...SINGLES].flatMap((p) => p.split('/')))
    expect(named.filter((name) => !saved.has(name) && !['databases', 'platformAccess'].includes(name))).toEqual([])
    expect(CATALOGS).toEqual([...CATALOG_IDS])
  })

  it('accepts only documents of this site', () => {
    expect(isBackupPath('groups/mls/activities/a/private/m/payments/p')).toBe(true)
    for (const path of ['platformAccess/x', 'groups/other/members/a', 'groups/mls/members', 'users/..', 'secrets/a']) {
      expect(isBackupPath(path)).toBe(false)
    }
    const file = (documents: object, over: object = {}) => JSON.stringify({ format: 'mls-backup', version: 1, documents, ...over })
    expect(Object.keys(parseBackup(file({ 'users/a': { n: 1 } })).documents)).toEqual(['users/a'])
    for (const bad of ['x', file({}, { format: 'other' }), file({}, { version: 2 }), file({ 'platformAccess/a': {} }), file({ 'users/a': [] })]) {
      expect(() => parseBackup(bad)).toThrow()
    }
  })

  it('keeps times and whole numbers as they are', () => {
    class Time { seconds = 1700000000; nanoseconds = 123456000 }
    const value = encode({ at: new Time(), n: 3, part: 2.5, list: [null, true] })
    expect(toRest(value)).toEqual({
      mapValue: {
        fields: {
          at: { timestampValue: '2023-11-14T22:13:20.123456000Z' },
          n: { integerValue: '3' },
          part: { doubleValue: 2.5 },
          list: { arrayValue: { values: [{ nullValue: null }, { booleanValue: true }] } },
        },
      },
    })
    expect(() => encode({ bad: new Date() })).toThrow()
  })
})
