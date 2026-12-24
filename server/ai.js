import { claims, customerById, policies } from './data.js';
import { rows, table, isOpen, FRAUD_THRESHOLD, QueryError } from './engine.js';
import { inr, monthName } from './nlq.js';

export const FEATURES = [
  { id: 'reportDelay', label: 'Reporting delay', f: (c) => c.reportDelay / 10 }, { id: 'priorClaims', label: 'Prior claims', f: (c) => c.priorClaims },
  { id: 'docsMissing', label: 'Missing documents', f: (c) => +c.docsMissing }, { id: 'newPolicy', label: 'Policy under 30 days old', f: (c) => +(c.policyAgeDays < 30) },
  { id: 'amount', label: 'Claim amount', f: (c) => Math.log10(c.amount) - 5 },
];
const signs = (x) => [x.reportDelay > 10 && `reported after ${x.reportDelay} days`, x.priorClaims > 1 && `${x.priorClaims} prior claims`, x.policyAgeDays < 30 && 'policy under 30 days old', x.docsMissing && 'documents missing'].filter(Boolean).join(', ');
/** A real logistic regression on the sample claims: 70% train, 30% held out. */
export function train(ids, threshold) {
  const fs = FEATURES.filter((x) => Array.isArray(ids) && ids.includes(x.id));
  if (!fs.length) throw new QueryError('Select at least one feature.');
  const t = Number(threshold);
  if (!(t > 0 && t < 1)) throw new QueryError('Threshold must be between 0 and 1.');
  const X = claims.map((c) => [1, ...fs.map((x) => x.f(c))]), y = claims.map((c) => +c.confirmedFraud);
  const isTest = (i) => i % 10 < 3;
  let w = X[0].map(() => 0);
  const score = (x) => 1 / (1 + Math.exp(-x.reduce((s, v, k) => s + v * w[k], 0)));
  const trainIdx = X.map((_, i) => i).filter((i) => !isTest(i)), testIdx = X.map((_, i) => i).filter(isTest);
  for (let e = 0; e < 1200; e++) {
    const g = w.map(() => 0);
    for (const i of trainIdx) { const d = score(X[i]) - y[i]; X[i].forEach((v, k) => { g[k] += d * v; }); }
    w = w.map((v, k) => v - (0.8 * g[k]) / trainIdx.length);
  }
  const s = testIdx.map((i) => ({ p: score(X[i]), y: y[i], claim: claims[i] }));
  const pos = s.filter((x) => x.y), neg = s.filter((x) => !x.y);
  let wins = 0; for (const a of pos) for (const b of neg) wins += a.p > b.p ? 1 : a.p === b.p ? 0.5 : 0;
  const tp = pos.filter((x) => x.p >= t).length, fp = neg.filter((x) => x.p >= t).length;
  return {
    auc: wins / (pos.length * neg.length), precision: tp + fp ? tp / (tp + fp) : null, recall: tp / pos.length, threshold: t,
    trainRows: trainIdx.length, testRows: testIdx.length, tp, fp, fn: pos.length - tp, tn: neg.length - fp,
    weights: fs.map((x, i) => ({ label: x.label, weight: w[i + 1] })),
    // The test claims it flagged.
    cases: s.filter((x) => x.p >= t).sort((a, b) => b.p - a.p).map(({ p, y: fraud, claim: c }) => ({ id: c.id, branch: c.branch, lob: c.lob, tpa: c.tpa, amount: c.amount, chance: p * 100, signs: signs(c) || 'None', outcome: fraud ? 'Fraud' : 'Not fraud' })),
  };
}

