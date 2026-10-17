export type Screen = 'landing' | 'templates' | 'camera' | 'editor' | 'final'

export type FilterName = 'Normal' | 'B&W' | 'Retro' | 'Warm' | 'Cool' | 'Vintage'

export interface SessionState {
  screen: Screen
  templateId: string | null
  photos: string[] // data URLs, in order
  filter: FilterName
  caption: string
}
