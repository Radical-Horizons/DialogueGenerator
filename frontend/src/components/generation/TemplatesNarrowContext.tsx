import { createContext, useContext, type ReactNode } from 'react'

const TemplatesNarrowContext = createContext(false)

export function TemplatesNarrowProvider({
  value,
  children,
}: {
  value: boolean
  children: ReactNode
}) {
  return (
    <TemplatesNarrowContext.Provider value={value}>
      {children}
    </TemplatesNarrowContext.Provider>
  )
}

/** Consommateur du Provider {@link TemplatesNarrowProvider} (même module que le contexte). */
// eslint-disable-next-line react-refresh/only-export-components -- hook intentionnellement co-localisé au Provider
export function useTemplatesNarrow(): boolean {
  return useContext(TemplatesNarrowContext)
}
