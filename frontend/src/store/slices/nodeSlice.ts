/** Actions sur les nœuds du graphe, réunies par sujet. */
import type { StateCreator } from 'zustand'
import type { GraphState } from '../types/graphState'
import { createNodeChoicesSlice, type NodeChoicesSlice } from './nodeChoicesSlice'
import { createNodeContentSlice, type NodeContentSlice } from './nodeContentSlice'
import { createNodeLifecycleSlice, type NodeLifecycleSlice } from './nodeLifecycleSlice'
import { createNodeMechanicsSlice, type NodeMechanicsSlice } from './nodeMechanicsSlice'

export type NodeSlice = NodeLifecycleSlice & NodeContentSlice & NodeChoicesSlice & NodeMechanicsSlice

export const createNodeSlice: StateCreator<GraphState, [], [], NodeSlice> = (...args) => ({
  ...createNodeLifecycleSlice(...args),
  ...createNodeContentSlice(...args),
  ...createNodeChoicesSlice(...args),
  ...createNodeMechanicsSlice(...args),
})
