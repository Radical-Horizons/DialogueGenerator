import { useRef, useState } from 'react';
import { useTemplateStore } from '../../../store/templateStore';
import type { Template } from '../../../types/template';
import { getErrorMessage } from '../../../types/errors';
import { useToast } from '../../shared';

/** Statut et suppression d'un template depuis sa ligne, avec leur retour à l'écran. */
export function useTemplateRowActions() {
  const updateTemplate = useTemplateStore((s) => s.updateTemplate);
  const deleteTemplate = useTemplateStore((s) => s.deleteTemplate);
  const toast = useToast();
  /** Template dont la suppression attend sa confirmation. */
  const [toDelete, setToDelete] = useState<Template | null>(null);
  const deletingRef = useRef(false);

  const toggleVisibility = async (template: Template) => {
    const next = template.visibility === 'private' ? 'shared' : 'private';
    try {
      await updateTemplate(template.id, { visibility: next });
      toast(
        next === 'private'
          ? 'Template repassé en brouillon privé'
          : "Template partagé avec l'équipe",
        'success',
      );
    } catch (error) {
      toast(getErrorMessage(error, 'Changement de statut impossible'), 'error');
    }
  };

  const confirmDelete = async () => {
    if (!toDelete || deletingRef.current) return;
    deletingRef.current = true;
    try {
      await deleteTemplate(toDelete.id);
      toast('Template supprimé', 'success');
    } catch (error) {
      toast(getErrorMessage(error, 'Échec de la suppression du template'), 'error');
    } finally {
      deletingRef.current = false;
      setToDelete(null);
    }
  };

  return {
    toggleVisibility,
    toDelete,
    askDelete: setToDelete,
    cancelDelete: () => setToDelete(null),
    confirmDelete,
  };
}
