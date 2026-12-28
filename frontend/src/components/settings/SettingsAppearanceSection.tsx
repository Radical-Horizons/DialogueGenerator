/**
 * Réglages › Apparence (story 20.16, board `Reglages` ; bloc Ambiance de la story 20.20, board
 * `Ambiance`, `reglage`) : thème, contraste, ambiance, taille des répliques, mesure de lecture, densité, mouvement réduit, et un
 * aperçu réel (il lit les mêmes variables que le Script). Chaque choix s'applique aussitôt et
 * s'enregistre seul (`appearanceStore`).
 */
import { useEffect, type CSSProperties, type ReactNode } from 'react'
import { effectiveTheme, useAppearanceStore } from '../../store/appearanceStore'
import { useSampleSceneStore } from '../../store/sampleSceneStore'
import { nightTokens, paperTokens } from '../../theme/tokenValues'
import {
  redesignAccent,
  redesignControl,
  redesignFont,
  redesignHairline,
  redesignState,
  redesignSurface,
  redesignText,
  redesignSpeaker,
} from '../../theme/redesignTokens'
import {
  FONT_SIZE_MAX,
  FONT_SIZE_MIN,
  MEASURES,
  systemContrastHint,
  systemThemeHint,
  type AppearanceAmbiance,
  type AppearanceContrast,
  type AppearanceDensity,
  type AppearanceMotion,
  type AppearanceTheme,
} from '../../utils/appearance'
import type { SettingsSaveState } from '../../utils/settingsModel'
import { settingsHairline } from './settingsStyles'

const mono = (size: number, spacing = '0.05em'): CSSProperties => ({
  fontFamily: redesignFont.mono,
  fontSize: `${size}px`,
  letterSpacing: spacing,
})

