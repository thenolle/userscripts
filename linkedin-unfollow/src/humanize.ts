export const today = (): string => new Date().toLocaleDateString('en-CA')

export const clock = (ms: number): string => new Date(ms).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', second: '2-digit' })
