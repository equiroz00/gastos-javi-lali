// ── components/Dashboard.tsx ──────────────────────────────────────────────────
import React, { useState, useEffect } from 'react';
import { ChevronDown, ArrowRightLeft, Calendar, CreditCard, Check, Trash2, Pencil, Users, Lock, Layers, AlertTriangle } from 'lucide-react';
import { C, F, V, MONO, PENDING_PER, SP, FS, PALETTE } from '../constants';
import { fmt, fmtS, safeN, computeBalances, simplifyDebts, expenseResolved, sortByDate, getWeekStart, pctChange, lastPayment, periodRange, shortDate, myShare, originalOf, catLb, planNeedsSplitReview } from '../lib/helpers';
import { useScope, useScopedExpenses } from '../lib/useScope';
import { useIsDesktop } from '../lib/useIsDesktop';
import useAppStore from '../store/useAppStore';
import { useExpenses, usePayments, usePlans, useSettings } from '../lib/queries';
import { Card, DonutRing, MetricStrip, bandColors, BentoGrid, BentoCell, Metric, useGridSize, CatIcon } from './ui';
import ExpenseList from './ExpenseList';
import type { Expense, Payment, Period, Currency, Plan } from '../types';

// ── Moneda primaria de un conjunto de gastos (la de mayor total) ────────────────
function primaryCurrency(exps: Expense[]): Currency {
  const byCur: Record<string, number> = {};
  exps.forEach(e => { const c = e.currency || 'ARS'; byCur[c] = (byCur[c] || 0) + safeN(e.amount); });
  const curs = Object.keys(byCur).sort((a, b) => byCur[b] - byCur[a]);
  return curs[0] || 'ARS';
}

// Fracción de un plan que es de `user` (1 si no hay usuario = "Compartidos").
// El plan se evalúa como un gasto de una cuota: misma lógica exacta que myShare.
function planFrac(plan: Plan, user?: string | null): number {
  if (!user) return 1;
  const inst = safeN(plan.installmentAmount);
  if (inst <= 0) return 0;
  const share = myShare({ amount: inst, visibilidad: plan.visibilidad, splitAmong: plan.splitAmong, paidBy: plan.paidBy, javiAmount: plan.javiAmount, laliAmount: plan.laliAmount } as Expense, user);
  return share / inst;
}