function Row({
  labelId,
  label,
  hint,
  children,
  compact,
  htmlFor,
  style,
}: {
  labelId: string
  label: string
  hint: ReactNode
  children: ReactNode
  compact: boolean
  htmlFor?: string
  style?: CSSProperties
}) {
  const Label = htmlFor ? 'label' : 'span'
  return (
    <section
      aria-labelledby={labelId}
      style={{
        display: 'grid',
        gridTemplateColumns: compact ? 'minmax(0, 1fr)' : '200px minmax(0, 1fr)',
        gap: compact ? 9 : '0 20px',
        alignItems: 'center',
        ...style,
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
        <Label id={labelId} htmlFor={htmlFor} style={{ fontSize: '14px', fontWeight: 500, color: redesignText.strong }}>
          {label}
        </Label>
        {hint}
      </div>
      {children}
    </section>
  )
}

const hintStyle: CSSProperties = { fontSize: '12.5px', lineHeight: 1.5, color: redesignText.secondary }

/** Contrôle segmenté du board : radios dans un cadre, la case choisie sur fond relevé. */
function Segmented<T extends string | number>({
  labelledBy,
  options,
  value,
  onPick,
  monoLabels = false,
  testId,
}: {
  labelledBy: string
  options: readonly { value: T; label: string }[]
  value: T
  onPick: (value: T) => void
  monoLabels?: boolean
  testId?: string
}) {
  return (
    <div
      role="radiogroup"
      aria-labelledby={labelledBy}
      data-testid={testId}
      style={{
        display: 'flex',
        justifySelf: 'start',
        border: `1px solid ${redesignControl.border}`,
        borderRadius: 6,
        overflow: 'hidden',
      }}
    >
      {options.map((option, index) => {
        const on = option.value === value
        return (
          <button
            key={String(option.value)}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onPick(option.value)}
            style={{
              height: 30,
              padding: '0 14px',
              border: 'none',
              borderLeft: index === 0 ? 'none' : `1px solid ${redesignControl.border}`,
              background: on ? redesignSurface.nodeHeader : 'transparent',
              color: on ? redesignText.strong : redesignText.secondary,
              whiteSpace: 'nowrap',
              cursor: 'pointer',
              ...(monoLabels ? mono(11, '0.04em') : { fontFamily: 'inherit', fontSize: '12.5px' }),
            }}
          >
            {option.label}
          </button>
        )
      })}
    </div>
  )
}

type Palette = { app: string; hair: string; chip: string; dia: string; body: string; accent: string }

const NUIT: Palette = {
  app: nightTokens.surface.base,
  hair: 'rgba(255,255,255,0.10)',
  chip: 'rgba(255,255,255,0.14)',
  dia: nightTokens.text.dialogue,
  body: nightTokens.text.body,
  accent: nightTokens.accent.base,
}
const PAPIER: Palette = {
  app: paperTokens.surface.base,
  hair: paperTokens.hairline.strong,
  chip: paperTokens.hairline.chip,
  dia: paperTokens.text.dialogue,
  body: paperTokens.text.body,
  accent: paperTokens.accent.base,
}

/** Vignette 204 × 118 du board : la palette de chaque thème, quel que soit le thème affiché. */
function ThemeThumbnail({ a, b, split, on }: { a: Palette; b: Palette; split: boolean; on: boolean }) {
  const bar = (left: number, top: number, width: number, height: number, background: string, opacity = 1): CSSProperties => ({
    position: 'absolute',
    left,
    top,
    width,
    height,
    borderRadius: 2,
    background,
    opacity,
  })
  return (
    <span
      aria-hidden="true"
      style={{
        position: 'relative',
        display: 'block',
        width: 204,
        height: 118,
        boxSizing: 'border-box',
        borderRadius: 8,
        overflow: 'hidden',
        border: `1px solid ${on ? redesignAccent.base : redesignHairline.strong}`,
        boxShadow: on ? `0 0 0 1px ${redesignAccent.base}` : 'none',
        background: a.app,
      }}
    >
      {split && (
        <span
          style={{
            position: 'absolute',
            inset: 0,
            background: b.app,
            clipPath: 'polygon(62% 0, 100% 0, 100% 100%, 38% 100%)',
          }}
        />
      )}
      <span style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 14, borderBottom: `1px solid ${a.hair}` }} />
      <span style={{ position: 'absolute', left: 0, top: 14, bottom: 0, width: 42, borderRight: `1px solid ${a.hair}` }} />
      <span style={bar(7, 22, 26, 3, a.accent)} />
      <span style={bar(7, 30, 22, 3, a.body, 0.45)} />
      <span style={bar(7, 38, 28, 3, a.body, 0.45)} />
      <span
        style={{
          position: 'absolute',
          left: 58,
          top: 26,
          fontFamily: redesignFont.serif,
          fontSize: '15px',
          lineHeight: 1,
          color: a.dia,
          whiteSpace: 'nowrap',
        }}
      >
        Ha. Vos mots
      </span>
      <span style={bar(58, 48, 120, 4, a.body, 0.55)} />
      <span style={bar(58, 58, 104, 4, b.body, 0.55)} />
      <span style={bar(58, 68, 116, 4, b.body, 0.55)} />
      <span
        style={{
          position: 'absolute',
          left: 58,
          top: 86,
          width: 128,
          height: 16,
          boxSizing: 'border-box',
          borderRadius: 4,
          border: `1px solid ${b.chip}`,
        }}
      />
      <span style={{ position: 'absolute', left: 58, top: 86, width: 2, height: 16, background: b.accent }} />
    </span>
  )
}

const THEMES: readonly { value: AppearanceTheme; label: string; a: Palette; b: Palette }[] = [
  { value: 'nuit', label: 'Nuit', a: NUIT, b: NUIT },
  { value: 'papier', label: 'Papier', a: PAPIER, b: PAPIER },
  { value: 'systeme', label: 'Suivre le système', a: NUIT, b: PAPIER },
]

const CONTRASTS: readonly { value: AppearanceContrast; label: string }[] = [
  { value: 'normal', label: 'Normal' },
  { value: 'eleve', label: 'Élevé' },
  { value: 'systeme', label: 'Suivre le système' },
]

/** Textes du board `Ambiance` (`reglage`), tels quels. */
const AMBIANCE_LEVELS: readonly { value: AppearanceAmbiance; label: string; desc: string; weight: string }[] = [
  {
    value: 'pleine',
    label: 'Pleine',
    desc: 'Teinte du lieu, portraits en puce et en marge, couvertures à l’accueil.',
    weight: 'IMAGES WEBP · 5 À 65 KO CHACUNE',
  },
  {
    value: 'reduite',
    label: 'Réduite',
    desc: 'Teinte du lieu et pastilles d’initiales : aucune image chargée.',
    weight: 'AUCUNE IMAGE',
  },
  {
    value: 'aucune',
    label: 'Aucune',
    desc: 'L’interface seule, sans teinte ni image, comme une scène sans lieu.',
    weight: 'AUCUNE TEINTE · AUCUNE IMAGE',
  },
]

