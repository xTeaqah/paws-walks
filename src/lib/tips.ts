import type { AppData, Tip, Walk } from '../types'

const pennies = (amount: number): number => Math.round(amount * 100) / 100

/** One tip per visit has this id, so paying again replaces it instead of adding a second one. */
export const visitTipId = (walkId: string): string => `tip_${walkId}`

export const visitTip = (data: Pick<AppData, 'tips'>, walkId: string): Tip | undefined =>
  data.tips.find((tip) => tip.id === visitTipId(walkId))

export const tipTotal = (tips: Tip[]): number => pennies(tips.reduce((sum, tip) => sum + tip.amount, 0))

/** Splits what someone handed over into the price of the visit and the tip. Paying less lowers the price. */
export function splitPayment(price: number, received: number): { price: number; tip: number } {
  return received >= price ? { price, tip: pennies(received - price) } : { price: pennies(received), tip: 0 }
}

/** Marks a visit paid with the amount received. */
export function takePayment(data: AppData, walkId: string, received: number): AppData {
  const walk = data.walks.find((item) => item.id === walkId)
  if (!walk || !(received > 0)) return data
  const { price, tip } = splitPayment(walk.price, received)
  const paid: Walk = { ...walk, price, payment: 'paid' }
  const tips = data.tips.filter((item) => item.id !== visitTipId(walkId))
  if (tip > 0) {
    tips.push({
      id: visitTipId(walkId),
      date: walk.date,
      amount: tip,
      walkId,
      ...(walk.clientId ? { clientId: walk.clientId } : {}),
      note: '',
    })
  }
  return { ...data, tips, walks: data.walks.map((item) => (item.id === walkId ? paid : item)) }
}

/** Puts a visit back to unpaid, and takes its tip away with it. */
export function undoPayment(data: AppData, walkId: string): AppData {
  return {
    ...data,
    tips: data.tips.filter((item) => item.id !== visitTipId(walkId)),
    walks: data.walks.map((item) => (item.id === walkId ? { ...item, payment: 'unpaid' } : item)),
  }
}
