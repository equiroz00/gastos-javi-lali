// ── src/lib/helpers.test.ts ───────────────────────────────────────────────────
// Tests de la lógica de cálculo — el corazón de la app.
// Correr con: npm test  (o npm run test:watch durante desarrollo)
import { describe, it, expect } from 'vitest';
import {
  round2, safeN, fmt, fmtS, todayStr, genId,
  catEm, catLb, normCat, sortByDate, pctChange, getWeekStart,
  calcAmts, divideAmount, resolveSplit, splitFromLegacy, calcBal, calcNetBal,
  computeBalances, simplifyDebts, lastPayment, getPeriod,
  generatePlanExpenses, reassignPlanExpenses, reassignExpensePeriods, sanitize, buildPlan,
  mergeOptions, buildItemsNote, ITEMS_NOTE_HEADER, shortDate, periodRange, nextClosingDate,
  cardKey, cardOptions, myShare, scopeExpenses, originalOf, validatePersonName,
  proportionalSplit, planNeedsSplitReview, totalsByCurrency, cycleDebts,
} from './helpers';
import { PENDING_PER, DEFAULT_CATS, PAY_METHODS, LEGACY_PAY_METHOD_MAP } from '../constants';
import type { Expense, Plan, Payment, Period } from '../types';

// ── Helpers de test ───────────────────────────────────────────────────────────
// Gasto mínimo válido; cada test pisa solo lo que le importa.
function exp(over: Partial<Expense> = {}): Expense {
  return {
    id: 'e1', description: 'Test', amount: 100, currency: 'ARS',
    date: '2026-06-01', period: 'Jun 2026', paidBy: 'Javi', responsible: 'Ambos',
    category: '🏠 Hogar', paymentMethod: 'Efectivo', bank: 'Galicia',
    javiAmount: 50, laliAmount: 50,
    ...over,
  };
}

function pay(over: Partial<Payment> = {}): Payment {
  return {
    id: 'p1', date: '2026-06-15', amount: 100, currency: 'ARS',
    from: 'Lali', to: 'Javi', registeredAt: '2026-06-15T10:00:00.000Z',
    ...over,
  };
}

const PERIODS: Period[] = [
  { name: 'May 2026', start: '2026-05-01', end: '2026-05-31' },
  { name: 'Jun 2026', start: '2026-06-01', end: '2026-06-30' },
  { name: 'Jul 2026', start: '2026-07-01', end: '2026-07-31' },
];

// ── Números y formato ─────────────────────────────────────────────────────────
describe('round2', () => {
  it('redondea a 2 decimales', () => {
    expect(round2(10.005)).toBe(10.01);
    expect(round2(10.004)).toBe(10);
    expect(round2(33.333333)).toBe(33.33);
    expect(round2(-5.555)).toBe(-5.55); // Math.round redondea -555.5 hacia arriba
  });
});

describe('safeN', () => {
  it('convierte números y strings numéricos', () => {
    expect(safeN(42)).toBe(42);
    expect(safeN('42.5')).toBe(42.5);
    expect(safeN('-10')).toBe(-10);
  });
  it('devuelve 0 ante basura', () => {
    expect(safeN(undefined)).toBe(0);
    expect(safeN(null)).toBe(0);
    expect(safeN('')).toBe(0);
    expect(safeN('abc')).toBe(0);
    expect(safeN(NaN)).toBe(0);
    expect(safeN(Infinity)).toBe(0);
  });
});

describe('fmt / fmtS', () => {
  it('fmt usa el símbolo de la moneda y valor absoluto', () => {
    expect(fmt(1500, 'ARS')).toContain('$');
    expect(fmt(-1500, 'ARS')).toBe(fmt(1500, 'ARS')); // siempre absoluto
    expect(fmt(100, 'USD').startsWith('US$')).toBe(true);
    expect(fmt(100, 'EUR').startsWith('€')).toBe(true);
  });
  it('fmt con moneda desconocida usa el código como prefijo', () => {
    expect(fmt(100, 'BRL')).toBe('BRL 100');
  });
  it('fmtS abrevia miles y millones', () => {
    expect(fmtS(500, 'ARS')).toBe('$500');
    expect(fmtS(1500, 'ARS')).toBe('$2K');
    expect(fmtS(2500000, 'ARS')).toBe('$2.5M');
  });
});