function AmbianceRow({
  compact,
  value,
  onPick,
}: {
  compact: boolean
  value: AppearanceAmbiance
  onPick: (value: AppearanceAmbiance) => void
}) {
  return (
    <Row
      labelId="appearance-ambiance"
      label="Ambiance"
      compact={compact}
      hint={<span style={hintStyle}>La couleur du lieu et les visages des personnages. Le texte n'est jamais teinté.</span>}
      style={{
        padding: '20px 0',
        borderTop: settingsHairline,
        alignItems: 'start',
        gridTemplateColumns: compact ? 'minmax(0, 1fr)' : '240px minmax(0, 1fr)',
      }}
    >
      <div
        role="radiogroup"
        aria-labelledby="appearance-ambiance"
        data-testid="appearance-ambiance"
        style={{
          display: 'grid',
          gridTemplateColumns: compact ? 'minmax(0, 1fr)' : 'repeat(3, minmax(0, 1fr))',
          gap: 14,
        }}
      >
        {AMBIANCE_LEVELS.map((level) => {
          const on = level.value === value
          return (
            <button
              key={level.value}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={level.label}
              aria-describedby={`appearance-ambiance-${level.value}-desc`}
              onClick={() => onPick(level.value)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                gap: 7,
                padding: '14px 16px',
                boxSizing: 'border-box',
                borderRadius: 8,
                border: `1px solid ${on ? redesignAccent.base : redesignHairline.strong}`,
                boxShadow: on ? `0 0 0 1px ${redesignAccent.base}` : 'none',
                background: on ? redesignAccent.selectedBg : 'transparent',
                textAlign: 'left',
                fontFamily: 'inherit',
                cursor: 'pointer',
              }}
            >
              <span style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                <span
                  aria-hidden="true"
                  style={{
                    width: 12,
                    height: 12,
                    flex: 'none',
                    boxSizing: 'border-box',
                    borderRadius: 99,
                    border: `1.5px solid ${on ? redesignAccent.base : redesignHairline.keycap}`,
                    background: on ? redesignAccent.base : 'transparent',
                    boxShadow: on ? `inset 0 0 0 2px ${redesignSurface.base}` : 'none',
                  }}
                />
                <span style={{ fontSize: '13.5px', fontWeight: 500, color: on ? redesignText.strong : redesignText.body }}>
                  {level.label}
                </span>
              </span>
              <span
                id={`appearance-ambiance-${level.value}-desc`}
                style={{ fontSize: '12.5px', lineHeight: 1.5, color: redesignText.secondary }}
              >
                {level.desc}
              </span>
              <span style={{ ...mono(10, '0.05em'), color: redesignText.label }}>{level.weight}</span>
            </button>
          )
        })}
      </div>
    </Row>
  )
}

const DENSITIES: readonly { value: AppearanceDensity; label: string }[] = [
  { value: 'confort', label: 'Confortable' },
  { value: 'compact', label: 'Compacte' },
]

const MOTIONS: readonly { value: AppearanceMotion; label: string }[] = [
  { value: 'systeme', label: 'Suivre le système' },
  { value: 'reduire', label: 'Toujours réduire' },
]

const SAMPLE_SCENE_OPTIONS = [
  { value: 'affichee', label: 'Affichée' },
  { value: 'masquee', label: 'Masquée' },
] as const

const PREVIEW_RESPONSES = [
  'Je vous tends l’anneau de lumière. Faites ce que vous savez faire.',
  'Approche, alors. Tu peux toucher aussi l’armure — ses griffes me gênent.',
  'J’entends ta générosité, mais quel est ton prix au-delà du premier ajustement ?',
]

