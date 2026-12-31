import type { MessageKey } from '../../i18n/fr'
import type { Condition, Expiry, ItemCondition, Kind, Measure, MoveType } from '../../inventory/model'

export const CONDITION_KEYS: Record<Condition, MessageKey> = {
  good: 'invGood',
  damaged: 'invDamagedState',
  needsReplacement: 'invReplace',
}

export const MOVE_KEYS: Record<MoveType, MessageKey> = {
  create: 'invMoveCreate',
  add: 'invAdded',
  use: 'invUsed',
  damage: 'invDamaged',
  repair: 'invRepaired',
  discard: 'invDiscarded',
  checkout: 'invMoveCheckout',
  return: 'invMoveReturn',
  lost: 'invMoveLost',
  missing: 'invMissing',
  details: 'invMoveDetails',
  correct: 'invMoveCorrect',
}

export const KIND_KEYS: Record<Kind, MessageKey> = { reusable: 'invReusable', consumable: 'invConsumable' }

export const ITEM_CONDITION_KEYS: Record<ItemCondition, MessageKey> = {
  good: 'invGood',
  worn: 'invWorn',
  needsReplacement: 'invReplace',
}

export const MEASURE_KEYS: Record<Measure, MessageKey> = {
  piece: 'invPieces',
  box: 'invBoxes',
  pack: 'invPacks',
  kg: 'invKg',
  l: 'invLitres',
  m: 'invMetres',
}

export const EXPIRY_KEYS: Record<NonNullable<Expiry>, MessageKey> = { expired: 'invExpired', soon: 'invExpiresSoon' }

export { card } from '../Page'
export const chip = 'chip'

export const unitNames = (units: { id: string; name: string }[], ids: string[]) =>
  ids.map((id) => units.find((u) => u.id === id)?.name ?? '').join(' + ')
