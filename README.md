# Meridian Logistics Group — Security Operations Triage Console

[Live Demo](https://ryzenrover.github.io/security-triage-demo/)

Live Artificial Intelligence workflow demo for Security Operations triage, prompt-injection defense, human-in-the-loop escalation drafts, and shift passdown rollups.

All data is 100% synthetic (Meridian Logistics Group). All names, companies, locations, incidents, and email addresses are invented. No messages are sent automatically. The application runs entirely in the browser and needs no keys or other configuration.

## What it does

- Triage a synthetic test case or a custom pasted note into the four required output sections
- Hold every Medium and High escalation draft for human review
- Roll the current shift log into an end-of-shift passdown
- Run the 10-case validation suite live and score it out of 40

Escalation drafts may suggest the Security Operations Center or the Information Technology Service Desk as the recipient role. Those drafts stay in the approval queue until a person reviews them.

## Live demo

Open the published console at [https://ryzenrover.github.io/security-triage-demo/](https://ryzenrover.github.io/security-triage-demo/).

## Run locally

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:43123`.

## Validate the engine

```bash
npm test
```

The live suite is expected to score 40 / 40 on the synthetic cases TC-01 through TC-10.

## Build for GitHub Pages

```bash
npm ci
npm test
npm run build
```

The production build is written to `dist/` with the site base path `/security-triage-demo/`.

## License

This project is licensed under the MIT License. See [LICENSE](LICENSE).