/** Aperçu : mêmes variables que le Script (`--dg-reading-*`), donc ce que l'auteur y lira. */
function AppearancePreview({ summary, measureLabel }: { summary: string; measureLabel: string }) {
  return (
    <section
      aria-label="Aperçu"
      style={{ display: 'flex', flexDirection: 'column', gap: 9, padding: '20px 0', borderTop: settingsHairline }}
    >
      <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 14, flexWrap: 'wrap' }}>
        <span style={{ ...mono(10, '0.12em'), color: redesignText.label }}>
          APERÇU — RÉPLIQUE DE GRISH T'VOK, RÉPONSE 03 · RÉUSSITE
        </span>
        <span data-testid="appearance-preview-summary" style={{ ...mono(10, '0.06em'), color: redesignText.muted }}>
          {summary}
        </span>
      </div>
      <div
        style={{
          position: 'relative',
          height: 340,
          boxSizing: 'border-box',
          border: `1px solid ${redesignHairline.strong}`,
          borderRadius: 8,
          overflow: 'hidden',
          padding: '0 34px',
          background: `repeating-linear-gradient(135deg, transparent 0 9px, ${redesignHairline.standard} 9px 10px)`,
          WebkitMaskImage: 'linear-gradient(to bottom, #000 calc(100% - 28px), transparent)',
          maskImage: 'linear-gradient(to bottom, #000 calc(100% - 28px), transparent)',
        }}
      >
        <div
          data-testid="appearance-preview-column"
          style={{
            position: 'relative',
            maxWidth: 'calc(var(--dg-reading-measure, 640px) + 40px)',
            minHeight: '100%',
            boxSizing: 'border-box',
            margin: '0 auto',
            padding: '20px 20px 0',
            background: redesignSurface.base,
            borderLeft: `1px solid ${redesignHairline.strong}`,
            borderRight: `1px solid ${redesignHairline.strong}`,
            transition: 'max-width var(--dg-motion-base, 160ms) ease-out',
          }}
        >
          <div
            style={{ display: 'flex', alignItems: 'center', gap: 9, marginBottom: 'var(--dg-reading-gap-sm, 11px)' }}
          >
            <span aria-hidden="true" style={{ width: 7, height: 7, borderRadius: 99, background: redesignSpeaker.first }} />
            <span style={{ ...mono(10.5, '0.09em'), color: redesignText.secondary }}>GRISH T'VOK</span>
            <span style={{ ...mono(10, '0.06em'), color: redesignState.ok }}>VALIDÉ</span>
            <span aria-hidden="true" style={{ flex: 1 }} />
            <span style={{ ...mono(10, '0.05em'), color: redesignText.label, whiteSpace: 'nowrap' }}>{`← ${measureLabel} →`}</span>
          </div>
          <p
            data-testid="appearance-preview-line"
            style={{
              margin: 0,
              fontFamily: redesignFont.serif,
              fontSize: 'var(--dg-reading-size, 19px)',
              lineHeight: 'var(--dg-reading-line, 1.6)',
              color: redesignText.dialogue,
            }}
          >
            Très bien, Maîtresse. Votre volonté se fait sentir jusque dans mes rouages.{' '}
            <span
              style={{
                display: 'block',
                margin: '3px 0',
                fontFamily: redesignFont.sans,
                fontStyle: 'italic',
                fontSize: 'var(--dg-reading-direction-size, 15px)',
                color: redesignText.secondary,
              }}
            >
              Un claquement doux parcourt sa carcasse, et une goutte d'huile scintille comme une larme.
            </span>{' '}
            Approchez, ne craignez rien : je n'arrache rien qui ne puisse être recousu.
          </p>
          <span
            style={{
              ...mono(10, '0.12em'),
              display: 'block',
              margin: 'var(--dg-reading-gap-md, 20px) 0 var(--dg-reading-gap-sm, 11px)',
              color: redesignText.label,
            }}
          >
            URESAÏR — 4 RÉPONSES
          </span>
          <ol style={{ listStyle: 'none', margin: 0, padding: 0, borderTop: `1px solid ${redesignHairline.standard}` }}>
            {PREVIEW_RESPONSES.map((text, index) => (
              <li
                key={text}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '28px minmax(0, 1fr) auto',
                  columnGap: 9,
                  padding: 'var(--dg-reading-row-pad, 11px) 12px var(--dg-reading-row-pad, 11px) 10px',
                  borderBottom: `1px solid ${redesignHairline.standard}`,
                }}
              >
                <span style={{ ...mono(11, '0'), lineHeight: '23px', color: redesignText.muted }}>
                  {String(index + 1).padStart(2, '0')}
                </span>
                <span style={{ fontSize: '15px', lineHeight: 1.55, color: redesignText.body }}>{text}</span>
                <span style={{ ...mono(10, '0.06em'), lineHeight: '23px', color: redesignText.muted, whiteSpace: 'nowrap' }}>
                  4 ISSUES · À ÉCRIRE
                </span>
              </li>
            ))}
          </ol>
        </div>
      </div>
      <p style={{ margin: 0, fontSize: '12px', lineHeight: 1.5, color: redesignText.secondary }}>
        La réplique et les réponses sont réelles (scène du forgeron, extrait). Taille et mesure ne
        touchent que le Script et la vue Jouer, jamais les cartes du graphe.
      </p>
    </section>
  )
}

