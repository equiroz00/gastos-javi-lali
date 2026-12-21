// ── components/History.tsx ────────────────────────────────────────────────────
import React, { useState } from 'react';
import { Search, ChevronRight, CircleCheck, X } from 'lucide-react';
import { C, F, V, MONO, PENDING_PER, SP, FS, DEFAULT_CATS } from '../constants';
import { fmt, safeN, sortByDate, shortDate, cardKey, cardOptions, originalOf, totalsByCurrency, cycleDebts } from '../lib/helpers';
import { useScope, useScopedExpenses } from '../lib/useScope';
import useAppStore from '../store/useAppStore';
import { useSettings, useCustomCats, usePayments } from '../lib/queries';
import { Card, ScrollFilter, ScreenHeader, AmountBand, SectionLabel, Row, BentoAuto } from './ui';
import { useIsDesktop } from '../lib/useIsDesktop';
import ExpenseList from './ExpenseList';
import type { Expense, Payment } from '../types';

// "$1.230.510 + US$120": cada moneda por separado (sumarlas daba un total falso).
function fmtTotals(exps: Expense[]): string {
  const t = totalsByCurrency(exps);
  return t.length ? t.map(x => fmt(x.total, x.currency)).join(' + ') : fmt(0);
}

// Texto corto de la deuda de un ciclo: "Lali debe $138.105 y US$60". Si hay más
// de una persona que debe, cada transferencia va con su destino.
function debtText(debts: ReturnType<typeof cycleDebts>): string {
  const all = debts.flatMap(d => d.transfers.map(t => ({ ...t, currency: d.currency })));
  if (!all.length) return '';
  const oneDebtor = all.every(t => t.from === all[0].from);
  return oneDebtor
    ? all[0].from + ' debe ' + all.map(t => fmt(t.amount, t.currency)).join(' y ')
    : all.map(t => t.from + ' → ' + t.to + ' ' + fmt(t.amount, t.currency)).join(' · ');
}

interface PeriodBlockProps {
  period: string;
  exps: Expense[];
  isOpen: boolean;
  isPending: boolean;
  isSelected: boolean;
  hasSelection: boolean;
  onToggle: () => void;
  onDelete: (id: string, e: Expense) => void;
  onEdit: (e: Expense) => void;
  range?: string;
  // false en "Solo tuyo": la deuda entre los dos es compartida por definición, y
  // calcularla sobre copias con "tu parte" daría un número inventado.
  showBalance?: boolean;
  // Pagos entre ustedes: la deuda del ciclo descuenta los pagos registrados en él.
  payments: Payment[];
}

