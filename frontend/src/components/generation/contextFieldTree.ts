/** Arbre des champs de contexte d'une catégorie du GDD, tel que l'écran de sélection l'affiche. */
import type { FieldInfo } from '../../store/contextConfigStore'
import { fieldPathTreeHierarchy } from './fieldPathTreeHierarchy'

export interface FieldNode {
  path: string
  label: string
  fieldInfo: FieldInfo
  children: FieldNode[]
}

export function isEnabledFlag(value: boolean | string | undefined): boolean {
  return value === true || value === 'true'
}

/** Champs d'un onglet : métadonnées ou contexte narratif ; les champs uniques ont leur propre liste. */
export function fieldsOfTab(fields: Record<string, FieldInfo>, metadata: boolean): Record<string, FieldInfo> {
  return Object.fromEntries(
    Object.entries(fields).filter(([, info]) => isEnabledFlag(info.is_metadata) === metadata && !info.is_unique),
  )
}

export function buildFieldTree(fields: Record<string, FieldInfo>): FieldNode[] {
  const root: FieldNode[] = []
  const nodeMap = new Map<string, FieldNode>()

  for (const [path, fieldInfo] of Object.entries(fields)) {
    const { displayParts, mapKeys } = fieldPathTreeHierarchy(path)

    for (let i = 0; i < displayParts.length; i++) {
      const part = displayParts[i]
      const currentPath = mapKeys[i]

      if (!nodeMap.has(currentPath)) {
        const isLeaf = i === displayParts.length - 1
        let nodeLabel: string
        if (isLeaf) {
          // Le serveur écrit « Parent > Enfant » : seul le dernier segment compte ici.
          const labelParts = fieldInfo.label.split(' > ')
          nodeLabel = labelParts[labelParts.length - 1] || fieldInfo.label
        } else {
          nodeLabel = part.replace(/_/g, ' ').replace(/-/g, ' ').split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
        }

        const node: FieldNode = {
          path: currentPath,
          label: nodeLabel,
          fieldInfo: isLeaf ? fieldInfo : {
            path: currentPath,
            label: part,
            type: 'dict',
            depth: i,
            frequency: 1.0,
            suggested: false,
          },
          children: [],
        }
        nodeMap.set(currentPath, node)

        if (i === 0) {
          root.push(node)
        } else {
          const parentPath = mapKeys[i - 1]
          const parent = nodeMap.get(parentPath)
          if (parent) {
            parent.children.push(node)
          }
        }
      }
    }
  }

  return flattenSingleChildNodes(root)
}

/** Un nœud qui n'a qu'un enfant se confond avec lui : le chemin et les infos sont ceux de la feuille. */
function flattenSingleChildNodes(nodes: FieldNode[]): FieldNode[] {
  return nodes.map((node) => {
    if (node.children.length === 1 && node.fieldInfo.type === 'dict') {
      const only = node.children[0]
      const child = only.children.length > 0 ? flattenSingleChildNodes([only])[0] : only
      // Le libellé du serveur peut être « Parent > Enfant » : seul le dernier segment compte.
      const childLabel = child.label.split(' > ').slice(-1)[0]
      return { ...child, label: node.label === childLabel ? node.label : `${node.label} > ${childLabel}` }
    }
    return node.children.length > 0 ? { ...node, children: flattenSingleChildNodes(node.children) } : node
  })
}

export function filterFieldTree(tree: FieldNode[], search: string): FieldNode[] {
  if (!search.trim()) return tree
  const query = search.toLowerCase()
  const filterNode = (node: FieldNode): FieldNode | null => {
    const matches = node.label.toLowerCase().includes(query) ||
                   node.path.toLowerCase().includes(query)

    const filteredChildren = node.children
      .map(filterNode)
      .filter((n): n is FieldNode => n !== null)

    if (matches || filteredChildren.length > 0) {
      return {
        ...node,
        children: filteredChildren,
      }
    }

    return null
  }

  return tree.map(filterNode).filter((n): n is FieldNode => n !== null)
}
