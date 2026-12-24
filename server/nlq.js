// Keyword-based stand-in for VDA's NLQ service. It only answers what it can map to a governed measure.
import { DIMENSIONS, MEASURES, table, canMeasure, canGroup } from './engine.js';
const METRICS = [
  ['lossRatio', /loss ratio|claims ratio|profitab/], ['settleDays', /settle(ment)? (time|days)|turnaround|\btat\b|how long|days to settle|slowest|fastest/],
  ['avgClaim', /(average|avg|mean) (claim|amount|size)|claim size/], ['fraudAlerts', /fraud|suspicious/], ['openClaims', /open claim|pending claim|outstanding claim/],
  ['incurred', /incurred|claims? (amount|cost|value|paid)|payout/], ['premium', /premium|gwp|revenue|business/], ['policies', /polic(y|ies)/], ['claims', /claims?/],
];
const DIMS = [['month', /month|trend|over time/], ['region', /region|zone/], ['branch', /branch|office/], ['lob', /line of business|\blobs?\b|product|line-wise/], ['tpa', /\btpas?\b/], ['status', /status/]];
const MONTH_NAMES = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
export const inr = (n) => (n >= 1e7 ? `₹${(n / 1e7).toFixed(2)} crore` : n >= 1e5 ? `₹${(n / 1e5).toFixed(2)} lakh` : `₹${Math.round(n).toLocaleString('en-IN')}`);
export const show = (n, unit) => (n == null ? 'no data' : unit === 'inr' ? inr(n) : unit === 'pct' ? `${n.toFixed(1)}%` : unit === 'days' ? `${n.toFixed(1)} days` : Math.round(n).toLocaleString('en-IN'));
export const monthName = (m) => `${MONTH_NAMES[+m.slice(5) - 1].slice(0, 3).replace(/^./, (x) => x.toUpperCase())} ${m.slice(0, 4)}`;

export function ask(question, scope, content) {
  const q = question.toLowerCase();
  const measure = METRICS.find(([, re]) => re.test(q))?.[0];
  if (!measure) return { understood: false, answer: 'I could not match that to a governed measure. Try asking about premium, policies, claims, loss ratio, settlement time, open claims or fraud alerts.' };
  if (!canMeasure(content, measure)) return { understood: false, denied: true, answer: `Your role does not include ${MEASURES[measure].label.toLowerCase()} data.` };
  const filters = {};
  for (const d of ['region', 'branch', 'lob', 'tpa', 'status']) {
    const v = DIMENSIONS[d].values.find((x) => new RegExp(`\\b${x.toLowerCase()}\\b`).test(q));
    if (v) filters[d] = v;
  }
  MONTH_NAMES.forEach((n, i) => {
    const re = n === 'may' ? /\b(in|for|during) may\b/ : new RegExp(`\\b${n}\\b`);
    if (re.test(q)) filters.month = DIMENSIONS.month.values.find((m) => +m.slice(5) === i + 1);
  });
  for (const [k, v] of Object.entries(scope)) if (filters[k] && filters[k] !== v) return { understood: false, denied: true, answer: `${filters[k]} is outside your data scope. You can ask about ${v}.` };
  const wanted = DIMS.filter(([d, re]) => re.test(q) && !filters[d]).map(([d]) => d);
  const by = wanted[0] || ['lob', 'region', 'month'].find((d) => !filters[d]) || 'branch';
  if (!canGroup(content, by) || (filters.tpa && !canGroup(content, 'tpa'))) return { understood: false, denied: true, answer: 'Your role does not include TPA data.' };
  const top = q.match(/\b(top|bottom|lowest|highest)\s+(\d+)/);
  const sort = /lowest|bottom|least|fastest|best loss/.test(q) ? 'asc' : 'desc';
  const res = table({ by, measures: [measure], filters, limit: top ? Math.min(12, Math.max(1, +top[2])) : undefined, sort }, scope);
  const { label, unit } = MEASURES[measure];
  if (!res.rows.length) return { understood: true, answer: 'There is no matching data in the sample period.', result: res };
  const ranked = res.rows.filter((x) => x[measure] != null).sort((a, b) => (b[measure] - a[measure]) * (sort === 'asc' ? -1 : 1));
  const name = (x) => (by === 'month' ? monthName(x[by]) : x[by]);
  const f = Object.entries(filters).map(([k, v]) => (k === 'month' ? monthName(v) : v)).join(', ');
  const lead = `${label}${f ? ` for ${f}` : ''}: ${show(res.total[measure], unit)} overall.`;
  return { understood: true, answer: ranked.length ? `${lead} ${name(ranked[0])} is ${sort === 'asc' ? 'lowest' : 'highest'} at ${show(ranked[0][measure], unit)}.` : lead, result: res, chart: by === 'month' && !top ? 'line' : 'bar' };
}
