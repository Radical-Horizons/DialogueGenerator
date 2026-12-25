export interface ComboboxOption {
  value: string
  label: string
  /** Seconde ligne, plus discrète ; la recherche y passe aussi. */
  detail?: string
  disabled?: boolean
}
