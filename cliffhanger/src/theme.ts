export const colors = { ink: '#0A0612', board: '#120B1A', panel: '#17122E', raised: '#241C45', line: '#4A3D7C', text: '#F3EEFF', dim: '#A99CCB', gold: '#FFD27A', correct: '#A0C35A', wrong: '#E0566F', link: '#8FD0FF' } as const;
// Pixel type for the game's own words; Libre Franklin where there is real reading to do.
export const fonts = { pixel: 'Jersey10_400Regular', read: 'LibreFranklin_500Medium', readBold: 'LibreFranklin_700Bold' } as const;
export type Face = keyof typeof fonts;
