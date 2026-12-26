import { useState, type FormEvent, type InputHTMLAttributes } from 'react'
import { theme } from '../../theme'
import { PasswordInput } from '../shared/PasswordInput'
import { accountField } from './userAccountStyles'
import type { AccountField, AccountFieldErrors } from './useUserAccounts'

const PASSWORD_MAX_BYTES = 72
const EMPTY_ACCOUNT: Record<AccountField, string> = { username: '', email: '', password: '' }

const inputStyle: React.CSSProperties = { ...accountField, width: '100%', display: 'block' }
/** Hauteur tenue même vide : une erreur qui apparaît ne décale pas le formulaire. */
const helperStyle: React.CSSProperties = {
  display: 'block',
  minHeight: '1.25em',
  marginTop: '0.25rem',
  lineHeight: 1.25,
  fontSize: '0.8rem',
}

/** Création d'un compte writer ; le formulaire se vide une fois le compte créé. */
export function CreateUserForm({
  disabled,
  onCreate,
}: {
  disabled: boolean
  /** Rend `null` une fois le compte créé, sinon les erreurs par champ. */
  onCreate: (account: Record<AccountField, string>) => Promise<AccountFieldErrors | null>
}) {
  const [account, setAccount] = useState(EMPTY_ACCOUNT)
  const [errors, setErrors] = useState<AccountFieldErrors>({})
  const [isCreating, setIsCreating] = useState(false)
  const passwordBytes = new TextEncoder().encode(account.password).length
  const passwordTooLong = passwordBytes > PASSWORD_MAX_BYTES
  const waiting = isCreating || disabled

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (passwordTooLong) {
      setErrors({ password: 'Le mot de passe dépasse la limite de 72 octets UTF-8 de bcrypt.' })
      return
    }
    setIsCreating(true)
    setErrors({})
    const refused = await onCreate(account)
    if (refused) setErrors(refused)
    else setAccount(EMPTY_ACCOUNT)
    setIsCreating(false)
  }

  const field = (key: AccountField) => ({
    required: true,
    value: account[key],
    onChange: (event: { target: { value: string } }) => {
      setAccount((current) => ({ ...current, [key]: event.target.value }))
      setErrors((current) => ({ ...current, [key]: undefined }))
    },
  })

  return (
    <form
      aria-label="Créer un compte"
      onSubmit={(event) => void submit(event)}
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(auto-fit, minmax(190px, 1fr))',
        gap: '0.75rem',
        alignItems: 'end',
        padding: '1rem',
        marginBottom: '1.5rem',
        background: theme.background.panel,
        border: `1px solid ${theme.border.primary}`,
        borderRadius: 8,
      }}
    >
      <TextField label="Nom d’utilisateur" errorId="username-error" error={errors.username} minLength={3} {...field('username')} />
      <TextField label="Email" errorId="email-error" error={errors.email} type="email" {...field('email')} />
      <label>
        Mot de passe initial
        <PasswordInput
          {...field('password')}
          aria-label="Mot de passe initial"
          minLength={8}
          aria-describedby="password-byte-feedback"
          aria-invalid={Boolean(errors.password) || passwordTooLong}
          style={inputStyle}
        />
        <small
          id="password-byte-feedback"
          style={{
            ...helperStyle,
            color: passwordTooLong || errors.password ? theme.state.error.color : theme.text.secondary,
          }}
        >
          {errors.password ?? `${passwordBytes}/${PASSWORD_MAX_BYTES} octets UTF-8`}
        </small>
      </label>
      <div style={{ display: 'flex', flexDirection: 'column' }}>
        <span aria-hidden="true" style={{ visibility: 'hidden', userSelect: 'none' }}>
          Créer
        </span>
        <button
          type="submit"
          disabled={waiting}
          style={{
            ...accountField,
            width: '100%',
            cursor: waiting ? 'wait' : 'pointer',
            background: theme.button.primary.background,
            color: theme.button.primary.color,
            border: 'none',
            fontWeight: 600,
          }}
        >
          {isCreating ? 'Création…' : 'Créer le compte'}
        </button>
        <small style={{ ...helperStyle, color: theme.text.secondary }} aria-hidden="true">
          {'\u00a0'}
        </small>
      </div>
    </form>
  )
}

function TextField({
  label,
  errorId,
  error,
  ...input
}: { label: string; errorId: string; error: string | undefined } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label>
      {label}
      <input
        {...input}
        aria-describedby={error ? errorId : undefined}
        aria-invalid={Boolean(error)}
        style={inputStyle}
      />
      <small
        id={error ? errorId : undefined}
        style={{ ...helperStyle, color: error ? theme.state.error.color : theme.text.secondary }}
      >
        {error ?? '\u00a0'}
      </small>
    </label>
  )
}
