import { customerById, customers, agents, agentById, policies, claims } from './data.js';
import { table, rows, isOpen, MEASURES, FRAUD_THRESHOLD } from './engine.js';

export const REPORTS = [
  { id: 'monthly', area: 'business', name: 'Monthly business performance', frequency: 'Monthly', by: 'month', measures: ['premium', 'policies', 'claims', 'incurred', 'lossRatio'] },
  { id: 'branch', area: 'business', name: 'Branch performance', frequency: 'Monthly', by: 'branch', measures: ['premium', 'policies', 'claims', 'incurred', 'lossRatio'] },
  { id: 'lob', area: 'business', name: 'Line of business profitability', frequency: 'Quarterly', by: 'lob', measures: ['premium', 'incurred', 'lossRatio', 'avgClaim'] },
  { id: 'settlement', area: 'claims', name: 'Claims settlement turnaround', frequency: 'Weekly', by: 'lob', measures: ['claims', 'openClaims', 'settleDays', 'avgClaim'] },
  { id: 'open', area: 'claims', name: 'Open claims register', frequency: 'Daily', list: isOpen },
  { id: 'tpa', area: 'tpa', name: 'TPA performance scorecard', frequency: 'Monthly', by: 'tpa', measures: ['claims', 'incurred', 'openClaims', 'settleDays'] },
  { id: 'fraud', area: 'fraud', name: 'Fraud alert register', frequency: 'Daily', list: (c) => c.fraudScore >= FRAUD_THRESHOLD, fraud: true },
];
export function runReport(rep, filters, scope, personal) {
  if (rep.by) return table({ by: rep.by, measures: rep.measures, filters }, scope);
  const list = rows(filters, scope).c.filter(rep.list).sort((a, b) => (rep.fraud ? b.fraudScore - a.fraudScore : a.date.localeCompare(b.date)));
  return {
    columns: [['id', 'Claim'], ['date', 'Reported', 'date'], ['customer', 'Customer'], ['branch', 'Branch'], ['lob', 'Line'], ['status', 'Status'], ['amount', 'Amount', 'inr'], ...(rep.fraud ? [['fraudScore', 'Risk score', 'count']] : [])].map(([key, label, unit = 'text']) => ({ key, label, unit })),
    rows: list.map((c) => ({ id: c.id, date: c.date, customer: personal ? customerById.get(c.customerId).name : c.customerId, branch: c.branch, lob: c.lob, status: c.status, amount: c.amount, ...(rep.fraud && { fraudScore: c.fraudScore }) })),
  };
}