function PeriodBlock({ period, exps, isOpen, isPending, isSelected, hasSelection, onToggle, onDelete, onEdit, range, showBalance = true, payments }: PeriodBlockProps) {
  // Antes: el total sumaba todas las monedas como si fueran pesos, y la deuda
  // ignoraba los pagos (un ciclo ya saldado seguía diciendo "Lali debe…").
  const totals  = totalsByCurrency(exps);
  const main    = totals[0] ? fmt(totals[0].total, totals[0].currency) : fmt(0);
  const others  = totals.slice(1).map(t => fmt(t.total, t.currency)).join(' + ');
  const debt    = showBalance && !isPending ? debtText(cycleDebts(exps, payments, period)) : '';
  // "Al día" solo si hubo algo para compartir (un ciclo de puros privados no se salda).
  const settled = showBalance && !isPending && !debt && exps.some(e => e.visibilidad !== 'privado');
  const highlighted = isOpen || isSelected;

  // ── "Estado de cuenta": el ciclo es una FILA con filete, no una tarjeta ────
  // (mockup 2a). El detalle se despliega debajo, sin caja ni bordes redondeados.
  if (V.surfaceMode === 'flat') {
    return (
      <div>
        <div
          onClick={onToggle}
          style={{ display:'flex', alignItems:'center', gap:'0.7rem', padding:'0.8rem 0', borderBottom:'1px solid '+C.border, cursor:'pointer' }}
        >
          <div style={{ flex:1, minWidth:0 }}>
            <div style={{ fontSize:'0.82rem', fontWeight:600, color: isPending ? C.warn : C.navy, display:'flex', alignItems:'center', gap:'0.4rem', flexWrap:'wrap' }}>
              {isPending ? 'Cuotas pendientes' : period}
              {isSelected && (
                <span style={{ fontSize:'0.58rem', fontWeight:700, color:C.accent, background:C.accent+'22', borderRadius:'4px', padding:'0.05rem 0.3rem' }}>elegido</span>
              )}
            </div>
            <div style={{ fontSize:'0.66rem', color:C.textMuted, marginTop:'0.1rem' }}>
              {exps.length} gasto{exps.length !== 1 ? 's' : ''}{range ? ' · ' + range : ''}
            </div>
            {debt && <div style={{ fontSize:'0.7rem', color:C.warn, fontWeight:700, fontFamily:MONO, marginTop:'0.15rem' }}>{debt}</div>}
            {settled && <div style={{ fontSize:'0.7rem', color:C.ok, fontWeight:700, marginTop:'0.15rem' }}>✓ Al día</div>}
          </div>
          <div style={{ textAlign:'right', flexShrink:0 }}>
            <div style={{ fontFamily:MONO, fontSize:'0.82rem', fontWeight:700, color:C.navy }}>{main}</div>
            {others && <div style={{ fontFamily:MONO, fontSize:'0.7rem', color:C.textMuted }}>{others}</div>}
          </div>
          <ChevronRight size={15} strokeWidth={2} color={C.textMuted} style={{ flexShrink:0, transform: highlighted ? 'rotate(90deg)' : 'none', transition:'transform 0.2s' }} />
        </div>
        {highlighted && <ExpenseList expenses={exps} onDelete={onDelete} onEdit={onEdit} />}
      </div>
    );
  }
  // Sobre fondo navy (abierto) el texto usa onNavy; sobre accent (seleccionado)
  // el blanco funciona en ambos temas. Antes todo era blanco y en el tema
  // oscuro quedaba blanco sobre blanco.
  const headerBg  = isPending ? '#fef3c7' : isSelected ? C.accent : isOpen ? C.navy : C.surface;
  const textColor = isPending ? '#92400e' : isSelected ? C.white : isOpen ? C.onNavy : C.navy;
  const subColor  = isPending ? '#b45309' : isSelected ? 'rgba(255,255,255,0.75)' : isOpen ? C.onNavy + 'B3' : C.textMuted;
  const balColor  = isSelected ? 'rgba(255,255,255,0.9)' : isOpen ? C.onNavy + 'E6' : C.accent;
  const okColor   = isSelected ? 'rgba(255,255,255,0.85)' : isOpen ? C.onNavy + 'CC' : C.ok;

  return (
    <div>
      <div
        onClick={onToggle}
        style={{ display:'flex', justifyContent:'space-between', alignItems:'center', background:headerBg, borderRadius:isOpen ? '1rem 1rem 0 0' : '1rem', padding:'0.85rem 1rem', cursor:'pointer', border:'1px solid ' + (isPending ? '#f59e0b' : isSelected ? C.accent : isOpen ? C.navy : C.border) }}
      >
        <div>
          <div style={{ fontWeight:800, color:textColor, fontSize:'0.9rem' }}>{isPending ? 'Cuotas pendientes' : period}</div>
          <div style={{ fontSize:'0.7rem', color:subColor, marginTop:'0.1rem' }}>{exps.length} gastos · <span style={{ fontFamily:MONO }}>{fmtTotals(exps)}</span></div>
        </div>
        <div style={{ display:'flex', alignItems:'center', gap:'0.75rem' }}>
          {debt ? (
            <div style={{ textAlign:'right', fontSize:'0.7rem', fontWeight:800, color:balColor, fontFamily:MONO, maxWidth:'11rem' }}>{debt}</div>
          ) : settled ? (
            <div style={{ fontSize:'0.7rem', color:okColor, fontWeight:700 }}>✓ Al día</div>
          ) : null}
          <span style={{ color:subColor, fontSize:'0.85rem' }}>
            {hasSelection ? (isSelected ? '✓' : '○') : (isOpen ? '▲' : '▼')}
          </span>
        </div>
      </div>
      {highlighted && (
        <div style={{ background:C.surface, borderRadius:'0 0 1rem 1rem', overflow:'hidden', border:'1px solid '+C.border, borderTop:'none' }}>
          <ExpenseList expenses={exps} onDelete={onDelete} onEdit={onEdit} />
        </div>
      )}
    </div>
  );
}