describe('todayStr', () => {
  it('devuelve la fecha LOCAL en formato YYYY-MM-DD', () => {
    const now = new Date();
    const expected = now.getFullYear() + '-'
      + String(now.getMonth() + 1).padStart(2, '0') + '-'
      + String(now.getDate()).padStart(2, '0');
    expect(todayStr()).toBe(expected);
    expect(todayStr()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('genId', () => {
  it('genera IDs únicos', () => {
    const ids = new Set(Array.from({ length: 1000 }, () => genId()));
    expect(ids.size).toBe(1000);
  });
  it('aplica el prefijo', () => {
    expect(genId('plan')).toMatch(/^plan_/);
    expect(genId()).not.toContain('_undefined');
  });
});

// ── Categorías ────────────────────────────────────────────────────────────────
describe('catEm / catLb / normCat', () => {
  it('extrae emoji y etiqueta', () => {
    expect(catEm('🏠 Hogar')).toBe('🏠');
    expect(catEm('Sin emoji')).toBe('📦');
    expect(catEm(undefined)).toBe('📦');
    expect(catLb('🏠 Hogar')).toBe('Hogar');
    expect(catLb(undefined)).toBe('Otro');
  });
  it('normCat encuentra la categoría exacta o por nombre sin emoji', () => {
    expect(normCat('🏠 Hogar', DEFAULT_CATS)).toBe('🏠 Hogar');
    expect(normCat('hogar', DEFAULT_CATS)).toBe('🏠 Hogar');
    expect(normCat('HOGAR', DEFAULT_CATS)).toBe('🏠 Hogar');
  });
  it('normCat conserva categorías desconocidas y maneja vacío', () => {
    expect(normCat('Inexistente', DEFAULT_CATS)).toBe('Inexistente');
    expect(normCat('', DEFAULT_CATS)).toBe('Otro');
  });
});

// ── Orden y variación ─────────────────────────────────────────────────────────
describe('sortByDate', () => {
  it('ordena descendente sin mutar el original', () => {
    const a = exp({ id: 'a', date: '2026-01-01' });
    const b = exp({ id: 'b', date: '2026-03-01' });
    const c = exp({ id: 'c', date: '2026-02-01' });
    const orig = [a, b, c];
    const sorted = sortByDate(orig);
    expect(sorted.map(e => e.id)).toEqual(['b', 'c', 'a']);
    expect(orig.map(e => e.id)).toEqual(['a', 'b', 'c']); // no muta
  });
});

describe('pctChange', () => {
  it('calcula el porcentaje de cambio', () => {
    expect(pctChange(150, 100)).toBe(50);
    expect(pctChange(50, 100)).toBe(-50);
    expect(pctChange(100, 100)).toBe(0);
  });
  it('devuelve null si el anterior es 0 (no división por cero)', () => {
    expect(pctChange(100, 0)).toBeNull();
  });
});

describe('getWeekStart', () => {
  it('devuelve el lunes de esta semana a las 00:00', () => {
    const ws = getWeekStart();
    expect(ws.getDay()).toBe(1); // lunes
    expect(ws.getHours()).toBe(0);
    expect(ws.getMinutes()).toBe(0);
    expect(ws.getTime()).toBeLessThanOrEqual(Date.now());
    // Como máximo 7 días atrás
    expect(Date.now() - ws.getTime()).toBeLessThan(7 * 24 * 3600 * 1000);
  });
});

// ── División del gasto ────────────────────────────────────────────────────────
describe('calcAmts', () => {
  it('Ambos divide 50/50', () => {
    expect(calcAmts(100, 'Ambos')).toEqual({ javiAmount: 50, laliAmount: 50 });
  });
  it('responsable único carga todo a esa persona', () => {
    expect(calcAmts(100, 'Javi')).toEqual({ javiAmount: 100, laliAmount: 0 });
    expect(calcAmts(100, 'Lali')).toEqual({ javiAmount: 0, laliAmount: 100 });
  });
  it('redondea a 2 decimales en montos impares', () => {
    const r = calcAmts(99.99, 'Ambos');
    expect(r.javiAmount).toBe(50);   // round2(49.995) = 50
    expect(r.laliAmount).toBe(50);
  });
  it('acepta string como monto', () => {
    expect(calcAmts('200', 'Ambos')).toEqual({ javiAmount: 100, laliAmount: 100 });
  });
});

describe('divideAmount', () => {
  it('100% Javi deja a Lali en CERO exacto, incluso con centavos (bug reportado)', () => {
    // $41.509,08 al 100% Javi dejaba $0,08 colgados en Lali
    const r = divideAmount(41509.08, 100);
    expect(r).toEqual({ javiAmount: 41509.08, laliAmount: 0 });
    expect(r.javiAmount + r.laliAmount).toBe(41509.08);
  });
  it('0% Javi deja a Javi en CERO exacto y todo a Lali', () => {
    expect(divideAmount(41509.08, 0)).toEqual({ javiAmount: 0, laliAmount: 41509.08 });
  });
  it('50/50 reparte y suma exacto (a 2 decimales)', () => {
    const r = divideAmount(100.01, 50);
    expect(r.javiAmount).toBe(50.01);
    expect(r.laliAmount).toBe(50);
    expect(round2(r.javiAmount + r.laliAmount)).toBe(100.01);
  });
  it('porcentaje arbitrario: las partes siempre suman el total', () => {
    for (const pct of [10, 33, 67, 99]) {
      const r = divideAmount(12345.67, pct);
      expect(round2(r.javiAmount + r.laliAmount)).toBe(12345.67);
      expect(r.javiAmount).toBeGreaterThanOrEqual(0);
      expect(r.laliAmount).toBeGreaterThanOrEqual(0);
    }
  });
  it('porcentajes fuera de rango se recortan a 0–100', () => {
    expect(divideAmount(100, 150)).toEqual({ javiAmount: 100, laliAmount: 0 });
    expect(divideAmount(100, -20)).toEqual({ javiAmount: 0, laliAmount: 100 });
  });
});

// ── Split normalizado ─────────────────────────────────────────────────────────
describe('resolveSplit', () => {
  it('iguales reparte en partes iguales', () => {
    expect(resolveSplit(100, { strategy: 'iguales', entries: [{ participant: 'Javi' }, { participant: 'Lali' }] }))
      .toEqual({ Javi: 50, Lali: 50 });
  });
  it('iguales con remanente: la última entry lo absorbe (suma exacta)', () => {
    const r = resolveSplit(100, { strategy: 'iguales', entries: [{ participant: 'A' }, { participant: 'B' }, { participant: 'C' }] });
    expect([r.A, r.B, r.C]).toEqual([33.33, 33.33, 33.34]);
    expect(round2(r.A + r.B + r.C)).toBe(100);
  });
  it('montos usa los valores literales', () => {
    expect(resolveSplit(100, { strategy: 'montos', entries: [{ participant: 'Javi', value: 60 }, { participant: 'Lali', value: 40 }] }))
      .toEqual({ Javi: 60, Lali: 40 });
  });
  it('montos respeta los valores aunque no sumen el total (no redistribuye)', () => {
    expect(resolveSplit(100, { strategy: 'montos', entries: [{ participant: 'Javi', value: 10 }, { participant: 'Lali', value: 10 }] }))
      .toEqual({ Javi: 10, Lali: 10 });
  });
  it('porcentajes reparte por %', () => {
    expect(resolveSplit(100, { strategy: 'porcentajes', entries: [{ participant: 'Javi', value: 70 }, { participant: 'Lali', value: 30 }] }))
      .toEqual({ Javi: 70, Lali: 30 });
  });
  it('shares reparte proporcional a los pesos', () => {
    expect(resolveSplit(90, { strategy: 'shares', entries: [{ participant: 'A', value: 2 }, { participant: 'B', value: 1 }] }))
      .toEqual({ A: 60, B: 30 });
  });
  it('un solo participante recibe todo (caso gasto privado)', () => {
    expect(resolveSplit(123.45, { strategy: 'iguales', entries: [{ participant: 'Javi' }] })).toEqual({ Javi: 123.45 });
  });
  it('suma exacta con centavos en cualquier estrategia', () => {
    const r = resolveSplit(100.01, { strategy: 'porcentajes', entries: [{ participant: 'A', value: 33 }, { participant: 'B', value: 33 }, { participant: 'C', value: 34 }] });
    expect(round2(r.A + r.B + r.C)).toBe(100.01);
  });
  it('proporcional sin pesos cargados (todos 0) → equitativo, no todo al último', () => {
    expect(resolveSplit(100, { strategy: 'porcentajes', entries: [{ participant: 'Javi', value: 0 }, { participant: 'Lali', value: 0 }] }))
      .toEqual({ Javi: 50, Lali: 50 });
  });
});

describe('splitFromLegacy', () => {
  it('convierte javiAmount/laliAmount a montos equivalentes', () => {
    expect(splitFromLegacy(60, 40)).toEqual({ strategy: 'montos', entries: [{ participant: 'Javi', value: 60 }, { participant: 'Lali', value: 40 }] });
  });
  it('resolveSplit del split sintetizado reproduce los montos', () => {
    expect(resolveSplit(100, splitFromLegacy(70, 30))).toEqual({ Javi: 70, Lali: 30 });
  });
});

describe('sanitize · visibilidad + splitAmong (Sprint 11)', () => {
  it('gasto sin campos nuevos → compartido con splitAmong sintetizado, sin ownerId', () => {
    const s = sanitize(exp({ javiAmount: 60, laliAmount: 40 }), DEFAULT_CATS);
    expect(s.visibilidad).toBe('compartido');
    expect(s.splitAmong).toEqual({ strategy: 'montos', entries: [{ participant: 'Javi', value: 60 }, { participant: 'Lali', value: 40 }] });
    expect(s.ownerId).toBeUndefined();
  });
  it('privado conserva ownerId; compartido lo quita', () => {
    const priv = sanitize({ ...exp(), visibilidad: 'privado', ownerId: 'uid-javi' }, DEFAULT_CATS);
    expect(priv.visibilidad).toBe('privado');
    expect(priv.ownerId).toBe('uid-javi');
    const shared = sanitize({ ...exp(), visibilidad: 'compartido', ownerId: 'uid-javi' }, DEFAULT_CATS);
    expect(shared.ownerId).toBeUndefined();
  });
});

// ── Balance ───────────────────────────────────────────────────────────────────
// Convención: balance positivo = Lali le debe a Javi.
describe('calcBal', () => {
  it('ignora los gastos privados (no generan deuda entre los dos)', () => {
    const compartido = exp({ paidBy: 'Javi', javiAmount: 50, laliAmount: 50 });
    const privado = exp({ id: 'e2', paidBy: 'Javi', amount: 200, javiAmount: 200, laliAmount: 0, visibilidad: 'privado', ownerId: 'javi-uid' });
    expect(calcBal([compartido, privado])).toBe(50); // solo cuenta el compartido (Lali debe 50)
  });
  it('usa splitAmong cuando está presente, no los montos legacy', () => {
    const e = exp({ paidBy: 'Javi', javiAmount: 0, laliAmount: 0,
      splitAmong: { strategy: 'porcentajes', entries: [{ participant: 'Javi', value: 30 }, { participant: 'Lali', value: 70 }] } });
    expect(calcBal([e])).toBe(70); // Javi pagó; Lali debe su 70% de 100
  });
  it('si Javi paga un gasto compartido, Lali le debe su mitad', () => {
    const bal = calcBal([exp({ paidBy: 'Javi', javiAmount: 50, laliAmount: 50 })]);
    expect(bal).toBe(50);
  });
  it('si Lali paga un gasto compartido, Javi le debe su mitad (negativo)', () => {
    const bal = calcBal([exp({ paidBy: 'Lali', javiAmount: 50, laliAmount: 50 })]);
    expect(bal).toBe(-50);
  });
  it('gastos cruzados se compensan', () => {
    const bal = calcBal([
      exp({ paidBy: 'Javi', javiAmount: 50, laliAmount: 50 }),
      exp({ paidBy: 'Lali', javiAmount: 50, laliAmount: 50 }),
    ]);
    expect(bal).toBe(0);
  });
  it('si Javi paga algo que es 100% responsabilidad de Lali, debe todo', () => {
    const bal = calcBal([exp({ paidBy: 'Javi', amount: 100, javiAmount: 0, laliAmount: 100 })]);
    expect(bal).toBe(100);
  });
  it('si Javi paga algo 100% suyo, no genera deuda', () => {
    const bal = calcBal([exp({ paidBy: 'Javi', amount: 100, javiAmount: 100, laliAmount: 0 })]);
    expect(bal).toBe(0);
  });
});

describe('calcNetBal', () => {
  it('descuenta los pagos de la deudora', () => {
    const exps = [exp({ paidBy: 'Javi', javiAmount: 50, laliAmount: 50 })]; // Lali debe 50
    const pays = [pay({ from: 'Lali', to: 'Javi', amount: 50 })];
    expect(calcNetBal(exps, pays, 'ARS')).toBe(0);
  });
  it('un pago de Javi aumenta lo que Lali debe', () => {
    const exps = [exp({ paidBy: 'Javi', javiAmount: 50, laliAmount: 50 })];
    const pays = [pay({ from: 'Javi', to: 'Lali', amount: 30 })];
    expect(calcNetBal(exps, pays, 'ARS')).toBe(80);
  });
  it('filtra por moneda: gastos y pagos en otra moneda no afectan', () => {
    const exps = [
      exp({ paidBy: 'Javi', javiAmount: 50, laliAmount: 50, currency: 'ARS' }),
      exp({ paidBy: 'Javi', javiAmount: 10, laliAmount: 10, currency: 'USD' }),
    ];
    const pays = [pay({ from: 'Lali', amount: 10, currency: 'USD' })];
    expect(calcNetBal(exps, pays, 'ARS')).toBe(50);
    expect(calcNetBal(exps, pays, 'USD')).toBe(0);
  });
  it('gastos sin moneda cuentan como ARS', () => {
    const exps = [exp({ paidBy: 'Javi', javiAmount: 50, laliAmount: 50, currency: undefined as never })];
    expect(calcNetBal(exps, [], 'ARS')).toBe(50);
  });
});

describe('totalsByCurrency', () => {
  it('no mezcla monedas y pone pesos primero', () => {
    const t = totalsByCurrency([
      exp({ amount: 120, currency: 'USD' }),
      exp({ amount: 1000, currency: 'ARS' }),
      exp({ amount: 500, currency: 'ARS' }),
      exp({ amount: 30, currency: 'EUR' }),
    ]);
    expect(t).toEqual([
      { currency: 'ARS', total: 1500 },
      { currency: 'USD', total: 120 },
      { currency: 'EUR', total: 30 },
    ]);
  });
  it('sin gastos devuelve una lista vacía', () => {
    expect(totalsByCurrency([])).toEqual([]);
  });
});

describe('cycleDebts', () => {
  const gastos = [
    exp({ id: 'a', period: 'Nov 2026', paidBy: 'Javi', amount: 1000, javiAmount: 500, laliAmount: 500 }),
    exp({ id: 'b', period: 'Nov 2026', paidBy: 'Lali', amount: 80, currency: 'USD', javiAmount: 40, laliAmount: 40 }),
  ];
  it('un ciclo pagado en pesos queda saldado en pesos', () => {
    const d = cycleDebts(gastos, [pay({ from: 'Lali', to: 'Javi', amount: 500, period: 'Nov 2026' })], 'Nov 2026');
    expect(d).toEqual([{ currency: 'USD', transfers: [{ from: 'Javi', to: 'Lali', amount: 40 }] }]);
  });
  it('un pago de otro ciclo no descuenta', () => {
    const d = cycleDebts(gastos, [pay({ from: 'Lali', to: 'Javi', amount: 500, period: 'Dic 2026' })], 'Nov 2026');
    expect(d[0]).toEqual({ currency: 'ARS', transfers: [{ from: 'Lali', to: 'Javi', amount: 500 }] });
  });
  it('los gastos privados no generan deuda', () => {
    expect(cycleDebts([exp({ visibilidad: 'privado', period: 'Nov 2026' })], [], 'Nov 2026')).toEqual([]);
  });
});

// ── Grafo de deudas N personas ────────────────────────────────────────────────
const igual = (...ps: string[]) => ({ strategy: 'iguales' as const, entries: ps.map(participant => ({ participant })) });

describe('computeBalances', () => {
  it('2 personas: el pagador queda acreedor por la parte del otro', () => {
    const exps = [exp({ paidBy: 'Javi', amount: 100, splitAmong: igual('Javi', 'Lali') })];
    expect(computeBalances(exps, [], 'ARS')).toEqual({ Javi: 50, Lali: -50 });
  });
  it('3 personas iguales: pagador acreedor, los otros deudores', () => {
    const exps = [exp({ paidBy: 'Javi', amount: 120, splitAmong: igual('Javi', 'Lali', 'Caro') })];
    expect(computeBalances(exps, [], 'ARS')).toEqual({ Javi: 80, Lali: -40, Caro: -40 });
  });
  it('excluye los gastos privados', () => {
    const exps = [exp({ paidBy: 'Javi', amount: 100, visibilidad: 'privado', ownerId: 'x', splitAmong: igual('Javi') })];
    expect(computeBalances(exps, [], 'ARS')).toEqual({});
  });
  it('filtra por moneda', () => {
    const exps = [exp({ paidBy: 'Javi', amount: 100, currency: 'USD', splitAmong: igual('Javi', 'Lali') })];
    expect(computeBalances(exps, [], 'ARS')).toEqual({});
  });
  it('los pagos saldan la deuda', () => {
    const exps = [exp({ paidBy: 'Javi', amount: 100, splitAmong: igual('Javi', 'Lali') })];
    const pays = [pay({ from: 'Lali', to: 'Javi', amount: 50 })];
    expect(computeBalances(exps, pays, 'ARS')).toEqual({});
  });
});

describe('simplifyDebts', () => {
  it('sin saldos → sin transferencias', () => {
    expect(simplifyDebts({})).toEqual([]);
    expect(simplifyDebts({ Javi: 0, Lali: 0 })).toEqual([]);
  });
  it('una deuda simple → una transferencia', () => {
    expect(simplifyDebts({ Javi: 50, Lali: -50 })).toEqual([{ from: 'Lali', to: 'Javi', amount: 50 }]);
  });
  it('un deudor y dos acreedores → 2 transferencias que suman la deuda', () => {
    const t = simplifyDebts({ Javi: 30, Lali: 30, Caro: -60 });
    expect(t.length).toBe(2);
    expect(t.every(x => x.from === 'Caro')).toBe(true);
    expect(t.reduce((s, x) => s + x.amount, 0)).toBe(60);
  });
  it('deja todos los saldos en 0 y usa ≤ n−1 transferencias', () => {
    const bal: Record<string, number> = { A: 50, B: 20, C: -30, D: -40 };
    const t = simplifyDebts(bal);
    expect(t.length).toBeLessThanOrEqual(3); // n = 4
    const settled: Record<string, number> = { ...bal };
    t.forEach(({ from, to, amount }) => { settled[from] += amount; settled[to] -= amount; });
    Object.values(settled).forEach(v => expect(Math.abs(v)).toBeLessThan(0.01));
  });
});

describe('lastPayment', () => {
  it('devuelve el pago más reciente de la moneda', () => {
    const pays = [
      pay({ id: 'a', date: '2026-01-01' }),
      pay({ id: 'b', date: '2026-03-01' }),
      pay({ id: 'c', date: '2026-02-01' }),
    ];
    expect(lastPayment(pays, 'ARS')?.id).toBe('b');
  });
  it('devuelve null si no hay pagos en esa moneda', () => {
    expect(lastPayment([pay({ currency: 'USD' })], 'ARS')).toBeNull();
    expect(lastPayment([], 'ARS')).toBeNull();
  });
});

// ── Períodos ──────────────────────────────────────────────────────────────────
describe('getPeriod', () => {
  it('asigna el período que contiene la fecha', () => {
    expect(getPeriod('2026-06-15', PERIODS)).toBe('Jun 2026');
    expect(getPeriod('2026-05-10', PERIODS)).toBe('May 2026');
  });
  it('incluye los días de inicio y fin (bordes)', () => {
    expect(getPeriod('2026-06-01', PERIODS)).toBe('Jun 2026');
    expect(getPeriod('2026-06-30', PERIODS)).toBe('Jun 2026');
  });
  it('fecha fuera de todos los períodos → Sin período', () => {
    expect(getPeriod('2027-01-01', PERIODS)).toBe('Sin período');
  });
  it('sin períodos configurados → Sin período', () => {
    expect(getPeriod('2026-06-15', [])).toBe('Sin período');
  });
});

// ── Planes de cuotas ──────────────────────────────────────────────────────────
function plan(over: Partial<Plan> = {}): Plan {
  return {
    id: 'plan_1', description: 'Heladera', totalAmount: 10000,
    installmentAmount: 3333, numInstallments: 3, paidInstallments: 0,
    startPeriod: 'May 2026', startDate: '2026-05-10', currency: 'ARS',
    paidBy: 'Javi', responsible: 'Ambos', paymentMethod: 'TC Visa Javi',
    bank: 'Galicia', category: '🏠 Hogar', javiAmount: 1666.5, laliAmount: 1666.5,
    createdAt: '2026-05-10T10:00:00.000Z',
    ...over,
  };
}

// Privacidad de las cuotas. Es la parte que más caro sale si se rompe: si una
// cuota de un plan privado se guarda como compartida, el otro usuario la ve en
// Historial y en el balance aunque el PLAN esté oculto. Las reglas de Firestore
// filtran por el campo de cada gasto, no por el del plan, así que la herencia
// tiene que pasar por acá sí o sí.
// buildPlan arma el doc del plan para Firestore. El SDK rechaza (lanzando, al
// armar el batch) cualquier campo con valor `undefined` — así se rompió la
// edición de cuotas de los planes anteriores al 17/08/2026, que no tienen
// createdBy. Estos tests fijan que el doc nunca lleve un undefined.
describe('buildPlan · documento apto para Firestore', () => {
  const sinUndefined = (o: object) =>
    Object.entries(o).filter(([, v]) => v === undefined).map(([k]) => k);

  it('editar un plan VIEJO sin createdBy no deja campos undefined (el bug de cuotas)', () => {
    // formData sin createdBy (el form de edición no lo trae) + plan existente sin createdBy.
    const form = exp({ amount: 600000, responsible: 'Ambos', createdBy: undefined });
    const p = buildPlan('plan_viejo', form, 6, 0, 'May 2026', { createdAt: '2026-05-10T10:00:00.000Z' });
    expect(sinUndefined(p)).toEqual([]);
    expect('createdBy' in p).toBe(false);
  });

  it('al editar conserva el createdBy y el createdAt originales del plan', () => {
    const form = exp({ createdBy: 'Lali' });
    const p = buildPlan('plan_1', form, 3, 0, 'May 2026', { createdBy: 'Javi', createdAt: '2026-05-10T10:00:00.000Z' });
    expect(p.createdBy).toBe('Javi');
    expect(p.createdAt).toBe('2026-05-10T10:00:00.000Z');
  });

  it('un plan nuevo toma el createdBy del formulario', () => {
    const p = buildPlan('plan_n', exp({ createdBy: 'Lali' }), 3, 0, 'May 2026');
    expect(p.createdBy).toBe('Lali');
    expect(sinUndefined(p)).toEqual([]);
  });

  it('un plan privado conserva visibilidad y ownerId (no se vuelve compartido al editar)', () => {
    const form = exp({ visibilidad: 'privado', ownerId: 'uid-javi', responsible: 'Javi', paidBy: 'Javi' });
    const p = buildPlan('plan_p', form, 6, 0, 'May 2026', { createdBy: 'Javi', createdAt: 'x' });
    expect(p.visibilidad).toBe('privado');
    expect(p.ownerId).toBe('uid-javi');
  });

  it('un plan compartido no arrastra ownerId aunque el form lo traiga', () => {
    const p = buildPlan('plan_c', exp({ visibilidad: 'compartido', ownerId: 'uid-javi' }), 6, 0, 'May 2026');
    expect(p.visibilidad).toBe('compartido');
    expect('ownerId' in p).toBe(false);
  });

  it('las cuotas generadas desde un plan viejo tampoco llevan undefined', () => {
    const p = buildPlan('plan_viejo', exp({ amount: 600000, createdBy: undefined }), 6, 0, 'May 2026', { createdAt: 'x' });
    const insts = generatePlanExpenses(p, PERIODS);
    expect(insts.length).toBeGreaterThan(0);
    expect(insts.flatMap(sinUndefined)).toEqual([]);
  });
});

describe('generatePlanExpenses · privacidad heredada del plan', () => {
  it('un plan privado genera cuotas privadas, todas con el ownerId del dueño', () => {
    const insts = generatePlanExpenses(
      plan({ visibilidad: 'privado', ownerId: 'uid-javi', numInstallments: 4, paidInstallments: 0 }),
      PERIODS,
    );
    expect(insts).toHaveLength(4);
    expect(insts.every(i => i.visibilidad === 'privado')).toBe(true);
    expect(insts.every(i => i.ownerId === 'uid-javi')).toBe(true);
  });

  it('un plan compartido no filtra ownerId a sus cuotas', () => {
    const insts = generatePlanExpenses(plan({ visibilidad: 'compartido' }), PERIODS);
    expect(insts.every(i => i.visibilidad === 'compartido')).toBe(true);
    expect(insts.every(i => i.ownerId === undefined)).toBe(true);
  });

  it('un plan viejo sin visibilidad cae en compartido (no queda inaccesible)', () => {
    const insts = generatePlanExpenses(plan(), PERIODS);
    expect(insts.every(i => i.visibilidad === 'compartido')).toBe(true);
  });

  it('la última cuota, que recalcula montos, también conserva la privacidad', () => {
    // La última absorbe el redondeo por una rama distinta del código: es la que
    // más chance tiene de perder los campos si alguien toca el cálculo.
    const insts = generatePlanExpenses(
      plan({ visibilidad: 'privado', ownerId: 'uid-lali', numInstallments: 3 }),
      PERIODS,
    );
    const last = insts[insts.length - 1];
    expect(last.installmentNum).toBe(3);
    expect(last.visibilidad).toBe('privado');
    expect(last.ownerId).toBe('uid-lali');
  });
});

describe('generatePlanExpenses', () => {
  it('genera una cuota por cada cuota restante', () => {
    const insts = generatePlanExpenses(plan(), PERIODS);
    expect(insts).toHaveLength(3);
    expect(insts.map(i => i.installmentNum)).toEqual([1, 2, 3]);
    expect(insts.every(i => i.fromPlan && i.planId === 'plan_1')).toBe(true);
  });

  it('la suma de las cuotas iguala EXACTAMENTE el total (fix de redondeo)', () => {
    // 10000 / 3 = 3333.33… → cuotas de 3333; la última absorbe la diferencia
    const insts = generatePlanExpenses(plan(), PERIODS);
    const total = insts.reduce((s, i) => s + i.amount, 0);
    expect(total).toBe(10000);
    expect(insts[0].amount).toBe(3333);
    expect(insts[1].amount).toBe(3333);
    expect(insts[2].amount).toBe(3334); // ajustada
  });

  it('la división Javi/Lali de la última cuota corresponde a su monto ajustado', () => {
    const insts = generatePlanExpenses(plan(), PERIODS);
    const last = insts[2];
    expect(last.javiAmount + last.laliAmount).toBe(last.amount);
  });

  it('asigna períodos consecutivos desde el período inicial', () => {
    const insts = generatePlanExpenses(plan(), PERIODS);
    expect(insts.map(i => i.period)).toEqual(['May 2026', 'Jun 2026', 'Jul 2026']);
  });

  it('cuotas que exceden los períodos configurados quedan pendientes', () => {
    const insts = generatePlanExpenses(plan({ numInstallments: 5, totalAmount: 5000, installmentAmount: 1000 }), PERIODS);
    expect(insts.map(i => i.period)).toEqual(['May 2026', 'Jun 2026', 'Jul 2026', PENDING_PER, PENDING_PER]);
  });

  it('período inicial inexistente → todas pendientes', () => {
    const insts = generatePlanExpenses(plan({ startPeriod: 'NoExiste' }), PERIODS);
    expect(insts.every(i => i.period === PENDING_PER)).toBe(true);
  });

  it('cuotas del pasado: solo genera las restantes, numeradas desde la siguiente', () => {
    const insts = generatePlanExpenses(plan({ numInstallments: 6, paidInstallments: 4, totalAmount: 6000, installmentAmount: 1000 }), PERIODS);
    expect(insts).toHaveLength(2);
    expect(insts.map(i => i.installmentNum)).toEqual([5, 6]);
    // La última (6/6) absorbe el redondeo respecto al total
    expect(insts[1].amount).toBe(6000 - 1000 * 5);
  });

  it('plan de 1 cuota: monto = total', () => {
    const insts = generatePlanExpenses(plan({ numInstallments: 1, totalAmount: 999, installmentAmount: 999 }), PERIODS);
    expect(insts).toHaveLength(1);
    expect(insts[0].amount).toBe(999);
  });
});

describe('reassignPlanExpenses', () => {
  it('reasigna períodos de cuotas según la lista nueva y no toca gastos comunes', () => {
    const insts = generatePlanExpenses(plan(), PERIODS);
    const normal = exp({ id: 'n1', period: 'Jun 2026' });
    const newPeriods: Period[] = [
      { name: 'May 2026', start: '2026-05-01', end: '2026-05-31' },
      { name: 'Jun 2026', start: '2026-06-01', end: '2026-06-30' },
      // Jul eliminado → la 3.ª cuota queda pendiente
    ];
    const out = reassignPlanExpenses([...insts, normal], newPeriods, [plan()]);
    expect(out[0].period).toBe('May 2026');
    expect(out[1].period).toBe('Jun 2026');
    expect(out[2].period).toBe(PENDING_PER);
    expect(out[3].period).toBe('Jun 2026'); // gasto normal intacto
  });
});

describe('reassignExpensePeriods (re-bucketeo al cambiar períodos)', () => {
  it('reubica un gasto "Sin período" cuando aparece un período que cubre su fecha (BUG reportado)', () => {
    // Escenario del usuario: cargó un gasto con fecha posterior al último período
    // → quedó "Sin período". Luego define un período (Jul) que cubre esa fecha.
    const orphan = exp({ id: 'orphan', date: '2026-07-15', period: 'Sin período', fromPlan: false });
    const out = reassignExpensePeriods([orphan], PERIODS, []); // PERIODS incluye Jul 2026
    expect(out[0].period).toBe('Jul 2026');
  });
  it('si la fecha sigue sin caer en ningún período, queda "Sin período"', () => {
    const orphan = exp({ id: 'o2', date: '2027-12-01', period: 'Sin período' });
    expect(reassignExpensePeriods([orphan], PERIODS, [])[0].period).toBe('Sin período');
  });
  it('corrige un gasto mal asignado a otro período según su fecha', () => {
    const mal = exp({ id: 'e3', date: '2026-05-10', period: 'Jun 2026' });
    expect(reassignExpensePeriods([mal], PERIODS, [])[0].period).toBe('May 2026');
  });
  it('las cuotas de plan se reasignan por posición (no por fecha)', () => {
    const insts = generatePlanExpenses(plan(), PERIODS);
    const out = reassignExpensePeriods(insts, PERIODS, [plan()]);
    expect(out.map(i => i.period)).toEqual(['May 2026', 'Jun 2026', 'Jul 2026']);
  });
});

// ── Sanitización ──────────────────────────────────────────────────────────────
describe('sanitize', () => {
  it('completa valores por defecto ante datos incompletos', () => {
    const s = sanitize({ id: 'x' }, DEFAULT_CATS);
    expect(s.amount).toBe(0);
    expect(s.currency).toBe('ARS');
    expect(s.responsible).toBe('Ambos');
    expect(s.period).toBe('Sin período');
    expect(s.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
  it('recorta fechas con hora a YYYY-MM-DD', () => {
    const s = sanitize(exp({ date: '2026-06-01T15:30:00' }), DEFAULT_CATS);
    expect(s.date).toBe('2026-06-01');
  });
  it('migra el valor legacy Edinson a Javi', () => {
    const s = sanitize(exp({ paidBy: 'Edinson' as never }), DEFAULT_CATS);
    expect(s.paidBy).toBe('Javi');
  });
  it('responsable inválido cae a Ambos', () => {
    const s = sanitize(exp({ responsible: 'Nadie' as never }), DEFAULT_CATS);
    expect(s.responsible).toBe('Ambos');
  });
  it('normaliza la categoría contra la lista', () => {
    const s = sanitize(exp({ category: 'hogar' }), DEFAULT_CATS);
    expect(s.category).toBe('🏠 Hogar');
  });
  it('convierte montos string a número', () => {
    const s = sanitize(exp({ amount: '1500.50' as never }), DEFAULT_CATS);
    expect(s.amount).toBe(1500.5);
  });
});

// ── mergeOptions (medios de pago / bancos editables) ──────────────────────────
describe('mergeOptions', () => {
  it('une base y personalizadas en orden alfabético', () => {
    expect(mergeOptions(['Visa', 'AMEX'], ['Naranja X'])).toEqual(['AMEX', 'Naranja X', 'Visa']);
  });

  it('deduplica si el usuario agrega una que ya existe', () => {
    expect(mergeOptions(['Visa', 'AMEX'], ['Visa'])).toEqual(['AMEX', 'Visa']);
  });

  it('incluye el valor actual aunque no esté en ninguna lista', () => {
    // Gasto viejo con 'Efectivo': debe seguir seleccionable para no cambiar solo.
    expect(mergeOptions(['Visa'], [], 'Efectivo')).toEqual(['Efectivo', 'Visa']);
  });

  it('no duplica el valor actual si ya está en la lista', () => {
    expect(mergeOptions(['Visa', 'AMEX'], [], 'Visa')).toEqual(['AMEX', 'Visa']);
  });

  it('ordena ignorando acentos y mayúsculas (español)', () => {
    expect(mergeOptions(['Ñandú', 'Itaú', 'ábaco'], [])).toEqual(['ábaco', 'Itaú', 'Ñandú']);
  });

  it('descarta vacíos y recorta espacios', () => {
    expect(mergeOptions(['Visa', '', '  '], ['  Modo  '])).toEqual(['Modo', 'Visa']);
  });

  it('sin current devuelve solo base + custom', () => {
    expect(mergeOptions(['Visa'], [], undefined)).toEqual(['Visa']);
    expect(mergeOptions(['Visa'], [], '')).toEqual(['Visa']);
  });
});

// ── Migración de tarjetas viejas ──────────────────────────────────────────────
describe('LEGACY_PAY_METHOD_MAP', () => {
  it('todo destino existe en la lista actual de medios de pago', () => {
    Object.values(LEGACY_PAY_METHOD_MAP).forEach(v => {
      expect(PAY_METHODS).toContain(v);
    });
  });

  it('unifica las tarjetas sin distinguir titular', () => {
    expect(LEGACY_PAY_METHOD_MAP['TC Visa Laura']).toBe('Visa');
    expect(LEGACY_PAY_METHOD_MAP['TC Visa Javi']).toBe('Visa');
    expect(LEGACY_PAY_METHOD_MAP['TC Visa Extensión']).toBe('Visa');
    expect(LEGACY_PAY_METHOD_MAP['TC Master Card Laura']).toBe('Master Card');
    expect(LEGACY_PAY_METHOD_MAP['TC Amex Javi']).toBe('AMEX');
    expect(LEGACY_PAY_METHOD_MAP['TC Amex Laura']).toBe('AMEX');
  });

  it('NO toca Efectivo ni Dinero en Cuenta: no son tarjetas', () => {
    expect(LEGACY_PAY_METHOD_MAP['Efectivo']).toBeUndefined();
    expect(LEGACY_PAY_METHOD_MAP['Dinero en Cuenta']).toBeUndefined();
  });
});

// ── Ítems del ticket → notas del gasto ────────────────────────────────────────
describe('buildItemsNote', () => {
  it('arma el bloque con encabezado y una línea por ítem', () => {
    const note = buildItemsNote([
      { descripcion: 'Coca Cola 1.5L', monto: 1500 },
      { descripcion: 'Pan lactal', monto: 2300 },
    ], 'ARS');
    expect(note.startsWith(ITEMS_NOTE_HEADER)).toBe(true);
    expect(note.split('\n')).toHaveLength(3); // encabezado + 2 ítems
    expect(note).toContain('Coca Cola 1.5L');
    expect(note).toContain('Pan lactal');
  });

  it('formatea el monto según la moneda', () => {
    expect(buildItemsNote([{ descripcion: 'Café', monto: 1500 }], 'USD')).toContain('US$');
    expect(buildItemsNote([{ descripcion: 'Café', monto: 1500 }], 'EUR')).toContain('€');
  });

  it('devuelve string vacío si no hay ítems', () => {
    expect(buildItemsNote(undefined)).toBe('');
    expect(buildItemsNote([])).toBe('');
  });

  it('descarta ítems sin descripción y no deja el bloque huérfano', () => {
    expect(buildItemsNote([{ descripcion: '  ', monto: 100 }])).toBe('');
    const note = buildItemsNote([
      { descripcion: '', monto: 100 },
      { descripcion: 'Yerba', monto: 4000 },
    ]);
    expect(note.split('\n')).toHaveLength(2);
    expect(note).toContain('Yerba');
  });

  it('tolera montos inválidos sin romper (los toma como 0)', () => {
    const note = buildItemsNote([{ descripcion: 'Raro', monto: NaN }], 'ARS');
    expect(note).toContain('Raro');
    expect(note).not.toContain('NaN');
  });
});

// -- Fechas del ciclo en el selector de Inicio --------------------------------
describe('shortDate / periodRange', () => {
  it('shortDate pasa YYYY-MM-DD a dd/mm', () => {
    expect(shortDate('2026-07-15')).toBe('15/07');
    expect(shortDate('2026-01-05')).toBe('05/01');
  });

  it('shortDate tolera fecha con hora', () => {
    expect(shortDate('2026-07-15T10:30:00')).toBe('15/07');
  });

  it('shortDate devuelve vacio ante basura', () => {
    expect(shortDate('')).toBe('');
    expect(shortDate(undefined)).toBe('');
    expect(shortDate('15/07/2026')).toBe('');
  });

  it('periodRange arma el rango del ciclo', () => {
    expect(periodRange({ start: '2026-07-15', end: '2026-08-14' })).toBe('15/07 – 14/08');
  });

  it('periodRange devuelve vacio si falta un extremo o el periodo', () => {
    expect(periodRange(undefined)).toBe('');
    expect(periodRange({ start: '2026-07-15', end: '' })).toBe('');
    expect(periodRange({ start: '', end: '2026-08-14' })).toBe('');
  });
});

// -- Resumen de tarjeta al que va la compra -----------------------------------
describe('nextClosingDate', () => {
  it('compra antes del cierre: entra en el resumen de ese mes', () => {
    expect(nextClosingDate('2026-08-03', 5)).toBe('2026-08-05');
  });

  it('compra el mismo dia del cierre: entra en ese resumen', () => {
    expect(nextClosingDate('2026-08-05', 5)).toBe('2026-08-05');
  });

  it('compra despues del cierre: pasa al resumen siguiente', () => {
    expect(nextClosingDate('2026-08-10', 5)).toBe('2026-09-05');
  });

  it('cruza el fin de anio', () => {
    expect(nextClosingDate('2026-12-20', 5)).toBe('2027-01-05');
  });

  it('cierre 31 en un mes de 30 dias usa el ultimo dia', () => {
    expect(nextClosingDate('2026-04-15', 31)).toBe('2026-04-30');
  });

  it('cierre 30 en febrero usa el ultimo dia del mes', () => {
    expect(nextClosingDate('2026-02-15', 30)).toBe('2026-02-28');
  });

  it('anio bisiesto: febrero llega al 29', () => {
    expect(nextClosingDate('2028-02-15', 30)).toBe('2028-02-29');
  });

  it('compra despues del ultimo dia posible pasa al mes siguiente', () => {
    expect(nextClosingDate('2026-02-28', 31)).toBe('2026-02-28');
    expect(nextClosingDate('2026-03-31', 31)).toBe('2026-03-31');
  });

  it('sin dia de cierre o con fecha invalida devuelve vacio', () => {
    expect(nextClosingDate('2026-08-10', undefined)).toBe('');
    expect(nextClosingDate('2026-08-10', 0)).toBe('');
    expect(nextClosingDate('2026-08-10', 32)).toBe('');
    expect(nextClosingDate('', 5)).toBe('');
    expect(nextClosingDate('10/08/2026', 5)).toBe('');
  });
});

// ── Tarjetas (filtro de Historial) ────────────────────────────────────────────
// Una tarjeta es medio + banco: dos Visa de bancos distintos son dos resúmenes.
describe('cardKey / cardOptions', () => {
  it('combina medio de pago y banco', () => {
    expect(cardKey({ paymentMethod: 'Visa', bank: 'Galicia' })).toBe('Visa · Galicia');
  });
  it('sin banco usa solo el medio de pago', () => {
    expect(cardKey({ paymentMethod: 'Efectivo', bank: '' })).toBe('Efectivo');
  });
  it('sin medio de pago no queda vacío', () => {
    expect(cardKey({ paymentMethod: '', bank: '' })).toBe('Sin medio de pago');
  });
  it('recorta espacios para no duplicar opciones', () => {
    expect(cardKey({ paymentMethod: ' Visa ', bank: 'Galicia ' })).toBe('Visa · Galicia');
  });
  it('la misma marca en dos bancos son dos tarjetas distintas', () => {
    const opts = cardOptions([
      { paymentMethod: 'Visa', bank: 'Galicia' },
      { paymentMethod: 'Visa', bank: 'BBVA' },
      { paymentMethod: 'Visa', bank: 'Galicia' }, // repetida
    ]);
    expect(opts).toEqual(['Visa · BBVA', 'Visa · Galicia']);
  });
  it('solo ofrece combinaciones que aparecen en los gastos, ordenadas', () => {
    const opts = cardOptions([
      { paymentMethod: 'Visa', bank: 'Galicia' },
      { paymentMethod: 'AMEX', bank: 'BBVA' },
    ]);
    expect(opts).toEqual(['AMEX · BBVA', 'Visa · Galicia']);
  });
});

// ── "Compartidos / Solo tuyo" ─────────────────────────────────────────────────
// La función que decide cuánto de cada gasto es tuyo. Si falla, todos los
// números del modo "Solo tuyo" quedan mal: por eso se cubren todos los casos.
describe('myShare', () => {
  const both = (strategy: any, j?: number, l?: number) => ({
    strategy, entries: j == null ? [{ participant: 'Javi' }, { participant: 'Lali' }]
      : [{ participant: 'Javi', value: j }, { participant: 'Lali', value: l }],
  });
  it('privado propio: el monto entero', () => {
    const e = exp({ amount: 30000, visibilidad: 'privado', ownerId: 'u', splitAmong: { strategy: 'iguales', entries: [{ participant: 'Javi' }] } });
    expect(myShare(e, 'Javi')).toBe(30000);
  });
  it('privado ajeno: 0 (nunca se cuenta como propio)', () => {
    const e = exp({ amount: 30000, visibilidad: 'privado', ownerId: 'u', paidBy: 'Lali', splitAmong: { strategy: 'iguales', entries: [{ participant: 'Lali' }] } });
    expect(myShare(e, 'Javi')).toBe(0);
  });
  it('compartido 50/50', () => {
    expect(myShare(exp({ amount: 100000, splitAmong: both('iguales') }), 'Javi')).toBe(50000);
  });
  it('porcentajes 60/40', () => {
    const e = exp({ amount: 400000, splitAmong: both('porcentajes', 60, 40) });
    expect(myShare(e, 'Javi')).toBe(240000);
    expect(myShare(e, 'Lali')).toBe(160000);
  });
  it('montos exactos', () => {
    expect(myShare(exp({ amount: 1000, splitAmong: both('montos', 700, 300) }), 'Lali')).toBe(300);
  });
  it('con un tercero: un tercio cada uno', () => {
    const e = exp({ amount: 90000, splitAmong: { strategy: 'iguales', entries: [{ participant: 'Javi' }, { participant: 'Lali' }, { participant: 'Caro' }] } });
    expect(myShare(e, 'Javi')).toBe(30000);
  });
  it('compartido donde no participo: 0', () => {
    expect(myShare(exp({ amount: 20000, paidBy: 'Lali', splitAmong: { strategy: 'iguales', entries: [{ participant: 'Lali' }] } }), 'Javi')).toBe(0);
  });
  it('gasto viejo sin splitAmong: usa los montos legacy', () => {
    expect(myShare(exp({ amount: 100, javiAmount: 70, laliAmount: 30, splitAmong: undefined }), 'Javi')).toBe(70);
  });
});

describe('scopeExpenses', () => {
  const list = [
    exp({ id: 'a', amount: 100000,
          splitAmong: { strategy: 'iguales', entries: [{ participant: 'Javi' }, { participant: 'Lali' }] } }), // 50/50 → 50.000
    exp({ id: 'b', amount: 20000, paidBy: 'Lali', javiAmount: 0, laliAmount: 20000,
          splitAmong: { strategy: 'iguales', entries: [{ participant: 'Lali' }] } }), // no participo
    exp({ id: 'c', amount: 30000, visibilidad: 'privado', ownerId: 'u',
          splitAmong: { strategy: 'iguales', entries: [{ participant: 'Javi' }] } }),  // privado mío
  ];
  it('"Compartidos" devuelve la lista intacta (misma referencia)', () => {
    expect(scopeExpenses(list, 'shared', 'Javi')).toBe(list);
  });
  it('"Solo tuyo": excluye donde mi parte es 0 y el monto pasa a ser mi parte', () => {
    const s = scopeExpenses(list, 'mine', 'Javi');
    expect(s.map(e => e.id)).toEqual(['a', 'c']);
    expect(s.map(e => e.amount)).toEqual([50000, 30000]);
  });
  it('la suma coincide con la suma de myShare (el titular y la lista dan lo mismo)', () => {
    const total = scopeExpenses(list, 'mine', 'Javi').reduce((t, e) => t + e.amount, 0);
    expect(total).toBe(list.reduce((t, e) => t + myShare(e, 'Javi'), 0));
  });
  it('guarda el total real y el original, y originalOf lo recupera intacto', () => {
    const [a] = scopeExpenses(list, 'mine', 'Javi');
    expect(a._fullAmount).toBe(100000);
    expect(originalOf(a)).toBe(list[0]);
    expect(originalOf(a).amount).toBe(100000);
  });
  it('la copia tiene un reparto coherente con su monto (100% mío)', () => {
    const [a] = scopeExpenses(list, 'mine', 'Javi');
    expect(a.splitAmong).toEqual({ strategy: 'iguales', entries: [{ participant: 'Javi' }] });
    expect(a.javiAmount).toBe(50000);
    expect(a.laliAmount).toBe(0);
  });
  it('originalOf de un gasto común devuelve el mismo', () => {
    expect(originalOf(list[0])).toBe(list[0]);
  });
  it('sin usuario no transforma', () => {
    expect(scopeExpenses(list, 'mine', null)).toBe(list);
  });
});

// ── Personas nuevas (división de gastos y Configuración) ─────────────────────
describe('validatePersonName', () => {
  const ex = ['Javi', 'Lali', 'Caro'];
  it('acepta un nombre nuevo y normaliza espacios', () => {
    expect(validatePersonName('  Martín   Pérez ', ex)).toEqual({ ok: true, name: 'Martín Pérez' });
  });
  it('rechaza vacío', () => {
    expect(validatePersonName('   ', ex).ok).toBe(false);
  });
  it('rechaza duplicados sin distinguir mayúsculas ni tildes', () => {
    expect(validatePersonName('caro', ex).ok).toBe(false);
    expect(validatePersonName('Cáro', ex).ok).toBe(false);
    expect(validatePersonName('LALI', ex).ok).toBe(false);
  });
  it('rechaza más de 30 caracteres', () => {
    expect(validatePersonName('x'.repeat(31), ex).ok).toBe(false);
  });
});
describe('validatePersonName · mensaje', () => {
  it('nombra a la persona que ya existe, tal como está guardada', () => {
    const r = validatePersonName('martin', ['Javi', 'Lali', 'Martín']);
    expect(r).toEqual({ ok: false, error: 'Martín ya está en la lista.' });
  });
});

// ── División de los planes en cuotas (bug: todo se guardaba 50/50) ────────────
// Hasta este arreglo, buildPlan ignoraba la división elegida en el modal y
// repartía según el campo viejo "responsible" (siempre 'Ambos') → 50/50.
describe('planes en cuotas · respetan la división elegida', () => {
  const PER = [{ name: 'May 2026', start: '2026-04-24', end: '2026-05-23' }];
  const form = (splitAmong: any, extra: any = {}) => exp({
    amount: 900000, paidBy: 'Lali', responsible: 'Ambos', splitAmong, ...extra,
  });
  const cuotas = (f: any, n = 9) => generatePlanExpenses(buildPlan('p1', f, n, 0, 'May 2026'), PER);
  const sumOf = (cs: any[], who: string) => cs.reduce((s, c) => s + (resolveSplit(c.amount, c.splitAmong)[who] || 0), 0);

  it('caso Laura: pagó Lali, responsable solo Javi → cada cuota 100% Javi', () => {
    const f = form({ strategy: 'iguales', entries: [{ participant: 'Javi' }] });
    const plan = buildPlan('p1', f, 9, 0, 'May 2026');
    expect(resolveSplit(plan.installmentAmount, plan.splitAmong!)).toEqual({ Javi: 100000 });
    expect(plan.responsible).toBe('Javi');
    expect(plan.javiAmount).toBe(100000);
    expect(plan.laliAmount).toBe(0);
    const cs = cuotas(f);
    expect(cs.every(c => resolveSplit(c.amount, c.splitAmong!)['Javi'] === c.amount)).toBe(true);
    expect(sumOf(cs, 'Javi')).toBe(900000);
  });

  it('porcentajes 70/30 se mantienen en todas las cuotas y suman el total exacto', () => {
    const cs = cuotas(form({ strategy: 'porcentajes', entries: [{ participant: 'Javi', value: 70 }, { participant: 'Lali', value: 30 }] }));
    expect(sumOf(cs, 'Javi')).toBe(630000);
    expect(sumOf(cs, 'Lali')).toBe(270000);
  });

  it('montos exactos se cargan sobre el TOTAL y se reparten proporcional por cuota', () => {
    // 600.000 / 300.000 sobre 900.000 → 2/3 y 1/3 en cada cuota
    const cs = cuotas(form({ strategy: 'montos', entries: [{ participant: 'Javi', value: 600000 }, { participant: 'Lali', value: 300000 }] }));
    expect(round2(sumOf(cs, 'Javi'))).toBe(600000);
    expect(round2(sumOf(cs, 'Lali'))).toBe(300000);
  });

  it('con un tercero: el tercero no se pierde (antes quedaba Javi/Lali 50/50)', () => {
    const cs = cuotas(form({ strategy: 'iguales', entries: [{ participant: 'Javi' }, { participant: 'Lali' }, { participant: 'Caro' }] }));
    expect(round2(sumOf(cs, 'Caro'))).toBe(300000);
    expect(round2(sumOf(cs, 'Javi'))).toBe(300000);
  });

  it('total que no divide exacto: la última cuota absorbe el redondeo y cada cuota cierra', () => {
    const f = exp({ amount: 1000, paidBy: 'Javi', splitAmong: { strategy: 'porcentajes', entries: [{ participant: 'Javi', value: 70 }, { participant: 'Lali', value: 30 }] } });
    const cs = generatePlanExpenses(buildPlan('p2', f, 3, 0, 'May 2026'), PER);
    expect(cs.reduce((s, c) => s + c.amount, 0)).toBe(1000);
    for (const c of cs) {
      const r = resolveSplit(c.amount, c.splitAmong!);
      expect(round2((r['Javi'] || 0) + (r['Lali'] || 0))).toBe(c.amount);
    }
  });

  it('sin división cargada usa el respaldo "responsible" (formularios viejos)', () => {
    const plan = buildPlan('p3', exp({ amount: 900, responsible: 'Lali', splitAmong: undefined }), 3, 0, 'May 2026');
    expect(resolveSplit(plan.installmentAmount, plan.splitAmong!)).toEqual({ Lali: 300 });
  });

  it('un plan viejo guardado bien (sin splitAmong, montos legacy 100% Javi) no cambia al regenerar', () => {
    const viejo = { id: 'pv', description: 'x', totalAmount: 300, installmentAmount: 100, numInstallments: 3, paidInstallments: 0,
      startPeriod: 'May 2026', startDate: '2026-05-10', currency: 'ARS', paidBy: 'Lali', responsible: 'Javi',
      paymentMethod: '', bank: '', category: '', javiAmount: 100, laliAmount: 0, createdAt: '2026-03-01' } as Plan;
    const cs = generatePlanExpenses(viejo, PER);
    expect(cs.every(c => resolveSplit(c.amount, c.splitAmong!)['Javi'] === c.amount)).toBe(true);
  });

  it('todo plan guardado con el código arreglado queda marcado como revisado', () => {
    expect(buildPlan('p4', form({ strategy: 'iguales', entries: [{ participant: 'Javi' }, { participant: 'Lali' }] }), 9, 0, 'May 2026').splitReviewed).toBe(true);
  });
});

describe('proportionalSplit', () => {
  it('deja igual iguales / porcentajes / partes', () => {
    const s = { strategy: 'shares' as const, entries: [{ participant: 'Javi', value: 2 }, { participant: 'Lali', value: 1 }] };
    expect(proportionalSplit(s)).toBe(s);
  });
  it('convierte montos a partes y descarta a quien tiene 0', () => {
    expect(proportionalSplit({ strategy: 'montos', entries: [{ participant: 'Javi', value: 100 }, { participant: 'Lali', value: 0 }] }))
      .toEqual({ strategy: 'shares', entries: [{ participant: 'Javi', value: 1 }] });
  });
  it('simplifica la proporción exacta (600.000 / 300.000 → 2 / 1)', () => {
    expect(proportionalSplit({ strategy: 'montos', entries: [{ participant: 'Javi', value: 600000 }, { participant: 'Lali', value: 300000 }] }))
      .toEqual({ strategy: 'shares', entries: [{ participant: 'Javi', value: 2 }, { participant: 'Lali', value: 1 }] });
  });
  it('sin montos cargados cae a partes iguales', () => {
    expect(proportionalSplit({ strategy: 'montos', entries: [{ participant: 'Javi', value: 0 }, { participant: 'Lali', value: 0 }] }).strategy)
      .toBe('iguales');
  });
});

describe('planNeedsSplitReview · planes guardados con el bug', () => {
  const base = { id: 'p', description: 'x', totalAmount: 900, installmentAmount: 100, numInstallments: 9, paidInstallments: 0,
    startPeriod: 'May 2026', startDate: '2026-06-01', currency: 'ARS', paidBy: 'Lali', responsible: 'Ambos',
    paymentMethod: '', bank: '', category: '', javiAmount: 50, laliAmount: 50, visibilidad: 'compartido' } as Plan;
  it('marca un plan compartido 50/50 creado desde el 24/05/2026', () => {
    expect(planNeedsSplitReview({ ...base, createdAt: '2026-06-15T10:00:00.000Z' })).toBe(true);
  });
  it('no marca planes anteriores al bug', () => {
    expect(planNeedsSplitReview({ ...base, createdAt: '2026-05-10T10:00:00.000Z' })).toBe(false);
  });
  it('no marca si ya fue revisado o guardado con el arreglo', () => {
    expect(planNeedsSplitReview({ ...base, createdAt: '2026-06-15', splitReviewed: true })).toBe(false);
  });
  it('no marca privados ni repartos que no son 50/50', () => {
    expect(planNeedsSplitReview({ ...base, createdAt: '2026-06-15', visibilidad: 'privado' })).toBe(false);
    expect(planNeedsSplitReview({ ...base, createdAt: '2026-06-15', javiAmount: 100, laliAmount: 0 })).toBe(false);
  });
});
