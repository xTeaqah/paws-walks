export interface AdviceInput {
  adsConnected: boolean
  pixelConnected: boolean
  hasContact: boolean
  spend: number
  clicks: number
  leads: number
  enquiries: number
  walkPrice: number
  campaigns: { name: string; spend: number; clicks: number; leads: number }[]
}

/** Plain suggestions from the ad figures. These are rules, not a separate AI service. */
export function adAdvice(input: AdviceInput): string[] {
  const tips: string[] = []
  if (!input.hasContact) {
    tips.push('Add a phone number or email in Settings, so people who enquire can see how to reach you.')
  }
  if (!input.adsConnected) {
    tips.push('Connect the ad account on this page to see what the ads spent and how many people tapped them.')
    return tips
  }
  if (!input.pixelConnected) {
    tips.push('Connect the pixel as well if you want Meta to learn which adverts bring in enquiries. Only people who tick the box are shared.')
  }
  if (input.spend <= 0) {
    tips.push('This ad account has not spent anything in this period. Results will appear here once an advert is running.')
    return tips
  }
  if (input.clicks <= 0) {
    tips.push('The ads spent money but nobody tapped through. A clearer photo of a dog, and a short line saying where you walk, usually helps.')
  } else if (input.enquiries <= 0 && input.leads <= 0) {
    tips.push('People are tapping the ads but not enquiring. Check the advert opens the enquiry page, and that the page says what you offer and where.')
  }
  if (input.leads > 0 && input.walkPrice > 0 && input.spend / input.leads > input.walkPrice * 2) {
    tips.push('Each enquiry Meta counted is costing more than two walks. Try a smaller area, or pause the advert that is spending the most.')
  }
  const costly = [...input.campaigns].sort((a, b) => b.spend - a.spend)[0]
  const better = input.campaigns.find((campaign) => campaign !== costly && campaign.leads > costly.leads && campaign.spend < costly.spend)
  if (costly && better && costly.spend > 0) {
    tips.push(`${costly.name} is spending the most and bringing in fewer enquiries than ${better.name}. Put more of the budget on ${better.name}.`)
  }
  if (!tips.length) {
    tips.push('The ads are bringing in enquiries without costing more than the walks are worth. Leave them running and check again next week.')
  }
  return tips
}