export default function History() {
  // "Compartidos / Solo tuyo": en "Solo tuyo" cada gasto llega con tu parte
  // como monto. Las filas igual editan/borran el ORIGINAL (ExpenseList).
  const { isMine }        = useScope();
  const expenses          = useScopedExpenses();
  const settings          = useSettings();
  const customCats        = useCustomCats();
  const payments          = usePayments();
  const isDesktop         = useIsDesktop();
  const requestDelete     = useAppStore(s => s.requestDelete);
  const setEditingExpense = useAppStore(s => s.setEditingExpense);

  const [search, setSearch]                   = useState('');
  const [selectedPeriods, setSelectedPeriods] = useState<string[]>([]);
  const [openMap, setOpenMap]                 = useState<Record<string, boolean>>({});
  const [catFilter, setCatFilter]             = useState('Todas');
  const [cardFilter, setCardFilter]           = useState('Todas');
  const [sortOrder, setSortOrder]             = useState<'date' | 'amount-desc' | 'amount-asc'>('date');

  // Opciones = catálogo completo (default + personalizadas) más las categorías
  // que aparezcan en gastos viejos aunque ya no estén en el catálogo. Antes se
  // armaba SOLO con las categorías presentes en gastos, así que una categoría
  // recién creada por el usuario no se podía elegir en el filtro.
  const catOptions = ['Todas', ...Array.from(new Set([
    ...DEFAULT_CATS,
    ...customCats,
    ...expenses.map(e => e.category).filter(Boolean),
  ]))];
  // Tarjetas = combinaciones medio de pago + banco que aparecen en los gastos.
  const cardOpts = ['Todas', ...cardOptions(expenses)];
  // Filtros por categoría y por tarjeta, aplicados antes de agrupar por período.
  // Se combinan: "Alimentación" + "Visa · Galicia" muestra solo lo que cumple ambos.
  const baseExpenses = expenses.filter(e =>
    (catFilter  === 'Todas' || e.category === catFilter) &&
    (cardFilter === 'Todas' || cardKey(e) === cardFilter)
  );

  // Orden de los gastos dentro de cada bloque / resultados de búsqueda
  function applySort(list: Expense[]): Expense[] {
    if (sortOrder === 'amount-desc') return [...list].sort((a, b) => safeN(b.amount) - safeN(a.amount));
    if (sortOrder === 'amount-asc')  return [...list].sort((a, b) => safeN(a.amount) - safeN(b.amount));
    return sortByDate(list);
  }

  const grouped: Record<string, Expense[]> = {};
  baseExpenses.forEach(e => {
    const p = e.period || 'Sin período';
    if (!grouped[p]) grouped[p] = [];
    grouped[p].push(e);
  });
  const configOrder = (settings.periods || []).map(p => p.name).slice().reverse();
  const others = Object.keys(grouped).filter(p => configOrder.indexOf(p) < 0 && p !== PENDING_PER);
  const allSorted = configOrder.filter(p => grouped[p]).concat(others).concat(grouped[PENDING_PER] ? [PENDING_PER] : []);
  const searchLower = search.toLowerCase().trim();

  const expenseMatches: Expense[] = [];
  if (searchLower) {
    baseExpenses.forEach(e => {
      const descMatch = (e.description || '').toLowerCase().indexOf(searchLower) >= 0;
      const dateMatch = (e.date || '').indexOf(searchLower) >= 0;
      // Por monto se busca también el total real (en "Solo tuyo" e.amount es tu parte).
      const amtMatch  = [e.amount, originalOf(e).amount].some(a => String(Math.round(safeN(a))).indexOf(searchLower) >= 0);
      if (descMatch || dateMatch || amtMatch) expenseMatches.push(e);
    });
  }

  const filteredPeriods = searchLower ? allSorted.filter(p => p.toLowerCase().indexOf(searchLower) >= 0) : allSorted;
  const hasSelection = selectedPeriods.length > 0;
  const displayPeriods = hasSelection ? filteredPeriods.filter(p => selectedPeriods.indexOf(p) >= 0) : filteredPeriods;

  function toggleSelect(p: string) {
    setSelectedPeriods(prev => prev.indexOf(p) >= 0 ? prev.filter(x => x !== p) : [...prev, p]);
  }
  function toggleOpen(p: string) {
    setOpenMap(prev => ({ ...prev, [p]: !prev[p] }));
  }
  const showExpMatches = !!searchLower && expenseMatches.length > 0;

  // ── Chasis del rediseño ────────────────────────────────────────────────────
  // 'cuenta' (mockup 2a): migas + banda con el TOTAL ACUMULADO de todos los
  // ciclos, y más abajo una sección de pagos entre los dos.
  // 'panel' (mockup 2b): barra fina y línea de resultados; sin banda.
  const rangeOf = (p: string) => {
    const cfg = (settings.periods || []).find(x => x.name === p);
    return cfg ? shortDate(cfg.start) + ' – ' + shortDate(cfg.end) : '';
  };
  // Lo gastado en los ciclos: sin las cuotas futuras (todavía no se gastaron;
  // tienen su propia fila) y con cada moneda por separado.
  const cycleExps   = baseExpenses.filter(e => e.period !== PENDING_PER);
  const cycleTotals = totalsByCurrency(cycleExps);
  const bandAmount  = cycleTotals[0] ? fmt(cycleTotals[0].total, cycleTotals[0].currency) : fmt(0);
  const bandOthers  = cycleTotals.slice(1).map(t => fmt(t.total, t.currency)).join(' + ');
  const nCiclos     = allSorted.filter(p => p !== PENDING_PER).length;
  const sortedPays  = [...payments].sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));

  const chrome = V.heroBand ? (
    <div style={{ margin:'-'+SP.lg+' -'+SP.lg+' '+SP.lg }}>
      <ScreenHeader crumb="Historial" current={nCiclos + ' ciclo' + (nCiclos !== 1 ? 's' : '')} />
      <AmountBand
        // Con una tarjeta elegida, el titular responde "¿cuánto gasté con esta?".
        eyebrow={(isMine ? (cardFilter !== 'Todas' ? 'Gastaste vos con ' + cardFilter : 'Gastaste vos') : (cardFilter !== 'Todas' ? 'Total con ' + cardFilter : 'Total acumulado')) + ' · ' + nCiclos + ' ciclo' + (nCiclos !== 1 ? 's' : '')}
        amount={bandAmount}
        sub={<>{bandOthers && <>y <span style={{ fontFamily:MONO, fontWeight:700 }}>{bandOthers}</span> · </>}{cycleExps.length === 1 ? '1 gasto registrado' : cycleExps.length + ' gastos registrados'}</>}
      />
    </div>
  ) : null;

  // Pagos entre los dos — sección propia del rediseño (mockup 2a). Antes esta
  // información solo estaba dentro del detalle de Inicio.
  const paymentsSection = sortedPays.length > 0 ? (
    // En web va en su celda de la grilla: sin el margen superior de la pila móvil.
    <div style={{ marginTop: isDesktop ? 0 : SP.lg }}>
      <SectionLabel>Pagos entre ustedes</SectionLabel>
      <div>
        {sortedPays.slice(0, 8).map((p, i) => (
          <Row key={p.id} last={i === Math.min(sortedPays.length, 8) - 1}>
            <CircleCheck size={15} strokeWidth={2} color={C.ok} style={{ flexShrink:0 }} />
            <div style={{ flex:1, minWidth:0 }}>
              <div style={{ fontSize:'0.78rem', color:C.navy }}>{p.from} → {p.to}</div>
              <div style={{ fontSize:'0.66rem', color:C.textMuted }}>{shortDate(p.date)}</div>
            </div>
            <span style={{ fontFamily:MONO, fontSize:'0.78rem', fontWeight:700, color:C.navy, flexShrink:0 }}>
              {fmt(safeN(p.amount), p.currency || 'ARS')}
            </span>
          </Row>
        ))}
      </div>
    </div>
  ) : null;

  const filterSel: React.CSSProperties = {
    flex:'1 1 160px', minWidth:0, border:'1px solid '+C.border, borderRadius:'0.75rem',
    padding:'0.45rem 0.7rem', fontSize:'0.8rem', fontWeight:600, outline:'none',
    cursor:'pointer', fontFamily:F, color:C.navy, background:C.surface,
  };

  // Chips de filtros activos (mockup 2b). En el celular el texto del desplegable
  // se corta, así que el chip deja claro qué se está filtrando y lo quita de un
  // toque. Debajo, cuántos gastos y cuánto suman con esos filtros.
  const activeFilters = [
    catFilter  !== 'Todas' ? { label: catFilter,  clear: () => setCatFilter('Todas') }  : null,
    cardFilter !== 'Todas' ? { label: cardFilter, clear: () => setCardFilter('Todas') } : null,
  ].filter(Boolean) as Array<{ label: string; clear: () => void }>;

  const filterChips = activeFilters.length > 0 ? (
    <div style={{ marginBottom:'0.6rem' }}>
      <div style={{ display:'flex', gap:'0.4rem', flexWrap:'wrap', alignItems:'center' }}>
        {activeFilters.map(f => (
          <button
            key={f.label}
            onClick={() => { f.clear(); setSelectedPeriods([]); }}
            title="Quitar filtro"
            style={{ height:'28px', padding:'0 0.6rem', borderRadius:'8px', border:'none', background:C.navy, color:C.onNavy, fontSize:'0.72rem', fontWeight:700, fontFamily:F, cursor:'pointer', display:'inline-flex', alignItems:'center', gap:'0.35rem', maxWidth:'100%' }}
          >
            <span style={{ overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap' }}>{f.label}</span>
            <X size={12} strokeWidth={2.6} style={{ flexShrink:0 }} />
          </button>
        ))}
      </div>
      <div style={{ display:'flex', justifyContent:'space-between', alignItems:'baseline', fontSize:'0.72rem', color:C.textMuted, marginTop:'0.4rem' }}>
        <span>{baseExpenses.length} gasto{baseExpenses.length !== 1 ? 's' : ''}</span>
        <span style={{ fontFamily:MONO, color:C.navy, fontWeight:700 }}>{fmtTotals(baseExpenses)}</span>
      </div>
    </div>
  ) : null;

  // Lista de ciclos (o "sin resultados"). En móvil va apilada; en web, en su
  // celda ancha de la grilla con los pagos al lado.
  const ciclosSection = filteredPeriods.length === 0 && !showExpMatches ? (
    <Card style={{ textAlign:'center', padding:'3rem', color:C.textMuted }}>
      <div style={{ display:'flex', justifyContent:'center', marginBottom:'0.5rem' }}>
        <Search size={32} strokeWidth={1.6} color={C.textMuted} />
      </div>
      No se encontraron resultados
    </Card>
  ) : filteredPeriods.length > 0 ? (
    <>
      {V.heroBand && <SectionLabel>Ciclos</SectionLabel>}
      <div style={{ display:'flex', flexDirection:'column', gap: V.heroBand ? 0 : '0.75rem', maxHeight:allSorted.length > 3 ? '65vh' : undefined, overflowY:allSorted.length > 3 ? 'auto' : undefined }}>
        {displayPeriods.map(period => (
          <PeriodBlock
            key={period}
            period={period}
            exps={applySort(grouped[period] || [])}
            range={rangeOf(period)}
            isOpen={!!openMap[period]}
            isSelected={selectedPeriods.indexOf(period) >= 0}
            isPending={period === PENDING_PER}
            hasSelection={hasSelection}
            onToggle={() => { if (hasSelection) toggleSelect(period); else toggleOpen(period); }}
            onDelete={requestDelete}
            onEdit={setEditingExpense}
            showBalance={!isMine}
            payments={payments}
          />
        ))}
      </div>
    </>
  ) : null;

  return (
    // En web sin el tope de 760px de antes (dejaba la pantalla casi vacía): el
    // ancho lo limita el shell, como en el resto de las pantallas.
    <div style={{ padding:SP.lg, paddingBottom:SP.xxl, maxWidth: isDesktop ? undefined : 'min(760px, 100%)', margin:'0 auto', width:'100%', boxSizing:'border-box' }}>
      {chrome}
      {!V.heroBand && <h2 style={{ fontWeight:900, fontSize:FS.title, color:C.navy, marginBottom:SP.md }}>Historial</h2>}
      <input
        value={search}
        onChange={e => { setSearch(e.target.value); setSelectedPeriods([]); }}
        placeholder="Buscar período, gasto, fecha o monto..."
        style={{ width:'100%', border:'1px solid '+C.border, borderRadius:'0.75rem', padding:'0.5rem 0.75rem', fontSize:'0.82rem', outline:'none', fontFamily:F, color:C.navy, background:C.surface, boxSizing:'border-box', marginBottom:'0.6rem' }}
      />

      {/* Filtros por categoría y tarjeta + orden */}
      <div style={{ display:'flex', gap:'0.5rem', marginBottom:'0.6rem', flexWrap:'wrap', alignItems:'center' }}>
        <select
          value={catFilter}
          onChange={e => { setCatFilter(e.target.value); setSelectedPeriods([]); }}
          style={{ ...filterSel, borderColor: catFilter !== 'Todas' ? C.accent : C.border }}
        >
          {catOptions.map(c => <option key={c} value={c}>{c === 'Todas' ? 'Todas las categorías' : c}</option>)}
        </select>
        <select
          value={cardFilter}
          onChange={e => { setCardFilter(e.target.value); setSelectedPeriods([]); }}
          aria-label="Filtrar por tarjeta"
          style={{ ...filterSel, borderColor: cardFilter !== 'Todas' ? C.accent : C.border }}
        >
          {cardOpts.map(c => <option key={c} value={c}>{c === 'Todas' ? 'Todas las tarjetas' : c}</option>)}
        </select>
        <div style={{ display:'flex', gap:'0.3rem' }}>
          {([['date', 'Fecha'], ['amount-desc', 'Mayor $'], ['amount-asc', 'Menor $']] as const).map(([val, label]) => {
            const active = sortOrder === val;
            return (
              <button
                key={val}
                onClick={() => setSortOrder(val)}
                style={{ padding:'0.4rem 0.7rem', fontSize:'0.75rem', borderRadius:'999px', border:'1px solid', cursor:'pointer', fontFamily:F, fontWeight:active ? 800 : 500, background:active ? C.navy : 'transparent', borderColor:active ? C.navy : C.border, color:active ? C.onNavy : C.navy, whiteSpace:'nowrap' }}
              >
                {label}
              </button>
            );
          })}
        </div>
      </div>

      {filterChips}

      {showExpMatches && (
        <div style={{ marginBottom:'0.75rem' }}>
          <div style={{ fontWeight:700, fontSize:'0.75rem', color:C.textMuted, marginBottom:'0.35rem' }}>
            {expenseMatches.length} gasto{expenseMatches.length !== 1 ? 's' : ''} encontrado{expenseMatches.length !== 1 ? 's' : ''}
          </div>
          <Card style={{ padding:0, overflow:'hidden' }}>
            <div style={{ maxHeight:'320px', overflowY:'auto' }}>
              <ExpenseList expenses={applySort(expenseMatches)} onDelete={requestDelete} onEdit={setEditingExpense} />
            </div>
          </Card>
        </div>
      )}

      {allSorted.length > 3 && (
        <div style={{ marginBottom:'0.6rem' }}>
          <div style={{ fontSize:'0.7rem', color:C.textMuted, marginBottom:'0.3rem', fontWeight:700 }}>
            {hasSelection ? selectedPeriods.length + ' período(s) seleccionado(s)' : 'Períodos' + (searchLower ? ' (filtrados por nombre)' : '')}
          </div>
          <ScrollFilter items={filteredPeriods} selected={selectedPeriods} onSelect={toggleSelect} multi />
          {hasSelection && (
            <button onClick={() => setSelectedPeriods([])} style={{ background:'transparent', border:'1px solid '+C.accent, borderRadius:'999px', padding:'0.2rem 0.65rem', fontSize:'0.7rem', color:C.accent, cursor:'pointer', fontFamily:F, fontWeight:700, marginTop:'0.3rem' }}>
              ✕ Limpiar selección
            </button>
          )}
        </div>
      )}

      {/* Web: grilla con los ciclos (ancho) y los pagos al lado. Los ciclos van
          en celda "sin caja": en 'panel' cada ciclo ya es su propia tarjeta. */}
      {isDesktop ? (
        (ciclosSection || paymentsSection) && (
          <BentoAuto items={[
            ...(ciclosSection   ? [{ key:'ciclos', node:ciclosSection,   w:2 as const, bare:true }] : []),
            ...(paymentsSection ? [{ key:'pagos',  node:paymentsSection }] : []),
          ]} />
        )
      ) : (
        <>
          {ciclosSection}
          {paymentsSection}
        </>
      )}
    </div>
  );
}