export const DASHBOARDS = [
  { id: 'executive', area: 'business', name: 'Business overview' }, { id: 'claims', area: 'claims', name: 'Claims operations' },
  { id: 'fraud', area: 'fraud', name: 'Fraud analytics' }, { id: 'risk', area: 'risk', name: 'Risk analytics' },
  { id: 'customer360', area: 'customer', name: 'Customer 360' }, { id: 'agent360', area: 'customer', name: 'Agent 360' },
  { id: 'governance', area: 'governance', name: 'Data governance & quality' },
];
export function runDashboard(id, filters, scope) {
  if (id === 'governance') return governance();
  const T = (title, by, measures, type = 'bar') => ({ title, type, ...table({ by, measures, filters }, scope) });
  const { c, p } = rows(filters, scope);
  const K = (...ids) => ids.map((m) => ({ label: MEASURES[m].label, unit: MEASURES[m].unit, value: MEASURES[m].fn(c, p) }));
  // A panel that would show a single bar says nothing, so fall back to line of business.
  const place = scope.branch || filters.branch ? null : filters.region ? 'branch' : 'region';
  if (id === 'executive') return { kpis: K('premium', 'policies', 'incurred', 'lossRatio'), panels: [T('Premium and claims incurred by month', 'month', ['premium', 'incurred'], 'line'), T('Loss ratio by line of business', 'lob', ['lossRatio']), T(place ? `Premium by ${place}` : 'Premium by line of business', place || 'lob', ['premium']), ...(place ? [T('Branch loss ratio', 'branch', ['lossRatio'])] : [])] };
  if (id === 'claims') return { kpis: K('claims', 'openClaims', 'settleDays', 'avgClaim'), panels: [T('Claims reported by month', 'month', ['claims'], 'line'), T('Claims by status', 'status', ['claims']), ...(scope.tpa ? [T('Open claims by branch', 'branch', ['openClaims'])] : [T('Average days to settle by line of business', 'lob', ['settleDays'])]), ...(scope.branch || scope.tpa ? [] : [T('Health claims: average days to settle by TPA', 'tpa', ['settleDays'])])] };
  if (id === 'fraud') return { kpis: K('fraudAlerts', 'openClaims', 'claims'), note: `An alert is a claim with a risk score of ${FRAUD_THRESHOLD} or more. It is a reason to look, not proof of fraud.`, panels: [T('Fraud alerts by month', 'month', ['fraudAlerts'], 'line'), T('Fraud alerts by branch', 'branch', ['fraudAlerts']), T('Fraud alerts by line of business', 'lob', ['fraudAlerts'])] };
  return { kpis: K('lossRatio', 'incurred', 'avgClaim'), panels: [T('Loss ratio by month', 'month', ['lossRatio'], 'line'), T('Loss ratio by line of business', 'lob', ['lossRatio']), T('Average claim by line of business', 'lob', ['avgClaim']), T('Loss ratio by branch', 'branch', ['lossRatio'])] };
}
function governance() {
  const pct = (a, f) => (a.filter(f).length / a.length) * 100;
  const names = new Map(); customers.forEach((c) => { const k = `${c.name}|${c.mobile}`; names.set(k, (names.get(k) || 0) + 1); });
  const checks = [
    { check: 'Claims linked to a valid policy', dataset: 'curated.claims', score: pct(claims, (c) => !!c.policyId) },
    { check: 'Claims with complete documents', dataset: 'curated.claims', score: pct(claims, (c) => !c.docsMissing) },
    { check: 'Health policies with a TPA assigned', dataset: 'curated.policies', score: pct(policies.filter((p) => p.lob === 'Health'), (p) => !!p.tpa) },
    { check: 'Customers without a matching name and mobile', dataset: 'mdm.customer', score: pct(customers, (c) => names.get(`${c.name}|${c.mobile}`) === 1) },
  ].sort((a, b) => a.score - b.score);
  const catalogue = [['curated.policies', policies.length, 'Underwriting', 'Internal'], ['curated.claims', claims.length, 'Claims', 'Confidential'], ['mdm.customer', customers.length, 'Data governance', 'Personal data'], ['mdm.agent', agents.length, 'Agency', 'Internal']].map(([dataset, records, owner, classification]) => ({ dataset, records, owner, classification }));
  return {
    kpis: [{ label: 'Governed datasets', unit: 'count', value: catalogue.length }, { label: 'Quality checks', unit: 'count', value: checks.length }, { label: 'Possible duplicate customers (MDM)', unit: 'count', value: customers.filter((c) => names.get(`${c.name}|${c.mobile}`) > 1).length }],
    panels: [{ title: 'Data quality checks', type: 'bar', columns: [{ key: 'check', label: 'Check', unit: 'text' }, { key: 'score', label: 'Records passing', unit: 'pct' }], rows: checks },
      { title: 'Data catalogue', type: 'table', columns: [['dataset', 'Dataset', 'text'], ['records', 'Records', 'count'], ['owner', 'Owner', 'text'], ['classification', 'Classification', 'text']].map(([key, label, unit]) => ({ key, label, unit })), rows: catalogue }],
  };
}

const inScope = (scope) => (x) => !scope.branch || x.branch === scope.branch;
export function search360(kind, q, scope, personal) {
  const s = String(q || '').toLowerCase();
  return (kind === 'customer' ? customers : agents).filter(inScope(scope)).filter((x) => !s || x.id.toLowerCase().includes(s) || ((kind === 'agent' || personal) && x.name.toLowerCase().includes(s))).slice(0, 25)
    .map((x) => ({ id: x.id, name: kind === 'agent' || personal ? x.name : 'Name hidden', branch: x.branch }));
}
export function view360(kind, id, scope, personal) {
  const x = (kind === 'customer' ? customerById : agentById).get(id);
  if (!x || !inScope(scope)(x)) return null;
  const key = kind === 'customer' ? 'customerId' : 'agentId';
  const p = policies.filter((a) => a[key] === id), c = claims.filter((a) => a[key] === id);
  return {
    id, name: kind === 'agent' || personal ? x.name : 'Name hidden', branch: x.branch, region: x.region, since: x.since, mobile: kind === 'customer' ? (personal ? x.mobile : 'Hidden') : undefined,
    agent: kind === 'customer' ? agentById.get(x.agentId).name : undefined,
    kpis: (kind === 'customer' ? ['policies', 'premium', 'claims', 'incurred'] : ['policies', 'premium', 'claims', 'lossRatio']).map((m) => ({ label: MEASURES[m].label, unit: MEASURES[m].unit, value: MEASURES[m].fn(c, p) })),
    policies: p.slice(0, 15).map(({ id, lob, premium, month }) => ({ id, lob, premium, month })),
    claims: c.sort((a, b) => b.date.localeCompare(a.date)).slice(0, 15).map(({ id, lob, date, status, amount }) => ({ id, lob, date, status, amount })),
  };
}
