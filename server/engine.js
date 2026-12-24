import { claims, policies, MONTHS, REGIONS, LOBS, BRANCHES, TPAS, STATUSES } from './data.js';

const sum = (a, f) => a.reduce((s, x) => s + f(x), 0);
const incurred = (c) => sum(c.filter((x) => x.status !== 'Rejected'), (x) => x.amount);
export const FRAUD_THRESHOLD = 70;

export const MEASURES = {
  premium: { label: 'Premium', unit: 'inr', policy: true, fn: (c, p) => sum(p, (x) => x.premium) },
  policies: { label: 'Policies', unit: 'count', policy: true, fn: (c, p) => p.length },
  claims: { label: 'Claims', unit: 'count', fn: (c) => c.length },
  incurred: { label: 'Claims incurred', unit: 'inr', fn: incurred },
  lossRatio: { label: 'Loss ratio', unit: 'pct', policy: true, fn: (c, p) => { const d = sum(p, (x) => x.premium); return d ? (incurred(c) / d) * 100 : null; } },
  avgClaim: { label: 'Average claim', unit: 'inr', fn: (c) => (c.length ? sum(c, (x) => x.amount) / c.length : null) },
  settleDays: { label: 'Average days to settle', unit: 'days', fn: (c) => { const s = c.filter((x) => x.settleDays); return s.length ? sum(s, (x) => x.settleDays) / s.length : null; } },
  openClaims: { label: 'Open claims', unit: 'count', fn: (c) => c.filter(isOpen).length },
  fraudAlerts: { label: 'Fraud alerts', unit: 'count', fn: (c) => c.filter((x) => x.fraudScore >= FRAUD_THRESHOLD).length },
};
export const DIMENSIONS = {
  month: { label: 'Month', values: MONTHS }, region: { label: 'Region', values: REGIONS },
  branch: { label: 'Branch', values: Object.keys(BRANCHES) }, lob: { label: 'Line of business', values: LOBS },
  tpa: { label: 'TPA', values: TPAS }, status: { label: 'Claim status', values: STATUSES },
};
export const isOpen = (c) => c.status === 'Under review' || c.status === 'Pending documents';
export class QueryError extends Error {}
export const has = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);

/** Data areas that unlock each measure and grouping. Used by NLQ and the Analytics Workbench. */
export const canMeasure = (content, id) => (['premium', 'policies'].includes(id) ? ['business'] : id === 'lossRatio' ? ['business', 'risk'] : id === 'fraudAlerts' ? ['fraud'] : ['claims']).some((a) => content.includes(a));
export const canGroup = (content, id) => id !== 'tpa' || content.includes('tpa');

const PREP = {
  excludeRejected: { label: 'Exclude rejected claims', apply: (c) => c.filter((x) => x.status !== 'Rejected') },
  completeOnly: { label: 'Exclude claims with missing documents', apply: (c) => c.filter((x) => !x.docsMissing) },
  capLarge: {
    label: 'Cap amounts at the 99th percentile', apply: (c) => {
      if (!c.length) return c;
      const cap = c.map((x) => x.amount).sort((a, b) => a - b)[Math.floor((c.length - 1) * 0.99)];
      return c.map((x) => (x.amount > cap ? { ...x, amount: cap } : x));
    },
  },
};
export const PREP_OPTIONS = Object.entries(PREP).map(([id, p]) => ({ id, label: p.label }));

const matcher = (f) => (x) => Object.entries(f).every(([k, v]) => !v || x[k] === v);
/** Scope is applied last, so no filter supplied by a user can widen it. */
export function rows(filters = {}, scope = {}) {
  const f = {};
  for (const [k, v] of Object.entries(filters)) {
    if (!v) continue;
    if (!has(DIMENSIONS, k) || !DIMENSIONS[k].values.includes(v)) throw new QueryError(`Unknown filter: ${k}`);
    f[k] = v;
  }
  const { status, ...shared } = f;
  return {
    c: claims.filter(matcher(f)).filter(matcher(scope)),
    p: policies.filter(matcher(shared)).filter(matcher(scope)), hasStatus: !!status,
  };
}

export function table({ by, measures, filters = {}, prep = [], limit, sort }, scope = {}) {
  if (!has(DIMENSIONS, by)) throw new QueryError('Choose a valid grouping.');
  if (!Array.isArray(measures) || !measures.length || measures.some((m) => !has(MEASURES, m))) throw new QueryError('Choose a valid measure.');
  let { c, p, hasStatus } = rows(filters, scope);
  if ((by === 'status' || hasStatus) && measures.some((m) => MEASURES[m].policy)) throw new QueryError('Premium, policies and loss ratio are policy figures, so they cannot be split by claim status.');
  const rowsBefore = c.length;
  for (const id of Array.isArray(prep) ? prep : []) if (has(PREP, id)) c = PREP[id].apply(c);
  const usesPolicies = measures.some((m) => MEASURES[m].policy);
  let out = DIMENSIONS[by].values.map((v) => {
    const cc = c.filter((x) => x[by] === v), pp = p.filter((x) => x[by] === v);
    return { empty: !cc.length && !(usesPolicies && pp.length), row: { [by]: v, ...Object.fromEntries(measures.map((m) => [m, MEASURES[m].fn(cc, pp)])) } };
  }).filter((x) => !x.empty).map((x) => x.row);
  if (by !== 'month' || limit) out.sort((a, b) => ((b[measures[0]] ?? -1) - (a[measures[0]] ?? -1)) * (sort === 'asc' ? -1 : 1));
  if (limit) out = out.slice(0, limit);
  return {
    columns: [{ key: by, label: DIMENSIONS[by].label, unit: by === 'month' ? 'month' : 'text' }, ...measures.map((m) => ({ key: m, label: MEASURES[m].label, unit: MEASURES[m].unit }))],
    rows: out, total: Object.fromEntries(measures.map((m) => [m, MEASURES[m].fn(c, p)])),
    rowsBefore, rowsAfter: c.length,
  };
}