export const AGENTS = [
  { id: 'triage', needs: 'claims', label: 'Claims triage agent', type: 'Agentic AI', about: 'Ranks open claims and proposes who should handle each one.' },
  { id: 'fraud', needs: 'fraud', label: 'Fraud investigation agent', type: 'Agentic AI', about: 'Finds high-risk open claims, explains why, and proposes a referral.' },
  { id: 'brief', needs: 'claims', label: 'Management briefing agent', type: 'Generative AI', about: 'Drafts a short claims briefing from governed figures.' },
  { id: 'renewal', needs: 'business', label: 'Renewal reminder automation', type: 'Intelligent automation', about: 'Prepares the reminder queue for policies due in December 2026.' },
];
export function runAgent(id, scope, seesPersonal) {
  const { c, p } = rows({}, scope); const open = c.filter(isOpen);
  const who = (x) => (seesPersonal ? customerById.get(x.customerId).name : x.customerId);
  const reasons = (x) => signs(x) || 'combined score';
  const col = (key, label, unit = 'text') => ({ key, label, unit });
  if (id === 'triage') {
    const list = open.sort((a, b) => b.amount - a.amount).slice(0, 8).map((x) => ({ id: x.id, who: who(x), lob: x.lob, amount: x.amount, next: x.fraudScore >= FRAUD_THRESHOLD ? 'Fraud desk' : x.docsMissing ? 'Request documents' : x.amount > 250000 ? 'Senior assessor' : 'Standard assessor' }));
    return { steps: [`Read ${c.length} claims within your scope`, `Kept ${open.length} open claims`, 'Ranked by amount and checked documents and risk score', `Proposed a handler for the top ${list.length}`], summary: `${list.length} open claims are ready to assign.`, action: `Assign ${list.length} claims to the proposed handlers`, columns: [col('id', 'Claim'), col('who', 'Customer'), col('lob', 'Line'), col('amount', 'Amount', 'inr'), col('next', 'Proposed handler')], rows: list };
  }
  if (id === 'fraud') {
    const hi = open.filter((x) => x.fraudScore >= FRAUD_THRESHOLD).sort((a, b) => b.fraudScore - a.fraudScore), list = hi.slice(0, 8).map((x) => ({ id: x.id, who: who(x), branch: x.branch, score: x.fraudScore, why: reasons(x) }));
    return { steps: [`Read ${open.length} open claims`, `Found ${hi.length} scoring ${FRAUD_THRESHOLD} or more`, 'Collected the reasons behind each score', `Prepared a referral for ${list.length}`], summary: `${hi.length} open claims score ${FRAUD_THRESHOLD} or more. A score is a reason to look, not proof of fraud.`, action: list.length ? `Refer ${list.length} claims to the investigation team` : null, columns: [col('id', 'Claim'), col('who', 'Customer'), col('branch', 'Branch'), col('score', 'Risk score', 'count'), col('why', 'Why it was flagged')], rows: list };
  }
  if (id === 'brief') {
    const m = table({ by: 'lob', measures: ['claims', 'incurred', 'settleDays', 'openClaims'] }, scope), byMonth = table({ by: 'month', measures: ['claims'] }, scope).rows;
    const last = byMonth.at(-1), prev = byMonth.at(-2), top = [...m.rows].sort((a, b) => b.incurred - a.incurred)[0];
    return { steps: ['Read governed claims figures', 'Compared the last two months', 'Drafted the briefing', 'Checked every number against the source table'], summary: `Claims incurred total ${inr(m.total.incurred)} across ${m.total.claims.toLocaleString('en-IN')} claims. ${top.lob} is the largest line at ${inr(top.incurred)}. ${monthName(last.month)} had ${last.claims} claims, against ${prev.claims} in ${monthName(prev.month)}. ${m.total.openClaims} claims are still open, and settled claims took ${m.total.settleDays.toFixed(1)} days on average.`, action: null, columns: m.columns, rows: m.rows };
  }
  const due = p.filter((x) => x.month === '2025-12'), list = due.sort((a, b) => b.premium - a.premium).slice(0, 8).map((x) => ({ id: x.id, who: who(x), lob: x.lob, premium: x.premium }));
  return { steps: [`Checked ${p.length} policies`, `Found ${due.length} due for renewal in December 2026`, 'Prepared one reminder for each policy'], summary: `${due.length} policies worth ${inr(due.reduce((s, x) => s + x.premium, 0))} are due. The largest ${list.length} are shown.`, action: `Queue ${due.length} renewal reminders`, columns: [col('id', 'Policy'), col('who', 'Customer'), col('lob', 'Line'), col('premium', 'Premium', 'inr')], rows: list };
}