// ── ActivePlans ────────────────────────────────────────────────────────────────
// mineFor: en "Solo tuyo", solo los planes donde esa persona tiene parte, y
// los montos mostrados son su parte (la misma regla que myShare para gastos).
function ActivePlans({ mineFor }: { mineFor?: string | null } = {}) {
  const allPlans   = usePlans();
  const expenses   = useExpenses();
  const cancelPlan = useAppStore(s => s.handleCancelPlan);
  const editPlan   = useAppStore(s => s.setEditingPlan);
  const markReviewed = useAppStore(s => s.markPlanSplitReviewed);
  const [search, setSearch] = useState('');
  const fracOf = (plan: Plan) => planFrac(plan, mineFor);
  // Los que hay que revisar van arriba: si quedan al fondo de la lista con
  // scroll, nadie los ve.
  const plans = (mineFor ? allPlans.filter(p => fracOf(p) > 0) : allPlans)
    .slice().sort((a, b) => Number(planNeedsSplitReview(b)) - Number(planNeedsSplitReview(a)));
  if (!plans.length) return null;
  const toReview = plans.filter(planNeedsSplitReview).length;
  const filtered = search.trim() === '' ? plans : plans.filter(p => p.description.toLowerCase().indexOf(search.toLowerCase()) >= 0);
  return (
    <div>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'0.5rem' }}>
        <h2 style={{ display:'flex', alignItems:'center', gap:'0.4rem', fontWeight:800, color:C.navy, fontSize:'0.88rem', margin:0 }}>
          <CreditCard size={16} strokeWidth={2.2} color={C.accent} />Cuotas activas
        </h2>
        <span style={{ fontSize:'0.68rem', color:C.textMuted }}>
          {toReview > 0 && <span style={{ color:C.warn, fontWeight:700 }}>{toReview} a revisar · </span>}
          {plans.length} plan{plans.length !== 1 ? 'es' : ''}
        </span>
      </div>
      {plans.length >= 3 && (
        <input
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Buscar cuota..."
          style={{ width:'100%', border:'1px solid '+C.border, borderRadius:'0.75rem', padding:'0.5rem 0.75rem', fontSize:'0.82rem', outline:'none', fontFamily:F, color:C.navy, background:C.surface, boxSizing:'border-box', marginBottom:'0.6rem' }}
        />
      )}
      <div style={{ display:'flex', flexDirection:'column', gap:'0.5rem', maxHeight:plans.length >= 3 ? '280px' : undefined, overflowY:plans.length >= 3 ? 'auto' : undefined }}>
        {filtered.map(plan => {
          const planExps = expenses.filter(e => e.planId === plan.id);
          const pending  = planExps.filter(e => e.period === PENDING_PER).length;
          const assigned = plan.numInstallments - pending;
          const pct      = Math.round(assigned / plan.numInstallments * 100);
          return (
            <Card key={plan.id} style={{ padding:'0.85rem', flexShrink:0 }}>
              <div style={{ display:'flex', justifyContent:'space-between', alignItems:'flex-start', marginBottom:'0.4rem' }}>
                <div style={{ flex:1, minWidth:0 }}>
                  <div style={{ fontWeight:800, color:C.navy, fontSize:'0.88rem', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{plan.description}</div>
                  <div style={{ fontSize:'0.7rem', color:C.textMuted, marginTop:'0.1rem' }}>
                    {mineFor
                      ? <>Tu parte: {fmt(Math.round(plan.installmentAmount * fracOf(plan)), plan.currency)}/mes · de {fmt(plan.totalAmount, plan.currency)}</>
                      : <>{fmt(plan.installmentAmount, plan.currency)}/mes · Total: {fmt(plan.totalAmount, plan.currency)}</>}
                  </div>
                </div>
                <div style={{ textAlign:'right', flexShrink:0, marginLeft:'0.5rem' }}>
                  <div style={{ fontWeight:800, color:C.accent, fontSize:'0.82rem' }}>{assigned}/{plan.numInstallments}</div>
                  <div style={{ fontSize:'0.65rem', color:C.textMuted }}>cuotas</div>
                </div>
              </div>
              {planNeedsSplitReview(plan) && (
                <div style={{ border:'1px solid '+C.warn, borderRadius:'0.6rem', padding:'0.5rem 0.6rem', marginBottom:'0.5rem' }}>
                  <div style={{ display:'flex', alignItems:'flex-start', gap:'0.35rem', fontSize:'0.72rem', color:C.navy, lineHeight:1.35 }}>
                    <AlertTriangle size={14} strokeWidth={2.2} color={C.warn} style={{ flexShrink:0, marginTop:'0.05rem' }} />
                    <span>
                      <b>Revisá la división.</b> Figura 50/50, pero puede haberse guardado así por un error ya corregido.
                      Si no era 50/50, editalo y se corrigen todas las cuotas.
                    </span>
                  </div>
                  <div style={{ display:'flex', gap:'0.35rem', marginTop:'0.45rem', justifyContent:'flex-end', flexWrap:'wrap' }}>
                    <button onClick={() => editPlan(plan)} style={{ display:'flex', alignItems:'center', gap:'0.2rem', background:C.accent, border:'1px solid '+C.accent, borderRadius:'0.5rem', padding:'0.25rem 0.6rem', fontSize:'0.68rem', color:C.white, cursor:'pointer', fontFamily:F, fontWeight:700 }}>
                      <Pencil size={11} strokeWidth={2.2} />Editar división
                    </button>
                    <button onClick={() => markReviewed(plan.id)} style={{ display:'flex', alignItems:'center', gap:'0.2rem', background:'transparent', border:'1px solid '+C.border, borderRadius:'0.5rem', padding:'0.25rem 0.6rem', fontSize:'0.68rem', color:C.navy, cursor:'pointer', fontFamily:F, fontWeight:700 }}>
                      <Check size={11} strokeWidth={2.2} />50/50 está bien
                    </button>
                  </div>
                </div>
              )}
              <div style={{ background:C.beige, borderRadius:'999px', height:'6px', overflow:'hidden', marginBottom:'0.4rem' }}>
                <div style={{ width:pct + '%', height:'100%', background:C.gradMain, borderRadius:'999px', transition:'width 0.4s' }} />
              </div>
              <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center' }}>
                {pending > 0
                  ? <div style={{ fontSize:'0.68rem', color:C.warn, fontWeight:600 }}>⚠ {pending} cuota{pending > 1 ? 's' : ''} sin período</div>
                  : <div style={{ fontSize:'0.68rem', color:C.ok, fontWeight:600 }}>✓ Todas asignadas</div>}
                <div style={{ display:'flex', gap:'0.35rem', flexShrink:0 }}>
                  <button onClick={() => editPlan(plan)} style={{ display:'flex', alignItems:'center', gap:'0.2rem', background:'transparent', border:'1px solid '+C.border, borderRadius:'0.5rem', padding:'0.2rem 0.5rem', fontSize:'0.65rem', color:C.navy, cursor:'pointer', fontFamily:F, fontWeight:700 }}>
                    <Pencil size={11} strokeWidth={2.2} />Editar
                  </button>
                  {/* Antes decía "Cancelar" (se leía como "descartar", no como
                      "eliminar") y borraba el plan entero SIN confirmar. */}
                  <button
                    onClick={() => {
                      const n = plan.numInstallments;
                      if (window.confirm(`¿Borrar el plan "${plan.description}" y sus ${n} cuota${n !== 1 ? 's' : ''}?\n\nEsta acción no se puede deshacer.`)) cancelPlan(plan.id);
                    }}
                    style={{ display:'flex', alignItems:'center', gap:'0.2rem', background:'transparent', border:'1px solid '+C.border, borderRadius:'0.5rem', padding:'0.2rem 0.5rem', fontSize:'0.65rem', color:C.danger, cursor:'pointer', fontFamily:F, fontWeight:700 }}
                  >
                    <Trash2 size={11} strokeWidth={2.2} />Borrar
                  </button>
                </div>
              </div>
            </Card>
          );
        })}
        {filtered.length === 0 && (
          <div style={{ textAlign:'center', fontSize:'0.8rem', color:C.textMuted, padding:'1rem' }}>No se encontraron cuotas</div>
        )}
      </div>
    </div>
  );
}