export function SettingsAppearanceSection({
  compact = false,
  onSaveStateChange,
}: {
  compact?: boolean
  onSaveStateChange?: (state: SettingsSaveState) => void
}) {
  const appearance = useAppearanceStore((s) => s.appearance)
  const systemDark = useAppearanceStore((s) => s.systemDark)
  const systemHighContrast = useAppearanceStore((s) => s.systemHighContrast)
  const systemReducedMotion = useAppearanceStore((s) => s.systemReducedMotion)
  const saveState = useAppearanceStore((s) => s.saveState)
  const update = useAppearanceStore((s) => s.update)
  const sampleHidden = useSampleSceneStore((s) => s.hidden)
  const sampleSaveState = useSampleSceneStore((s) => s.saveState)

  useEffect(() => {
    onSaveStateChange?.(saveState)
  }, [saveState, onSaveStateChange])
  useEffect(() => {
    if (sampleSaveState.status !== 'idle') onSaveStateChange?.(sampleSaveState)
  }, [sampleSaveState, onSaveStateChange])

  const effective = effectiveTheme({ appearance, systemDark })
  const motionState =
    appearance.motion === 'reduire'
      ? 'AUCUNE ANIMATION'
      : systemReducedMotion
        ? 'SYSTÈME : RÉDUCTION DEMANDÉE'
        : 'SYSTÈME : AUCUNE DEMANDE'
  const summary = `${appearance.fontSize} PX · ${appearance.measure} CAR. · ${
    appearance.density === 'compact' ? 'COMPACTE' : 'CONFORTABLE'
  }`
  const cell = (side: 'left' | 'right', top: boolean): CSSProperties =>
    compact
      ? { padding: '18px 0', borderTop: top ? settingsHairline : 'none' }
      : side === 'left'
        ? { padding: '18px 20px 18px 0', borderRight: settingsHairline, borderTop: top ? settingsHairline : 'none' }
        : { padding: '18px 0 18px 20px', borderTop: top ? settingsHairline : 'none' }

  return (
    <div data-testid="settings-appearance" data-effective-theme={effective}>
      <Row
        labelId="appearance-theme"
        label="Thème"
        compact={compact}
        hint={<span style={hintStyle}>Nuit pour les longues sessions, Papier pour relire en plein jour.</span>}
        style={{ padding: '14px 0', borderTop: settingsHairline, alignItems: 'start', gridTemplateColumns: compact ? 'minmax(0, 1fr)' : '240px minmax(0, 1fr)' }}
      >
        <div role="radiogroup" aria-labelledby="appearance-theme" style={{ display: 'flex', gap: 20, flexWrap: 'wrap' }}>
          {THEMES.map((theme) => {
            const on = appearance.theme === theme.value
            return (
              <button
                key={theme.value}
                type="button"
                role="radio"
                aria-checked={on}
                aria-label={theme.label}
                aria-describedby={theme.value === 'systeme' ? 'appearance-system-hint' : undefined}
                onClick={() => update({ theme: theme.value })}
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 9,
                  padding: 0,
                  border: 'none',
                  background: 'transparent',
                  textAlign: 'left',
                  fontFamily: 'inherit',
                  cursor: 'pointer',
                }}
              >
                <ThemeThumbnail a={theme.a} b={theme.b} split={theme.value === 'systeme'} on={on} />
                <span style={{ display: 'flex', alignItems: 'center', gap: 9 }}>
                  <span
                    aria-hidden="true"
                    style={{
                      width: 12,
                      height: 12,
                      boxSizing: 'border-box',
                      borderRadius: 99,
                      border: `1.5px solid ${on ? redesignAccent.base : redesignHairline.keycap}`,
                      background: on ? redesignAccent.base : 'transparent',
                      boxShadow: on ? `inset 0 0 0 2px ${redesignSurface.base}` : 'none',
                    }}
                  />
                  <span style={{ fontSize: '13.5px', color: on ? redesignText.strong : redesignText.body }}>{theme.label}</span>
                  {theme.value === 'systeme' && (
                    <span id="appearance-system-hint" data-testid="appearance-system-hint" style={{ ...mono(10, '0.06em'), color: redesignText.label }}>
                      {systemThemeHint(systemDark)}
                    </span>
                  )}
                </span>
              </button>
            )
          })}
        </div>
      </Row>

      <Row
        labelId="appearance-contrast"
        label="Contraste"
        compact={compact}
        hint={<span style={hintStyle}>Élevé : textes et bords plus marqués.</span>}
        style={{ padding: '14px 0', borderTop: settingsHairline, gridTemplateColumns: compact ? 'minmax(0, 1fr)' : '240px minmax(0, 1fr)' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
          <Segmented
            labelledBy="appearance-contrast"
            testId="appearance-contrast"
            value={appearance.contrast}
            options={CONTRASTS}
            onPick={(contrast) => update({ contrast })}
          />
          {appearance.contrast === 'systeme' && (
            <span data-testid="appearance-contrast-hint" style={{ ...mono(10, '0.06em'), color: redesignText.label }}>
              {systemContrastHint(systemHighContrast)}
            </span>
          )}
        </div>
      </Row>

      <AmbianceRow compact={compact} value={appearance.ambiance} onPick={(ambiance) => update({ ambiance })} />

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: compact ? 'minmax(0, 1fr)' : '1fr 1fr',
          borderTop: settingsHairline,
        }}
      >
        <Row
          labelId="appearance-size"
          htmlFor="appearance-size-input"
          label="Taille des répliques"
          compact={compact}
          hint={<span style={hintStyle}>Aussi depuis la scène : A− / A+.</span>}
          style={{ ...cell('left', false), gridTemplateColumns: compact ? 'minmax(0, 1fr)' : '200px minmax(0, 1fr)' }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 9, minWidth: 0 }}>
            <span aria-hidden="true" style={{ ...mono(10, '0'), color: redesignText.label }}>
              {FONT_SIZE_MIN}
            </span>
            <input
              id="appearance-size-input"
              type="range"
              min={FONT_SIZE_MIN}
              max={FONT_SIZE_MAX}
              step={1}
              value={appearance.fontSize}
              aria-valuetext={`${appearance.fontSize} PX`}
              onChange={(event) => update({ fontSize: Number(event.currentTarget.value) })}
              style={{ flex: 1, minWidth: 0, accentColor: redesignAccent.base }}
            />
            <span aria-hidden="true" style={{ ...mono(10, '0'), color: redesignText.label }}>
              {FONT_SIZE_MAX}
            </span>
            <output
              htmlFor="appearance-size-input"
              data-testid="appearance-size-value"
              style={{ width: 48, textAlign: 'right', ...mono(12, '0'), color: redesignText.strong }}
            >
              {`${appearance.fontSize} PX`}
            </output>
          </div>
        </Row>
        <Row
          labelId="appearance-measure"
          label="Mesure de lecture"
          compact={compact}
          hint={<span style={hintStyle}>Caractères par ligne au plus.</span>}
          style={cell('right', compact)}
        >
          <Segmented
            labelledBy="appearance-measure"
            monoLabels
            value={appearance.measure}
            options={MEASURES.map((m) => ({ value: m, label: `${m} CAR.` }))}
            onPick={(measure) => update({ measure })}
          />
        </Row>
        <Row
          labelId="appearance-density"
          label="Densité"
          compact={compact}
          hint={<span style={hintStyle}>Espace autour des réponses et des listes.</span>}
          style={{ ...cell('left', true), gridTemplateColumns: compact ? 'minmax(0, 1fr)' : '240px minmax(0, 1fr)' }}
        >
          <Segmented
            labelledBy="appearance-density"
            value={appearance.density}
            options={DENSITIES}
            onPick={(density) => update({ density })}
          />
        </Row>
        <Row
          labelId="appearance-motion"
          label="Mouvement réduit"
          compact={compact}
          hint={
            <span data-testid="appearance-motion-state" style={{ ...mono(10, '0.05em'), lineHeight: 1.5, color: redesignText.label }}>
              {motionState}
            </span>
          }
          style={cell('right', true)}
        >
          <Segmented
            labelledBy="appearance-motion"
            value={appearance.motion}
            options={MOTIONS}
            onPick={(motion) => update({ motion })}
          />
        </Row>
        <Row
          labelId="appearance-sample"
          label="Scène d'exemple"
          compact={compact}
          hint={<span style={hintStyle}>« Le passeur du gué », à l'Accueil, sous les scènes.</span>}
          style={{ ...cell('left', true), gridTemplateColumns: compact ? 'minmax(0, 1fr)' : '240px minmax(0, 1fr)' }}
        >
          <Segmented
            labelledBy="appearance-sample"
            value={sampleHidden ? 'masquee' : 'affichee'}
            options={SAMPLE_SCENE_OPTIONS}
            onPick={(choice) => useSampleSceneStore.getState().setHidden(choice === 'masquee')}
          />
        </Row>
      </div>

      <AppearancePreview summary={summary} measureLabel={`${appearance.measure} CAR.`} />
    </div>
  )
}
