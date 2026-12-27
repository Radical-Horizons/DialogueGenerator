export interface TemplateOption {
  id: string
  name: string
}

/** Options d'un choix de template, « Choisir… » en tête. */
export function TemplateOptions({ options }: { options: readonly TemplateOption[] }) {
  return (
    <>
      <option value="">Choisir…</option>
      {options.map((option) => (
        <option key={option.id} value={option.id}>
          {option.name}
        </option>
      ))}
    </>
  )
}
