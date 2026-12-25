# OICL Unified Analytics Portal: clickable demo

One role-governed entry point for reports, dashboards, analytics and AI. **All people, TPAs and figures are fictional, and every external system is simulated.**

## Run it
Needs Node.js 22.12 or later. Double-click `start-demo.bat`, or run:

```
npm start
```

This installs packages on the first run, rebuilds the screens if they changed, starts the portal and opens http://localhost:4000. While it runs, saved code changes are applied within a few seconds: refresh the browser to see them, without signing in again. To stop it, press Ctrl+C or run `npm stop` in any terminal.

Sign in as the administrator: username `admin`, password `Admin@123`. The super user is `superuser`, password `Super@123`. Change both passwords under User & Access Management.

## Accounts
Only the administrator and the super user can sign in at first. The other sample users have no credentials until one of them opens **Modify user** and gives them a username and password.

- When the administrator adds, modifies, suspends or deletes a user, it becomes a request under **Approval Requests**. Nothing changes until the super user approves it; then it is made automatically and the request shows Complete. Only the super user sees that page.
- A suspended user is signed out and cannot sign in until someone clicks **Activate**. Their account and settings are kept. Activating also needs approval.
- The super user's own changes apply at once, and the super user can also approve AI agent actions from any user.
- Changes under **Roles and permissions** apply at once and need no approval.

- Users, roles and permissions are saved in `data/access.json` and survive a restart. Passwords are stored as salted hashes.
- People stay signed in when the portal restarts, for up to 8 hours or until they close the browser tab.
- Activity (audit trail, agent runs) clears on restart, and when server code changes.
- Five wrong passwords lock an account for 5 minutes. Resetting its password unlocks it.
- Administrator password lost: stop the portal, delete `data/access.json`, and start again. This removes every account you created.

## PostgreSQL storage
Set `DATABASE_URL` in the environment or in a `.env` file to keep everything in PostgreSQL: users, roles, approval requests, sign-ins, audit trail, agent runs and models. Tables are created on the first start, and an empty database is filled from `data/access.json` if it exists. From then on the database is used and the JSON file is ignored, so the notes above about that file and about activity clearing on restart no longer apply.

To reset a lost administrator password, stop the portal, empty the tables (`TRUNCATE users, roles, requests, sessions`) and remove `data/access.json` so old accounts are not imported again. Run one portal per database. To run the database test, set `TEST_DATABASE_URL` to an empty, disposable database.

## Suggested walkthrough
1. **Any user**: the sidebar shows only the sections of their role. Opening Reports, Dashboards, Copilot, AI Agent Studio or AI Workbench shows "Redirecting to ...".
2. **Administrator**: add, modify, suspend or delete a user. It goes for approval.
3. **Super User**: approve it under Approval Requests. The change is made and the request shows Complete.
4. **Administrator**: change a box under Roles and permissions; that user's sidebar changes. Then open the audit trail.

## Where each item in the slides and write-up appears
| Source item | In the demo |
|---|---|
| Reports; Dashboards | Two separate modules |
| NLQ | Copilot |
| Analytics Workbench | Not included |
| AI Agents / Agentic AI, Generative AI, Intelligent Automation | AI Agent Studio |
| AI Security | No separate screen |
| User & Access Management (RBAC), monitoring and audit | User & Access Management |
| Fraud, Risk, Customer360 / Agent360, Data Governance, Data Quality, MDM | Dashboards |
| AI / ML model development | AI Workbench |
| AD / SSO / ZTNA / MFA | Username and password are real; AD, SSO, ZTNA and MFA are not connected |

The role-to-module mapping is a proposal to confirm with OICL. The Administrator has every module so one person can present the whole demo; a live system should separate those duties.

## What is simulated
- **Reports, Dashboards, Copilot, AI Agent Studio and AI Workbench** show only "Redirecting to ...". Each will open another system once it is connected.
- **Sign-in** checks real passwords, but there is no HTTPS and no MFA, so the server accepts connections from this computer only, unless `HOST=0.0.0.0` is set in the environment or in `.env`. Do that only behind a firewall that limits who can connect, and change the default passwords first.
- **Sample data**: the server still has fictional data and sample APIs for the five sections, but no screen shows them.

## Code
- `server/app.js`: API and access checks
- `server/auth.js`: password hashing and credential rules
- `server/store.js`: roles, users, audit trail and checks on AI questions
- `server/db.js`: PostgreSQL storage
- `server/data.js`, `engine.js`: sample data and calculations
- `server/nlq.js`, `ai.js`, `content.js`: stand-ins for VDA and the AI platform
- `client/src/`: React interface
- `client/src/brand.js`: set the official logo paths here, then run `npm run build`

Run the tests with `npm test`.