// ── ¿Quién pagó más? — movida desde Stats al Inicio ─────────────────────────────
// Calcula sobre los gastos del período en la moneda primaria.
function WhoPaidMore({ periodExps, cur }: { periodExps: Expense[]; cur: Currency }) {
  // Solo gastos compartidos: los privados no entran en la comparación entre los dos.
  const curExps  = periodExps.filter(e => (e.currency || 'ARS') === cur && e.visibilidad !== 'privado');
  const total    = curExps.reduce((s, e) => s + safeN(e.amount), 0);
  const javiPaid = curExps.filter(e => e.paidBy === 'Javi').reduce((s, e) => s + safeN(e.amount), 0);
  const laliPaid = curExps.filter(e => e.paidBy === 'Lali').reduce((s, e) => s + safeN(e.amount), 0);
  const javiResp = curExps.reduce((s, e) => s + safeN(expenseResolved(e)['Javi']), 0);
  const laliResp = curExps.reduce((s, e) => s + safeN(expenseResolved(e)['Lali']), 0);

  const javiPct = total > 0 ? Math.round(javiPaid / total * 100) : 0;
  const laliPct = total > 0 ? 100 - javiPct : 0;
  const leaderJavi = javiPaid >= laliPaid;
  const ringSegments = total > 0
    ? [{ value: javiPaid, color: C.navy }, { value: laliPaid, color: C.accent }]
    : [{ value: 1, color: C.border }];

  // Fila por persona: punto de color · nombre · monto pagado · porcentaje.
  const personRow = (name: 'Javi' | 'Lali', color: string, paid: number, pct: number, resp: number) => (
    <div style={{ display:'flex', alignItems:'center', gap:'0.5rem' }}>
      <span style={{ width:'9px', height:'9px', borderRadius:'50%', background:color, flexShrink:0 }} />
      <div style={{ flex:1, minWidth:0 }}>
        <div style={{ fontSize:'0.78rem', fontWeight:700, color:C.navy }}>{name}</div>
        <div style={{ fontSize:'0.62rem', color:C.textMuted }}>Resp. {fmtS(resp, cur)}</div>
      </div>
      <div style={{ textAlign:'right', flexShrink:0 }}>
        <div style={{ fontWeight:800, color:C.navy, fontSize:'0.82rem', fontFamily:MONO }}>{fmtS(paid, cur)}</div>
        <div style={{ fontSize:'0.62rem', color:C.textMuted }}>{pct}%</div>
      </div>
    </div>
  );

  return (
    <Card>
      <h3 style={{ display:'flex', alignItems:'center', gap:'0.4rem', fontWeight:800, color:C.navy, margin:'0 0 0.85rem', fontSize:'0.9rem' }}>
        <CreditCard size={15} strokeWidth={2.2} color={C.accent} />¿Quién pagó más?
      </h3>
      <div style={{ display:'flex', alignItems:'center', gap:'1rem' }}>
        <DonutRing size={94} thickness={14} segments={ringSegments}>
          <div style={{ fontWeight:800, fontSize:'1rem', color:leaderJavi ? C.navy : C.accent, fontFamily:MONO }}>{total > 0 ? (leaderJavi ? javiPct : laliPct) : 0}%</div>
          <div style={{ fontSize:'0.56rem', color:C.textMuted, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.04em' }}>{leaderJavi ? 'Javi' : 'Lali'}</div>
        </DonutRing>
        <div style={{ flex:1, display:'flex', flexDirection:'column', gap:'0.55rem' }}>
          {personRow('Javi', C.navy, javiPaid, javiPct, javiResp)}
          <div style={{ height:'1px', background:C.border }} />
          {personRow('Lali', C.accent, laliPaid, laliPct, laliResp)}
        </div>
      </div>
    </Card>
  );
}

// ── Último pago — movida desde Stats al Inicio ──────────────────────────────────
function LastPaymentCard({ payments, cur }: { payments: Payment[]; cur: Currency }) {
  const lp = lastPayment(payments, cur);
  if (!lp) {
    return (
      <Card style={{ display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', textAlign:'center', gap:'0.4rem', minHeight:'110px', color:C.textMuted }}>
        <ArrowRightLeft size={20} strokeWidth={2} color={C.textMuted} />
        <span style={{ fontSize:'0.8rem', fontWeight:700 }}>Sin pagos registrados</span>
      </Card>
    );
  }
  return (
    <Card style={{ background:'linear-gradient(135deg,#2d9e7f,#1db88c)' }}>
      <div style={{ fontSize:'0.65rem', color:'rgba(255,255,255,0.75)', fontWeight:800, textTransform:'uppercase', letterSpacing:'0.05em' }}>Último pago</div>
      <div style={{ fontWeight:900, color:C.white, fontSize:'1.3rem', marginTop:'0.2rem', fontFamily:MONO }}>{fmt(safeN(lp.amount), lp.currency || 'ARS')}</div>
      <div style={{ fontSize:'0.72rem', color:'rgba(255,255,255,0.85)', marginTop:'0.15rem' }}>{lp.from} → {lp.to}</div>
      <div style={{ fontSize:'0.68rem', color:'rgba(255,255,255,0.65)' }}>{lp.date}</div>
    </Card>
  );
}

// ── "Solo tuyo": banda "Gastaste vos" ─────────────────────────────────────────
// Reemplaza al saldo (que es por definición compartido). Recibe gastos YA
// adaptados (scopeExpenses): cada monto es tu parte, así que solo suma.
function MineHeader({ periods, selPeriod, setSelPeriod, periodExps, prevTotal, cur }: {
  periods: Period[]; selPeriod: string; setSelPeriod: (p: string) => void;
  periodExps: Expense[]; prevTotal: number | null; cur: Currency;
}) {
  const band = V.heroBand;
  const B    = bandColors();
  const ink  = band ? B.on  : C.navy;
  const dim  = band ? B.dim : C.textMuted;
  const curExps   = periodExps.filter(e => (e.currency || 'ARS') === cur);
  const total     = curExps.reduce((s, e) => s + safeN(e.amount), 0);
  const privados  = curExps.filter(e => originalOf(e).visibilidad === 'privado').reduce((s, e) => s + safeN(e.amount), 0);
  const compartido = total - privados;
  const delta = prevTotal != null ? pctChange(total, prevTotal) : null;
  const selRange = periodRange(periods.find(p => p.name === selPeriod));

  const bar = (label: string, Icon: typeof Users, value: number, color: string) => {
    const pct = total > 0 ? Math.round(value / total * 100) : 0;
    return (
      <div style={{ marginTop:'0.65rem' }}>
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', fontSize:'0.75rem', color:ink }}>
          <span style={{ display:'flex', alignItems:'center', gap:'0.35rem' }}><Icon size={13} strokeWidth={2.2} />{label}</span>
          <span style={{ fontFamily:MONO, fontWeight:700 }}>{fmtS(value, cur)}</span>
        </div>
        <div style={{ height:'6px', borderRadius:'999px', background: band ? B.on + '2E' : C.beige, marginTop:'0.3rem', overflow:'hidden' }}>
          <span style={{ display:'block', width:pct + '%', height:'100%', background:color }} />
        </div>
      </div>
    );
  };

  return (
    <Card style={ band
      ? { padding:'1.35rem 1.25rem 1.2rem', background:B.bg, border:'none', borderRadius:0, color:B.on }
      : { padding:'1rem 1.1rem', background:C.accent + '14' } }>
      <div style={{ display:'inline-flex', flexDirection:'column', alignItems:'flex-start', marginBottom:'0.85rem' }}>
        <div style={{ position:'relative', display:'inline-flex', alignItems:'center' }}>
          <select
            value={selPeriod}
            onChange={e => setSelPeriod(e.target.value)}
            style={{ appearance:'none', WebkitAppearance:'none', border:'1px solid '+C.border, borderRadius:'999px', padding:'0.3rem 1.7rem 0.3rem 0.8rem', fontSize:'0.78rem', fontWeight:700, color:C.navy, background:C.bg, outline:'none', cursor:'pointer', fontFamily:F } as React.CSSProperties}
          >
            <option value="Todos">Todos los períodos</option>
            {periods.slice().reverse().map(p => <option key={p.name} value={p.name}>{p.name}</option>)}
          </select>
          <ChevronDown size={14} strokeWidth={2.2} color={C.textMuted} style={{ position:'absolute', right:'0.6rem', pointerEvents:'none' }} />
        </div>
        {selRange && <span style={{ fontSize:'0.64rem', color:dim, marginTop:'0.2rem', paddingLeft:'0.85rem', fontFamily:MONO }}>{selRange}</span>}
      </div>
      <div style={{ fontSize:'0.68rem', color:dim, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.06em' }}>
        Gastaste vos {selPeriod === 'Todos' ? 'en total' : 'este ciclo'}
      </div>
      <div style={{ display:'flex', alignItems:'baseline', gap:'0.6rem', flexWrap:'wrap', marginTop:'0.15rem' }}>
        <div style={{ fontSize:FS.hero, fontWeight:800, color:ink, fontFamily:MONO, letterSpacing:'-0.02em', lineHeight:1.05, overflowWrap:'anywhere' }}>{fmt(total, cur)}</div>
        {delta !== null && (
          // En la banda, una píldora clara: el rojo/verde directo sobre el
          // violeta casi no se leía.
          <span style={{ fontSize:'0.72rem', fontWeight:800, padding:'0.15rem 0.5rem', borderRadius:'999px',
            background: band ? B.on + '26' : (delta > 0 ? C.danger : C.ok) + '1A',
            color: band ? B.on : (delta > 0 ? C.danger : C.ok) }}>
            {delta > 0 ? '▲' : '▼'} {Math.abs(delta)}% vs. ciclo anterior
          </span>
        )}
      </div>
      {bar('Tu parte de lo compartido', Users, compartido, C.accent)}
      {bar('Privados tuyos', Lock, privados, band ? B.on + 'B3' : C.navy)}
    </Card>
  );
}

// "Solo tuyo": en qué se te fue, en el lugar de "¿Quién pagó más?".
function MineCategories({ periodExps, cur }: { periodExps: Expense[]; cur: Currency }) {
  const curExps = periodExps.filter(e => (e.currency || 'ARS') === cur);
  const total = curExps.reduce((s, e) => s + safeN(e.amount), 0);
  const byCat: Record<string, number> = {};
  curExps.forEach(e => { const k = catLb(e.category) || 'Sin categoría'; byCat[k] = (byCat[k] || 0) + safeN(e.amount); });
  const cats = Object.entries(byCat).sort((a, b) => b[1] - a[1]).slice(0, 5);
  return (
    <Card>
      <h3 style={{ display:'flex', alignItems:'center', gap:'0.4rem', fontWeight:800, color:C.navy, margin:'0 0 0.75rem', fontSize:'0.9rem' }}>
        <Layers size={15} strokeWidth={2.2} color={C.accent} />Tus categorías
      </h3>
      {cats.length === 0 ? (
        <p style={{ fontSize:'0.8rem', color:C.textMuted, margin:0 }}>Sin gastos tuyos en este período.</p>
      ) : cats.map(([label, value], i) => {
        const pct = total > 0 ? Math.round(value / total * 100) : 0;
        return (
          <div key={label} style={{ marginBottom: i < cats.length - 1 ? '0.6rem' : 0 }}>
            <div style={{ display:'flex', alignItems:'center', gap:'0.45rem' }}>
              <CatIcon category={label} size={14} color={C.textMuted} />
              <span style={{ flex:1, fontSize:'0.78rem', fontWeight:600, color:C.navy, minWidth:0, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{label}</span>
              <span style={{ fontSize:'0.78rem', fontWeight:700, color:C.navy, fontFamily:MONO }}>{fmtS(value, cur)}</span>
              <span style={{ fontSize:'0.68rem', color:C.textMuted, width:'2.4rem', textAlign:'right' }}>{pct}%</span>
            </div>
            <div style={{ height:'4px', borderRadius:'999px', background:C.beige, marginTop:'0.3rem', overflow:'hidden' }}>
              <span style={{ display:'block', width:pct + '%', height:'100%', background:PALETTE[i % PALETTE.length] }} />
            </div>
          </div>
        );
      })}
    </Card>
  );
}

// ── UnifiedHeader — Balance + Período + Total en un solo bloque ─────────────────
interface UnifiedHeaderProps {
  periods: Period[];
  selPeriod: string;
  setSelPeriod: (p: string) => void;
  periodExps: Expense[];
  payments: Payment[];
  allExpenses: Expense[];
}

interface Transfer { from: string; to: string; amount: number; }
interface BalData {
  noDebt: boolean;
  balances: Record<string, number>;
  transfers: Transfer[];
  payAdj: Payment[]; total: number;
}

function UnifiedHeader({ periods = [], selPeriod, setSelPeriod, periodExps = [], payments: allPayments = [], allExpenses = [] }: UnifiedHeaderProps) {
  const openPaymentModal = useAppStore(s => s.openPaymentModal);
  const deletePayment    = useAppStore(s => s.deletePayment);
  const [expanded, setExpanded] = useState(false);

  const filteredPayments = selPeriod === 'Todos'
    ? allPayments
    : allPayments.filter(p => p.period === selPeriod);

  // Agrupar por moneda
  const byCur: Record<string, { total: number }> = {};
  periodExps.forEach(e => {
    const c = e.currency || 'ARS';
    if (!byCur[c]) byCur[c] = { total: 0 };
    byCur[c].total += safeN(e.amount);
  });
  const curs = Object.keys(byCur).sort((a, b) => byCur[b].total - byCur[a].total);
  const count = periodExps.length;

  // Grafo de deudas: computeBalances ya excluye privados y filtra por moneda.
  const payPeriod = selPeriod === 'Todos' ? undefined : selPeriod;
  const settleBtn = (t: Transfer, c: string, primary?: boolean) => (
    <button onClick={() => openPaymentModal(t.from, t.to, t.amount, c, payPeriod)}
      style={primary
        ? { display:'flex', alignItems:'center', justifyContent:'center', gap:'0.4rem', background:C.accent, border:'none', borderRadius:'0.8rem', padding:'0.55rem 0.9rem', color:C.white, fontWeight:800, fontSize:'0.8rem', cursor:'pointer', fontFamily:F, whiteSpace:'nowrap' }
        : { display:'flex', alignItems:'center', gap:'0.3rem', background:'transparent', border:'1px solid '+line, borderRadius:'0.6rem', padding:'0.35rem 0.6rem', color: band ? ink : C.accent, fontWeight:700, fontSize:'0.72rem', cursor:'pointer', fontFamily:F, whiteSpace:'nowrap' }}>
      <ArrowRightLeft size={13} strokeWidth={2.2} />Registrar
    </button>
  );

  function balData(c: Currency): BalData {
    const balances = computeBalances(periodExps, filteredPayments, c);
    const transfers = simplifyDebts(balances);
    return {
      noDebt: transfers.length === 0,
      balances, transfers,
      payAdj: filteredPayments.filter(p => (p.currency || 'ARS') === c),
      total: byCur[c] ? byCur[c].total : 0,
    };
  }

  // ── Selector de período (chip dropdown) ──────────────────────────────────────
  // Debajo del chip se muestran las fechas del ciclo elegido (dd/mm) para tener
  // a mano de qué días habla el balance. Va como línea aparte y no dentro del
  // <option>: el texto del seleccionado ensancharía el chip en móvil.
  const selRange = periodRange(periods.find(p => p.name === selPeriod));
  // "Estado de cuenta" convierte este bloque en la BANDA de acento con la cifra
  // protagonista (mockup 2a/3a). Sobre navy los tokens de texto habituales no
  // contrastan, así que la banda usa su propio trío ink/dim/line.
  // bandColors() resuelve el fondo por contraste: en el tema Oscuro `navy` es
  // casi blanco y la banda salía blanca en medio de una pantalla oscura.
  const band = V.heroBand;
  const B    = bandColors();
  const ink  = band ? B.on   : C.navy;
  const dim  = band ? B.dim  : C.textMuted;
  const line = band ? B.line : C.border;

  const periodSelector = (
    <div style={{ display:'inline-flex', flexDirection:'column', alignItems:'flex-start', minWidth:0 }}>
      <div style={{ position:'relative', display:'inline-flex', alignItems:'center' }}>
        <select
          value={selPeriod}
          onChange={e => setSelPeriod(e.target.value)}
          style={{ appearance:'none', WebkitAppearance:'none', border:'1px solid '+C.border, borderRadius:'999px', padding:'0.3rem 1.7rem 0.3rem 0.8rem', fontSize:'0.78rem', fontWeight:700, color:C.navy, background:C.bg, outline:'none', cursor:'pointer', fontFamily:F } as React.CSSProperties}
        >
          <option value="Todos">Todos los períodos</option>
          {periods.slice().reverse().map(p => <option key={p.name} value={p.name}>{p.name}</option>)}
        </select>
        <ChevronDown size={14} strokeWidth={2.2} color={C.textMuted} style={{ position:'absolute', right:'0.6rem', pointerEvents:'none' }} />
      </div>
      {selRange && (
        <span style={{ fontSize:'0.64rem', color:dim, marginTop:'0.2rem', paddingLeft:'0.85rem', fontFamily:MONO, letterSpacing:'-0.01em' }}>
          {selRange}
        </span>
      )}
    </div>
  );

  // ── Estado vacío ─────────────────────────────────────────────────────────────
  if (!curs.length) {
    return (
      <Card style={{ padding:'1rem 1.1rem' }}>
        <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'0.75rem' }}>
          {periodSelector}
          <span style={{ fontSize:'0.72rem', color:C.textMuted, fontWeight:600 }}>0 gastos</span>
        </div>
        <div style={{ fontSize:'1.15rem', fontWeight:800, color:C.navy, padding:'0.5rem 0' }}>Sin gastos en este período</div>
      </Card>
    );
  }

  const primary = curs[0];
  const pd = balData(primary);

  // ── Indicador de incremento/descenso vs período anterior (como en Stats) ─────
  // Compara el total de la moneda primaria con el del período anterior configurado.
  let amtPct: number | null = null;
  if (selPeriod !== 'Todos') {
    const idx = periods.findIndex(p => p.name === selPeriod);
    if (idx > 0) {
      const prevName = periods[idx - 1].name;
      const prevTotal = allExpenses
        .filter(e => e.period === prevName && (e.currency || 'ARS') === primary)
        .reduce((s, e) => s + safeN(e.amount), 0);
      amtPct = pctChange(pd.total, prevTotal);
    }
  }
  // Gastar más = rojo (▲), gastar menos = verde (▼).
  const pctColor = amtPct === null ? C.textMuted : amtPct > 0 ? C.danger : amtPct < 0 ? C.ok : C.textMuted;
  const pctArrow = amtPct === null ? '' : amtPct > 0 ? '▲' : amtPct < 0 ? '▼' : '–';

  // ── Fila de balance secundaria (otras monedas) ──────────────────────────────
  // Usa los colores de la banda (ink/dim/line): con los de siempre (navy y gris)
  // el saldo en dólares quedaba azul sobre azul, invisible en "Estado de cuenta".
  function secondaryRow(c: string) {
    const d = balData(c);
    return (
      <div key={c} style={{ padding:'0.6rem 0', borderTop:'1px solid '+line }}>
        <div style={{ fontSize:'0.68rem', color:dim, fontWeight:600, marginBottom:'0.25rem' }}>Balance {c}</div>
        {d.noDebt
          ? <div style={{ fontSize:'0.9rem', fontWeight:800, color:ink }}>Al día</div>
          : d.transfers.map((t, i) => (
              <div key={i} style={{ display:'flex', justifyContent:'space-between', alignItems:'center', gap:'0.5rem', padding:'0.2rem 0', flexWrap:'wrap' }}>
                <span style={{ fontSize:'0.8rem', color:ink, minWidth:0, overflowWrap:'anywhere' }}><strong>{t.from}</strong> → <strong>{t.to}</strong> <span style={{ fontFamily:MONO, fontWeight:700 }}>{fmt(t.amount, c)}</span></span>
                <div style={{ flexShrink:0 }}>{settleBtn(t, c)}</div>
              </div>
            ))}
      </div>
    );
  }

  // ── Panel de detalle (breakdown + pagos) ─────────────────────────────────────
  function detailPanel(c: string) {
    const d = balData(c);
    return (
      <div key={'det_' + c} style={{ marginTop:'0.75rem', paddingTop:'0.75rem', borderTop:'1px dashed '+line }}>
        <div style={{ fontSize:'0.66rem', color:dim, fontWeight:700, marginBottom:'0.5rem', textTransform:'uppercase', letterSpacing:'0.05em' }}>Saldos {c}</div>
        {Object.keys(d.balances).length === 0
          ? <div style={{ fontSize:'0.78rem', color:dim, marginBottom:'0.5rem' }}>Todos en cero.</div>
          : <div style={{ display:'flex', flexWrap:'wrap', gap:'0.4rem', marginBottom:'0.5rem' }}>
              {Object.entries(d.balances).sort((a, b) => b[1] - a[1]).map(([p, v]) => (
                <div key={p} style={{ background:C.bg, borderRadius:'0.6rem', padding:'0.4rem 0.6rem', border:'1px solid '+C.border, fontSize:'0.75rem' }}>
                  <span style={{ color:C.navy, fontWeight:700 }}>{p}</span>{' '}
                  <span style={{ fontFamily:MONO, fontWeight:800, color: v >= 0 ? C.ok : C.danger }}>{v >= 0 ? '+' : ''}{fmt(v, c)}</span>
                </div>
              ))}
            </div>}
        {d.payAdj.length > 0 && (
          <div style={{ background:C.bg, borderRadius:'0.7rem', padding:'0.5rem 0.7rem', border:'1px solid '+C.border }}>
            <div style={{ fontSize:'0.66rem', color:C.textMuted, fontWeight:700, marginBottom:'0.3rem' }}>Pagos registrados</div>
            {d.payAdj.map(p => (
              <div key={p.id} style={{ display:'flex', justifyContent:'space-between', alignItems:'center', gap:'0.5rem', padding:'0.2rem 0' }}>
                <span style={{ fontSize:'0.7rem', color:C.navy }}>
                  {p.date} · {p.from} → {p.to} · <span style={{ fontFamily:MONO, fontWeight:700 }}>{fmt(safeN(p.amount), c)}</span>
                </span>
                <button
                  onClick={() => { if (window.confirm('¿Eliminar este pago?')) deletePayment(p.id); }}
                  style={{ background:'none', border:'none', color:C.danger, cursor:'pointer', display:'flex', alignItems:'center', padding:'0.1rem' }}
                >
                  <Trash2 size={13} strokeWidth={2} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <Card style={ band
      ? { padding:'1.35rem 1.25rem 1.2rem', background:B.bg, border:'none', borderRadius:0, color:B.on }
      : { padding:'1rem 1.1rem', background:C.accent + '14' } }>
      {/* Top row: período + count + total + variación */}
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'0.85rem', flexWrap:'wrap', gap:'0.4rem' }}>
        {periodSelector}
        <div style={{ display:'flex', alignItems:'center', gap:'0.5rem', fontSize:'0.72rem', color:dim, fontWeight:600 }}>
          <span>{count} gastos</span>
          <span style={{ opacity:0.4 }}>·</span>
          <span>Total <span style={{ fontFamily:MONO, fontWeight:700, color:ink }}>{fmtS(pd.total, primary)}</span></span>
          {amtPct !== null && (
            <span style={{ display:'inline-flex', alignItems:'center', gap:'0.15rem', color:pctColor, fontWeight:800 }}>
              {pctArrow} {Math.abs(amtPct)}%
            </span>
          )}
        </div>
      </div>

      {/* Hero: saldos por persona / cómo saldar (moneda primaria) */}
      <div style={{ marginBottom:'0.85rem' }}>
        <div style={{ fontSize:'0.68rem', color:dim, fontWeight:700, textTransform:'uppercase', letterSpacing:'0.06em' }}>Balance{curs.length > 1 ? ' ' + primary : ''}</div>
        {pd.noDebt ? (
          <div style={{ display:'flex', alignItems:'center', gap:'0.4rem', marginTop:'0.2rem' }}>
            <div style={{ width:'26px', height:'26px', borderRadius:'50%', background:C.accent, display:'flex', alignItems:'center', justifyContent:'center' }}>
              <Check size={16} strokeWidth={3} color={C.white} />
            </div>
            <span style={{ fontSize:'1.3rem', fontWeight:800, color:ink }}>¡Al día!</span>
          </div>
        ) : pd.transfers.length === 1 ? (
          <>
            <div style={{ fontSize:'0.82rem', color:dim, marginTop:'0.1rem', fontWeight:500 }}>{pd.transfers[0].from} le debe a {pd.transfers[0].to}</div>
            {/* flexWrap + minWidth:0: el monto va en MONO (no se puede cortar) y
                el botón tiene nowrap, así que con 7 cifras ninguno cedía y se
                salía de la tarjeta. Ahora el monto puede encoger y, si aun así
                no entra, el botón baja a la línea siguiente. */}
            <div style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:'0.6rem', marginTop:'0.1rem', flexWrap:'wrap' }}>
              <div style={{ fontSize:FS.hero, fontWeight:800, color:ink, fontFamily:MONO, letterSpacing:'-0.02em', lineHeight:1.05, minWidth:0, flex:'1 1 auto', overflowWrap:'anywhere' }}>{fmt(pd.transfers[0].amount, primary)}</div>
              <div style={{ flexShrink:0 }}>{settleBtn(pd.transfers[0], primary, true)}</div>
            </div>
          </>
        ) : (
          <div style={{ marginTop:'0.4rem' }}>
            <div style={{ fontSize:'0.72rem', color:dim, fontWeight:700, marginBottom:'0.3rem' }}>Para quedar a mano:</div>
            {pd.transfers.map((t, i) => (
              <div key={i} style={{ display:'flex', alignItems:'center', justifyContent:'space-between', gap:'0.5rem', padding:'0.4rem 0', borderTop: i ? '1px solid '+line : 'none', flexWrap:'wrap' }}>
                <span style={{ fontSize:'0.88rem', color:ink, fontWeight:600, minWidth:0, overflowWrap:'anywhere' }}>
                  <strong>{t.from}</strong> → <strong>{t.to}</strong>{' '}
                  <span style={{ fontFamily:MONO, fontWeight:800 }}>{fmt(t.amount, primary)}</span>
                </span>
                <div style={{ flexShrink:0 }}>{settleBtn(t, primary)}</div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Detalle */}
      <button
        onClick={() => setExpanded(!expanded)}
        style={{ width:'100%', display:'flex', alignItems:'center', justifyContent:'center', gap:'0.25rem', background:'transparent', border:'1px solid '+line, borderRadius:'0.8rem', padding:'0.55rem', color:dim, fontWeight:600, fontSize:'0.75rem', cursor:'pointer', fontFamily:F }}
      >
        Ver detalle<ChevronDown size={14} strokeWidth={2.2} style={{ transform:expanded ? 'rotate(180deg)' : 'none', transition:'transform 0.2s' }} />
      </button>

      {/* Secondary currencies */}
      {curs.length > 1 && <div style={{ marginTop:'0.6rem' }}>{curs.slice(1).map(secondaryRow)}</div>}
      {/* Expanded detail */}
      {expanded && curs.map(detailPanel)}
    </Card>
  );
}

// ── Dashboard ──────────────────────────────────────────────────────────────────
export default function Dashboard() {
  const isDesktop = useIsDesktop();
  const gridSize  = useGridSize();
  const expenses          = useExpenses();
  const settings          = useSettings();
  const plans             = usePlans();
  const payments          = usePayments();
  const requestDelete     = useAppStore(s => s.requestDelete);
  const setEditingExpense = useAppStore(s => s.setEditingExpense);
  const currentUser       = useAppStore(s => s.currentUser);

  const periods = settings.periods || [];
  const latestPeriod = periods.length ? periods[periods.length - 1].name : '';
  const [selPeriod, setSelPeriod] = useState(latestPeriod);

  useEffect(() => { if (latestPeriod && !selPeriod) setSelPeriod(latestPeriod); }, [latestPeriod]);

  // "Compartidos / Solo tuyo". En "Solo tuyo" todo sale de la lista adaptada
  // (cada monto ya es tu parte); el saldo y "¿quién pagó más?" no se muestran,
  // así que nunca se calculan sobre esa lista.
  const { isMine, user } = useScope();
  const scoped = useScopedExpenses();
  const base   = isMine ? scoped : expenses;

  const periodExps = (selPeriod && selPeriod !== 'Todos')
    ? base.filter(e => e.period === selPeriod)
    : base.filter(e => e.period !== PENDING_PER);
  const weekStart = getWeekStart();
  const weekExps = sortByDate(base.filter(e => e.date && new Date(e.date + 'T12:00:00') >= weekStart && e.period !== PENDING_PER));

  const primaryCur = primaryCurrency(periodExps);

  // Ciclo anterior (para la variación de "Gastaste vos").
  const selIdx   = periods.findIndex(p => p.name === selPeriod);
  const prevName = selIdx > 0 ? periods[selIdx - 1].name : null;
  const prevTotal = prevName
    ? base.filter(e => e.period === prevName && (e.currency || 'ARS') === primaryCur).reduce((s, e) => s + safeN(e.amount), 0)
    : null;
  const myPlansCount = isMine ? plans.filter(p => planFrac(p, user) > 0).length : plans.length;

  // ── Sections defined once, reused in both layouts ────────────────────────────
  const headerBlock = isMine ? (
    <MineHeader periods={periods} selPeriod={selPeriod} setSelPeriod={setSelPeriod} periodExps={periodExps} prevTotal={prevTotal} cur={primaryCur} />
  ) : (
    <UnifiedHeader periods={periods} selPeriod={selPeriod} setSelPeriod={setSelPeriod} periodExps={periodExps} payments={payments} allExpenses={expenses} />
  );
  const whoPaidBlock  = isMine
    ? <MineCategories periodExps={periodExps} cur={primaryCur} />
    : <WhoPaidMore periodExps={periodExps} cur={primaryCur} />;
  const lastPayBlock  = isMine ? null : <LastPaymentCard payments={payments} cur={primaryCur} />;

  // ── Tira de métricas del ciclo (mockup 1b) ─────────────────────────────────
  // Cuatro celdas separadas por reglas verticales, debajo de la banda del saldo:
  // gastado, tu parte, cuotas del mes y último pago. En 'panel' la primitiva las
  // dibuja como tarjetas en vez de celdas con filete.
  const curExps    = periodExps.filter(e => (e.currency || 'ARS') === primaryCur);
  const cicloTotal = curExps.reduce((s, e) => s + safeN(e.amount), 0);
  const miParte    = currentUser
    ? curExps.reduce((s, e) => s + safeN(expenseResolved(e)[currentUser]), 0)
    : 0;
  const cuotasMes  = curExps.filter(e => e.fromPlan).reduce((s, e) => s + safeN(e.amount), 0);
  const cuotasSinPeriodo = expenses.filter(e => e.fromPlan && e.period === PENDING_PER).length;
  const lp         = lastPayment(payments, primaryCur);
  const miPct      = cicloTotal > 0 ? Math.round(miParte / cicloTotal * 1000) / 10 : 0;

  // Las mismas cuatro métricas: juntas en una tira (móvil) o cada una en su
  // celda de la grilla (web).
  // "Solo tuyo": los montos ya son tu parte. "Gastaste vos" está en la banda,
  // así que las métricas desglosan.
  const nGastos = (n: number) => n + (n === 1 ? ' gasto' : ' gastos');
  const privTotal = curExps.filter(e => originalOf(e).visibilidad === 'privado').reduce((s, e) => s + safeN(e.amount), 0);
  const mineItems = [
    { label:'Privados tuyos',        value: fmtS(privTotal, primaryCur),
      sub: nGastos(curExps.filter(e => originalOf(e).visibilidad === 'privado').length) },
    { label:'Tu parte compartida',   value: fmtS(cicloTotal - privTotal, primaryCur),
      sub: nGastos(curExps.filter(e => originalOf(e).visibilidad !== 'privado').length) },
    { label:'Tus cuotas del ciclo',  value: fmtS(cuotasMes, primaryCur),
      sub: myPlansCount + ' plan' + (myPlansCount !== 1 ? 'es' : '') + ' activo' + (myPlansCount !== 1 ? 's' : '') },
    { label:'Promedio por gasto',    value: fmtS(curExps.length ? cicloTotal / curExps.length : 0, primaryCur),
      sub: nGastos(curExps.length) + (curExps.length === 1 ? ' tuyo' : ' tuyos') },
  ];
  const sharedItems = [
    { label:'Gastado en el ciclo', value: fmtS(cicloTotal, primaryCur), sub: curExps.length + ' gasto' + (curExps.length !== 1 ? 's' : '') },
    { label:'Tu parte',            value: fmtS(miParte, primaryCur),    sub: miPct + '% del total' },
    { label:'Cuotas del ciclo',    value: fmtS(cuotasMes, primaryCur),
      sub: cuotasSinPeriodo ? cuotasSinPeriodo + ' cuota' + (cuotasSinPeriodo !== 1 ? 's' : '') + ' sin período' : 'todas asignadas',
      subColor: cuotasSinPeriodo ? C.warn : C.textMuted },
    { label:'Último pago',         value: lp ? fmtS(safeN(lp.amount), lp.currency || primaryCur) : '—',
      sub: lp ? lp.from + ' → ' + lp.to + ' · ' + shortDate(lp.date) : 'sin pagos' },
  ];
  const metricItems = isMine ? mineItems : sharedItems;
  const metricStrip = <MetricStrip items={metricItems} />;

  const weekSection = (
    <div>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'0.5rem' }}>
        <h2 style={{ display:'flex', alignItems:'center', gap:'0.4rem', fontWeight:800, color:C.navy, fontSize:'0.88rem', margin:0 }}>
          <Calendar size={16} strokeWidth={2.2} color={C.accent} />Esta semana
        </h2>
        <span style={{ fontSize:'0.68rem', color:C.textMuted }}>{weekExps.length} gastos</span>
      </div>
      {weekExps.length === 0 ? (
        <Card style={{ padding:'1.5rem', textAlign:'center', color:C.textMuted, fontSize:'0.85rem' }}>No hay gastos esta semana</Card>
      ) : (
        <Card style={{ padding:0, overflow:'hidden' }}>
          <div style={{ maxHeight: isDesktop ? 'calc(6 * 68px)' : 'calc(4 * 68px)', overflowY:'auto' }}>
            <ExpenseList expenses={weekExps} onDelete={requestDelete} onEdit={setEditingExpense} />
          </div>
          {weekExps.length > (isDesktop ? 6 : 4) && (
            <div style={{ textAlign:'center', padding:'0.4rem', fontSize:'0.7rem', color:C.textMuted, borderTop:'1px solid '+C.border }}>↓ Deslizá para ver más</div>
          )}
        </Card>
      )}
    </div>
  );

  // "Esta semana" para una celda de la grilla: el título y la lista van
  // directo adentro de la celda (que ya es la tarjeta). Con la Card propia de
  // la versión móvil quedaría una tarjeta dentro de otra.
  const weekBody = (
    <>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'0.5rem' }}>
        <h2 style={{ display:'flex', alignItems:'center', gap:'0.4rem', fontWeight:800, color:C.navy, fontSize:'0.88rem', margin:0 }}>
          <Calendar size={16} strokeWidth={2.2} color={C.accent} />Esta semana
        </h2>
        <span style={{ fontSize:'0.68rem', color:C.textMuted }}>{weekExps.length} gasto{weekExps.length !== 1 ? 's' : ''}</span>
      </div>
      {weekExps.length === 0 ? (
        <div style={{ flex:1, display:'flex', alignItems:'center', justifyContent:'center', padding:'1.5rem', color:C.textMuted, fontSize:'0.85rem' }}>No hay gastos esta semana</div>
      ) : (
        <div style={{ maxHeight:'calc(6 * 68px)', overflowY:'auto', margin:'0 -0.25rem' }}>
          <ExpenseList expenses={weekExps} onDelete={requestDelete} onEdit={setEditingExpense} />
        </div>
      )}
    </>
  );

  const plansSection = myPlansCount > 0 ? (
    <ActivePlans mineFor={isMine ? user : null} />
  ) : (
    <Card style={{ padding:SP.xl, textAlign:'center', color:C.textMuted, fontSize:'0.82rem', display:'flex', alignItems:'center', justifyContent:'center', gap:SP.sm }}>
      <CreditCard size={20} strokeWidth={2} color={C.textMuted} />
      <span style={{ fontWeight:700 }}>Sin cuotas activas</span>
    </Card>
  );

  // ── DESKTOP — grilla bento ─────────────────────────────────────────────────
  // Distribución sin huecos (referencia: Finexy). En monitor:
  //   [ Balance 5×2 ][ M1 ][ M2 ][ ¿Quién pagó? 3×2 ]
  //   [             ][ M3 ][ M4 ][                 ]
  //   [ Esta semana 8         ][ Cuotas activas 4  ]
  // Cada fila suma 12 columnas en los tres tamaños (en 'cuenta' un hueco se
  // vería gris). La tarjeta verde de "Último pago" no va: repetía la métrica.
  if (isDesktop) {
    const m = metricItems.map((it, i) => (
      <BentoCell key={'m' + i} span={gridSize === 'xl' ? 2 : gridSize === 'lg' ? 3 : 6}><Metric {...it} /></BentoCell>
    ));
    const balance = <BentoCell key="bal" span={gridSize === 'xl' ? 5 : gridSize === 'lg' ? 6 : 12} rows={gridSize === 'md' ? 1 : 2} fill>{headerBlock}</BentoCell>;
    const whoPaid = <BentoCell key="who" span={gridSize === 'xl' ? 3 : gridSize === 'lg' ? 5 : 12} rows={gridSize === 'xl' ? 2 : 1} fill>{whoPaidBlock}</BentoCell>;
    const week    = <BentoCell key="week" span={gridSize === 'xl' ? 8 : gridSize === 'lg' ? 7 : 12}>{weekBody}</BentoCell>;
    const cuotas  = myPlansCount > 0
      ? <BentoCell key="cuotas" span={gridSize === 'xl' ? 4 : 12}><ActivePlans mineFor={isMine ? user : null} /></BentoCell>
      : <BentoCell key="cuotas" span={gridSize === 'xl' ? 4 : 12} fill>{plansSection}</BentoCell>;
    // El orden importa: la grilla ubica cada celda en el primer lugar libre.
    const cells = gridSize === 'xl'
      ? [balance, m[0], m[1], whoPaid, m[2], m[3], week, cuotas]
      : gridSize === 'lg'
        ? [balance, m[0], m[1], m[2], m[3], whoPaid, week, cuotas]
        : [balance, ...m, whoPaid, week, cuotas];
    return (
      <div style={{ padding:SP.lg }}>
        <BentoGrid>{cells}</BentoGrid>
      </div>
    );
  }

  // ── MOBILE — una columna: balance, quién pagó, último pago, semana, cuotas ───
  return (
    <div style={{ padding:SP.lg, display:'flex', flexDirection:'column', gap:SP.lg }}>
      {headerBlock}
      {metricStrip}
      {whoPaidBlock}
      {lastPayBlock}
      {weekSection}
      <ActivePlans mineFor={isMine ? user : null} />
    </div>
  );
}
