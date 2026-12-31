/** Actions du journal d'audit : codes que filtre l'écran, et leur nom en clair. */
export const AUDIT_ACTION_OPTIONS = [
  '',
  'user.created',
  'user.role_status.updated',
  'user.password.changed',
  'user.tokens.revoked',
  'dialogue.saved',
  'dialogue.deleted',
  'dialogue.share.granted',
  'dialogue.share.revoked',
  'dialogue.guests.opened',
  'dialogue.guests.closed',
] as const

export const AUDIT_ACTION_LABELS: Record<string, string> = {
  'user.created': 'Compte créé',
  'user.role_status.updated': 'Rôle ou activation modifiés',
  'user.password.changed': 'Mot de passe changé',
  'user.tokens.revoked': 'Sessions fermées',
  'dialogue.saved': 'Scène enregistrée',
  'dialogue.deleted': 'Scène supprimée',
  'dialogue.copied': 'Scène copiée',
  'dialogue.recovered': 'Scène récupérée',
  'dialogue.share.granted': 'Partage ajouté',
  'dialogue.share.revoked': 'Partage retiré',
  'dialogue.guests.opened': 'Scène ouverte aux invités',
  'dialogue.guests.closed': 'Scène fermée aux invités',
}
