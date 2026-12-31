/** Plateforme du clavier : Cmd vaut Ctrl sur Apple (`useKeyboardShortcuts`). */

/** Vrai sur macOS / iPadOS, où le modificateur d'usage est Cmd et non Ctrl. */
export function isApplePlatform(): boolean {
  if (typeof navigator === 'undefined') return false
  // `userAgentData.platform` est la voie moderne ; `platform` reste le repli le
  // plus fiable, `userAgent` le dernier recours (iPadOS se déclare « MacIntel »).
  const uaData = (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData
  const platform = uaData?.platform ?? navigator.platform ?? ''
  if (platform) return /mac|iphone|ipad|ipod/i.test(platform)
  return /mac|iphone|ipad|ipod/i.test(navigator.userAgent ?? '')
}
