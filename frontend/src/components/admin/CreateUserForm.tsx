import { useState, type FormEvent, type InputHTMLAttributes } from 'react'
import { redesignFont, redesignState, redesignText } from '../../theme/redesignTokens'
import { PasswordInput } from '../shared/PasswordInput'
import { adminField, adminFieldLabel, adminPrimaryButton } from './adminStyles'
import type { AccountField, AccountFieldErrors } from './useUserAccounts'

const PASSWORD_MAX_BYTES = 72
const EMPTY_ACCOUNT: Record<AccountField, string> = { username: '', email: '', password: '' }

const inputStyle: React.CSSProperties = { ...adminField, width: '100%' }
/** Hauteur tenue même vide : une erreur qui apparaît ne décale pas le formulaire. */
const helperStyle: React.CSSProperties = {
  display: 'block',
  minHeight: 15,
  lineHeight: '15px',
  fontSize: '12px',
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
      setErrors({ password: 'Mot de passe trop long : le raccourcir (72 caractères au plus, moins avec des accents).' })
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
        gap: 14,
        alignItems: 'end',
        paddingBottom: 14,
      }}
    >
      <TextField label="Nom d’utilisateur" errorId="username-error" error={errors.username} minLength={3} {...field('username')} />
      <TextField label="Email" errorId="email-error" error={errors.email} type="email" {...field('email')} />
      <label style={adminFieldLabel}>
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
            // Un compte d'octets, ou une phrase d'erreur.
            ...(errors.password ? {} : { fontFamily: redesignFont.mono, fontSize: '11px' }),
            color: passwordTooLong || errors.password ? redesignState.error : redesignText.secondary,
          }}
        >
          {errors.password ?? `${passwordBytes}/${PASSWORD_MAX_BYTES} octets UTF-8`}
        </small>
      </label>
      <button
        type="submit"
        disabled={waiting}
        className="dg-btn-primary"
        // À hauteur des champs : sous eux, l'écart de 5 px et la ligne d'aide de 15 px.
        style={{ ...adminPrimaryButton, marginBottom: 20, cursor: waiting ? 'wait' : undefined }}
      >
        {isCreating ? 'Création…' : 'Créer le compte'}
      </button>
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
    <label style={adminFieldLabel}>
      {label}
      <input
        {...input}
        aria-describedby={error ? errorId : undefined}
        aria-invalid={Boolean(error)}
        style={inputStyle}
      />
      <small
        id={error ? errorId : undefined}
        style={{ ...helperStyle, color: error ? redesignState.error : redesignText.secondary }}
      >
        {error ?? '\u00a0'}
      </small>
    </label>
  )
}
