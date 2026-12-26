/**
 * Suggestions d'un champ d'une ligne (story 18.7) : figées à l'ouverture, filtrées par la saisie,
 * parcourues aux flèches. Rien n'est présélectionné, ENTRÉE sans flèche garde donc la saisie.
 */
import { useId, useMemo, useState, type KeyboardEvent } from 'react'

export type SuggestionSearch = (typed: string) => string[]

export function useLineSuggestions(value: string) {
  const [search, setSearch] = useState<SuggestionSearch | null>(null)
  const [typed, setTyped] = useState('')
  const [activeIndex, setActiveIndex] = useState(-1)
  const listId = useId()
  const optionId = (index: number) => `${listId}-option-${index}`
  const options = useMemo(
    () => (search ? search(typed).filter((option) => option !== value) : []),
    [search, typed, value]
  )
  const expanded = options.length > 0

  return {
    expanded,
    /** Suggestion surlignée aux flèches. */
    highlighted: options[activeIndex] as string | undefined,
    /** Le champ s'ouvre : `next` garde les suggestions de cet instant, `null` s'il n'en a pas. */
    start: (next: SuggestionSearch | null) => setSearch(() => next),
    /** Nouvelle recherche ; vide, toute la liste. */
    filter: (text: string) => {
      setTyped(text)
      setActiveIndex(-1)
    },
    /** Flèches ; vrai si la liste a pris la touche. */
    onArrowKey: (event: KeyboardEvent): boolean => {
      if ((event.key !== 'ArrowDown' && event.key !== 'ArrowUp') || !expanded) return false
      event.preventDefault()
      event.stopPropagation()
      // Un tour de liste repasse par la saisie (-1).
      const size = options.length + 1
      const step = event.key === 'ArrowDown' ? 1 : -1
      setActiveIndex((index) => ((index + 1 + step + size) % size) - 1)
      return true
    },
    inputProps: search
      ? {
          role: 'combobox',
          'aria-autocomplete': 'list' as const,
          'aria-expanded': expanded,
          'aria-controls': expanded ? listId : undefined,
          'aria-activedescendant': expanded && activeIndex >= 0 ? optionId(activeIndex) : undefined,
        }
      : {},
    listProps: { id: listId, options, activeIndex, optionId },
  }
}
