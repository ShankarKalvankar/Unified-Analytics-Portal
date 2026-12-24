// Deterministic, entirely fictional sample data. Every figure in the demo derives from these rows.
function rng(seed) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const r = rng(20261224);
const pick = (a) => a[Math.floor(r() * a.length)];
const weighted = (pairs) => {
  let x = r() * pairs.reduce((s, p) => s + p[1], 0);
  for (const [v, w] of pairs) if ((x -= w) <= 0) return v;
  return pairs.at(-1)[0];
};
const normal = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());

export const MONTHS = ['2025-12', ...Array.from({ length: 11 }, (_, i) => `2026-${String(i + 1).padStart(2, '0')}`)];
export const BRANCHES = {
  Delhi: 'North', Chandigarh: 'North', Mumbai: 'West', Ahmedabad: 'West',
  Chennai: 'South', Bengaluru: 'South', Kolkata: 'East', Guwahati: 'East',
};
export const REGIONS = ['North', 'West', 'South', 'East'];
export const LOBS = ['Motor', 'Health', 'Fire', 'Marine', 'Miscellaneous'];
export const TPAS = ['Sample TPA A', 'Sample TPA B', 'Sample TPA C'];
export const STATUSES = ['Settled', 'Under review', 'Pending documents', 'Rejected'];

const FIRST = ['Aarav', 'Meera', 'Rohan', 'Kavya', 'Imran', 'Ananya', 'Vikas', 'Priya', 'Joseph', 'Sunita', 'Harpreet', 'Nikhil', 'Farah', 'Deepak', 'Lakshmi', 'Arjun'];
const LAST = ['Sharma', 'Iyer', 'Das', 'Patel', 'Khan', 'Reddy', 'Singh', 'Bose', 'Nair', 'Gupta', 'Fernandes', 'Kulkarni', 'Borah', 'Mehta'];
const branchWeights = [['Delhi', 18], ['Chandigarh', 9], ['Mumbai', 21], ['Ahmedabad', 12], ['Chennai', 13], ['Bengaluru', 14], ['Kolkata', 9], ['Guwahati', 5]];

export const agents = Array.from({ length: 40 }, (_, i) => ({
  id: `AG${101 + i}`, name: `${pick(FIRST)} ${pick(LAST)}`,
  branch: i < 8 ? Object.keys(BRANCHES)[i] : weighted(branchWeights),
}));
export const customers = [];
export const policies = [];
for (let i = 0; i < 1500; i++) {
  const branch = weighted(branchWeights);
  const agent = pick(agents.filter((a) => a.branch === branch));
  const c = { id: `C${10001 + i}`, name: `${pick(FIRST)} ${pick(LAST)}`, mobile: `00000 ${String(10000 + i)}`, branch, region: BRANCHES[branch], agentId: agent.id, since: 2012 + Math.floor(r() * 13) };
  // Seed a few duplicate records for the MDM check to find.
  if (i > 100 && r() < 0.025) { const d = pick(customers.filter((x) => x.branch === branch)); c.name = d.name; c.mobile = d.mobile; }
  customers.push(c);
  const n = weighted([[1, 55], [2, 30], [3, 15]]);
  for (let k = 0; k < n; k++) {
    const lob = weighted([['Motor', 42], ['Health', 32], ['Fire', 9], ['Marine', 6], ['Miscellaneous', 11]]);
    policies.push({
      id: `P${200001 + policies.length}`, customerId: c.id, agentId: agent.id, branch, region: c.region, lob,
      tpa: lob === 'Health' ? pick(TPAS) : null, month: pick(MONTHS), premium: 0.6 + r() * 0.8,
    });
  }
}

const MEDIAN = { Motor: 48000, Health: 76000, Fire: 310000, Marine: 220000, Miscellaneous: 64000 };
const SPEED = { Motor: 19, Health: 11, Fire: 42, Marine: 34, Miscellaneous: 24 };
export const claims = Array.from({ length: 1800 }, (_, i) => {
  const p = pick(policies);
  const m = Math.floor(r() * 12);
  const recent = m >= 9;
  const status = weighted(recent
    ? [['Settled', 42], ['Under review', 32], ['Pending documents', 20], ['Rejected', 6]]
    : [['Settled', 86], ['Under review', 4], ['Pending documents', 2], ['Rejected', 8]]);
  const reportDelay = Math.floor(-Math.log(1 - r()) * 6);
  const priorClaims = weighted([[0, 60], [1, 22], [2, 11], [3, 5], [4, 2]]);
  const docsMissing = status === 'Pending documents' || r() < 0.09;
  const policyAgeDays = Math.floor(r() * 365);
  const size = normal() * 0.65;
  const latent = -5 + reportDelay * 0.13 + priorClaims * 0.75 + (docsMissing ? 1 : 0) + (policyAgeDays < 30 ? 1.6 : 0) + size * 0.7;
  const probability = 1 / (1 + Math.exp(-latent));
  return {
    id: `CL${500001 + i}`, policyId: p.id, customerId: p.customerId, agentId: p.agentId, branch: p.branch, region: p.region, lob: p.lob, tpa: p.tpa,
    month: MONTHS[m], date: `${MONTHS[m]}-${String(1 + Math.floor(r() * 28)).padStart(2, '0')}`,
    amount: Math.round((MEDIAN[p.lob] * Math.exp(size)) / 100) * 100, status,
    settleDays: status === 'Settled' ? Math.max(2, Math.round(SPEED[p.lob] * (0.6 + r() * 0.9) * (p.tpa === TPAS[2] ? 1.35 : 1))) : null,
    reportDelay, priorClaims, docsMissing, policyAgeDays,
    fraudScore: Math.max(1, Math.min(99, Math.round(100 / (1 + Math.exp(-(latent + 2.6 + normal() * 0.35)))))),
    confirmedFraud: r() < probability,
  };
});

// Scale premiums so each line lands on a plausible sample loss ratio.
const TARGET = { Motor: 0.82, Health: 0.91, Fire: 0.55, Marine: 0.6, Miscellaneous: 0.58 };
for (const lob of LOBS) {
  const incurred = claims.filter((c) => c.lob === lob && c.status !== 'Rejected').reduce((s, c) => s + c.amount, 0);
  const own = policies.filter((p) => p.lob === lob);
  const k = incurred / TARGET[lob] / own.reduce((s, p) => s + p.premium, 0);
  own.forEach((p) => { p.premium = Math.round(p.premium * k); });
}
export const customerById = new Map(customers.map((c) => [c.id, c]));
export const agentById = new Map(agents.map((a) => [a.id, a]));
