# OICL Unified Analytics Portal: clickable demo

One role-governed entry point for reports, dashboards, analytics and AI. **All people, TPAs and figures are fictional, and every external system is simulated.**

## Run it
Needs Node.js 22.12 or later. Double-click `start-demo.bat`, or run:

```
npm start
```

This installs packages on the first run, rebuilds the screens if they changed, starts the portal and opens http://localhost:4000. While it runs, saved code changes are applied within a few seconds: refresh the browser to see them, without signing in again. To stop it, press Ctrl+C or run `npm stop` in any terminal.

Sign in as the administrator: username `admin`, password `Admin@123`. Change this password under User & Access Management.

## Accounts
Only the administrator can sign in at first. The other sample users have no credentials until the administrator clicks **Edit** and gives them a username and password, or adds a new user.

- Users, roles and permissions are saved in `data/access.json` and survive a restart. Passwords are stored as salted hashes.
- People stay signed in when the portal restarts, for up to 8 hours or until they close the browser tab.
- Activity (audit trail, agent runs) clears on restart, and when server code changes.
- Five wrong passwords lock an account for 5 minutes. Resetting its password unlocks it.
- Administrator password lost: stop the portal, delete `data/access.json`, and start again. This removes every account you created.

## Suggested walkthrough
Give these users a username and password first (**Edit**).

1. **Data User (Mumbai)**: only Reports and Dashboards appear, with Mumbai data only.
2. **Data User for a TPA**: sees only its own health claims, with customer names hidden and no export.
3. **Actuary**: gains NLQ, the Analytics Workbench and the AI Agent Studio. Ask "Top 3 branches by premium".
4. **Data Scientist**: train and register a model in the AI Workbench.
5. **Administrator**: run the Fraud investigation agent, then approve the referral. Grant NLQ to Data User; it applies immediately. Then open the audit trail.

## Where each item in the slides and write-up appears
| Source item | In the demo |
|---|---|
| Reports; Dashboards | Two separate modules |
| NLQ; Analytics Workbench; AI Workbench | One module each |
| AI Agents / Agentic AI, Generative AI, Intelligent Automation | AI Agent Studio |
| AI Security | Checks on every NLQ question; no separate screen |
| User & Access Management (RBAC), monitoring and audit | User & Access Management |
| Fraud, Risk, Customer360 / Agent360, Data Governance, Data Quality, MDM | Dashboards |
| AI / ML model development | AI Workbench |
| AD / SSO / ZTNA / MFA | Username and password are real; AD, SSO, ZTNA and MFA are not connected |

The role-to-module mapping is a proposal to confirm with OICL. The Administrator has every module so one person can present the whole demo; a live system should separate those duties.

## What is simulated
- **Sign-in** checks real passwords, but there is no HTTPS and no MFA, so the server accepts connections from this computer only. Do not host it as it is.
- **NLQ** matches keywords. It does not use a language model.
- **AI Agent Studio** agents follow fixed rules on the sample data. Approving an action changes nothing outside the demo.
- **AI Workbench** trains a real logistic regression, but on fictional claims.

## Code
- `server/app.js`: API and access checks
- `server/auth.js`: password hashing and credential rules
- `server/store.js`: roles, users, audit trail and checks on AI questions
- `server/data.js`, `engine.js`: sample data and calculations
- `server/nlq.js`, `ai.js`, `content.js`: stand-ins for VDA and the AI platform
- `client/src/`: React interface
- `client/src/brand.js`: set the official logo paths here, then run `npm run build`

Run the tests with `npm test`.
