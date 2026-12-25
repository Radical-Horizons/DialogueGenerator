const OFFSET_BASE_PX = 22
const OFFSET_STEP_PX = 3

/** Distance du coude d'un fil de réponse à sa carte ; `undefined` sans index : celle de React Flow. */
export function choiceEdgeOffset(choiceIndex: number | undefined): number | undefined {
  if (choiceIndex === undefined || choiceIndex < 0) return undefined
  return OFFSET_BASE_PX + Math.ceil(choiceIndex / 2) * OFFSET_STEP_PX
}
