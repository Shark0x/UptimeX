export const COR = { online: '#2fd771', warn: '#ffb224', offline: '#ff2b3a', vazio: '#2a2a32' };

export type Status = 'online' | 'warn' | 'offline';

export const RADAR: { nome: string; st: Status; info: string }[] = [
  { nome: 'Transportes Litoral', st: 'offline', info: '2/3 fora · 4 min' },
  { nome: 'Clínica Santa Luzia', st: 'offline', info: '1/1 fora · 12 min' },
  { nome: 'Agro Vale Verde', st: 'warn', info: '180 ms · 3% perda' },
  { nome: 'Escritório Moreira', st: 'online', info: '6/6 no ar' },
  { nome: 'Supermercado Bom Preço', st: 'online', info: '4/4 no ar' },
];

export const PINOS: { x: number; y: number; st: Status; rotulo?: string }[] = [
  { x: 14, y: 40, st: 'online' }, { x: 19, y: 63, st: 'online' }, { x: 24, y: 28, st: 'online' },
  { x: 27, y: 52, st: 'offline', rotulo: 'Transportes Litoral' }, { x: 31, y: 72, st: 'online' },
  { x: 34, y: 36, st: 'online' }, { x: 37, y: 58, st: 'warn' }, { x: 40, y: 24, st: 'online' },
  { x: 43, y: 44, st: 'offline', rotulo: 'Clínica Santa Luzia' }, { x: 46, y: 66, st: 'online' },
  { x: 49, y: 33, st: 'online' }, { x: 52, y: 54, st: 'online' }, { x: 55, y: 76, st: 'warn' },
  { x: 58, y: 40, st: 'online' }, { x: 61, y: 62, st: 'online' }, { x: 21, y: 82, st: 'online' },
  { x: 36, y: 84, st: 'online' }, { x: 50, y: 18, st: 'online' }, { x: 63, y: 30, st: 'warn' },
  { x: 12, y: 54, st: 'online' }, { x: 57, y: 86, st: 'online' }, { x: 29, y: 16, st: 'online' },
];
