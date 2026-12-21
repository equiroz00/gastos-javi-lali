import { describe, it, expect } from 'vitest';
import { FONTS, coerceFont } from '../constants';

describe('fuentes', () => {
  it('acepta cada fuente de la lista, incluidas las nuevas', () => {
    for (const k of Object.keys(FONTS)) expect(coerceFont(k)).toBe(k);
    expect(Object.keys(FONTS)).toEqual(expect.arrayContaining(['Inter', 'IBMPlex', 'DMSans', 'LexendSource']));
  });
  it('una fuente desconocida o vacía vuelve a Nunito', () => {
    expect(coerceFont('Comic Sans')).toBe('Nunito');
    expect(coerceFont('')).toBe('Nunito');
    expect(coerceFont('toString')).toBe('Nunito');
  });
  it('solo el par Lexend + Source Sans tiene fuente de títulos', () => {
    const conTitulo = Object.entries(FONTS).filter(([, f]) => f.head).map(([k]) => k);
    expect(conTitulo).toEqual(['LexendSource']);
  });
});
