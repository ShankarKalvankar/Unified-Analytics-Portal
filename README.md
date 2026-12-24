# OICL Unified Analytics Portal: clickable demo

One role-governed entry point for reports, dashboards, analytics and AI. **All people, TPAs and figures are fictional, and every external system is simulated.**

## Run it
Needs Node.js 20.19 or later. Double-click `start-demo.bat`, or run:

```
npm install
npm run demo
```

Open http://localhost:4000 and sign in as the administrator: username `admin`, password `Admin@123`. At the first login, scan the QR code with Microsoft Authenticator or Google Authenticator. Change this password under User & Access Management.

## Accounts
Only the administrator can sign in at first. The other sample users have no credentials until the administrator clicks **Edit** and gives them a username and password, or adds a new user.

- Users, roles and permissions are saved in `data/access.json` and survive a restart. Passwords are stored as salted hashes.
- Activity (audit trail, agent runs) clears on restart. **Reset demo** clears it too and restores default permissions, but keeps user accounts.
- Five wrong passwords lock an account for 5 minutes. Resetting its password unlocks it.
- **MFA** is on for everyone. Each user links a phone at first login. The administrator can turn it off for a user, or use **Reset MFA** when a phone is lost.
- Five wrong MFA codes lock the account for 5 minutes. Keep the time on the laptop and phones set to automatic.
- Administrator lost their phone: stop the portal and run `npm run reset-mfa -- admin`.
- Administrator password lost: stop the portal, delete `data/access.json`, and start again. This removes every account you created.

## Suggested walkthrough
Give these users a username and password first (**Edit**).

1. **Branch Manager (Mumbai)**: only Reports and Dashboards appear, with Mumbai data only.
2. **TPA User**: sees only its own health claims, with customer names hidden and no export.
3. **Actuary**: gains NLQ and the Analytics Workbench. Ask "Top 3 branches by premium".
4. **Claims & Fraud Officer**: run the Fraud investigation agent, then approve the referral.
5. **Data Scientist**: train and register a model in the AI Workbench.
6. **Portal Administrator**: grant NLQ to Branch Manager. It applies immediately. Then open the audit trail.

## Where each item in the slides and write-up appears
| Source item | In the demo |
|---|---|
| Reports; Dashboards | Two separate modules |
| NLQ; Analytics Workbench; AI Workbench | One module each |
| AI Agents / Agentic AI, Generative AI, Intelligent Automation | AI Agents |
| AI Security | AI Security module |
| User & Access Management (RBAC), monitoring and audit | User & Access Management |
| Fraud, Risk, Customer360 / Agent360, Data Governance, Data Quality, MDM | Dashboards |
| AI / ML model development | AI Workbench |
| AD / SSO / ZTNA / MFA | Username, password and authenticator app code are real; AD, SSO and ZTNA are not connected |
| API Gateway, VDA, Lakehouse, source systems, GCC infrastructure, security pillars | Solution Map (illustration only) |

The role-to-module mapping is a proposal to confirm with OICL. The Administrator has every module so one person can present the whole demo; a live system should separate those duties.

## What is simulated
- **Sign-in** checks real passwords and authenticator codes, but there is no HTTPS and the MFA keys in `data/access.json` are not encrypted, so the server accepts connections from this computer only. Do not host it as it is.
- **NLQ** matches keywords. It does not use a language model.
- **AI Agents** follow fixed rules on the sample data. Approving an action changes nothing outside the demo.
- **AI Workbench** trains a real logistic regression, but on fictional claims.

## Code
- `server/app.js`: API and access checks
- `server/auth.js`: password hashing and credential rules
- `server/mfa.js`: authenticator codes and QR code
- `server/store.js`: roles, users, audit trail and guardrails
- `server/data.js`, `engine.js`: sample data and calculations
- `server/nlq.js`, `ai.js`, `content.js`: stand-ins for VDA and the AI platform
- `client/src/`: React interface
- `client/src/brand.js`: set the official logo paths here, then run `npm run build`

Run the tests with `npm test`.
