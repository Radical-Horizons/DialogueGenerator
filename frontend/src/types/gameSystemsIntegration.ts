export interface GameSystemFamily {
  id: 'attributes_skills' | 'effort' | 'reputation'
  label: string
  description: string
}

export interface RuntimeSourceStatus {
  status: 'connected' | 'disconnected' | 'unknown'
  label: string
  editing_blocked: boolean
  message: string
}

export interface GameSystemsIntegrationCatalog {
  families: GameSystemFamily[]
  runtime_source: RuntimeSourceStatus
}
