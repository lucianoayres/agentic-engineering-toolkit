# Security policy

These tools run inside coding agents on your machine and in your CI, so we treat security reports as the highest priority.

## Reporting a vulnerability

Please report vulnerabilities privately through GitHub: on this repository's **Security** tab, choose **Report a vulnerability**. Don't open a public issue.

Include the tool, its version, the agent and version you used, and the steps to reproduce. You'll get an acknowledgement within 3 business days and a fix or a plan within 14 days for confirmed issues.

## Supported versions

The latest release of each tool is supported. Fixes ship as a new patch release of the affected tool.

## What the tools promise

- No telemetry, and no network access unless a tool's README and `tool.yaml` (`network:`) say why it needs it.
- No code downloaded or installed at runtime.
- Each tool lists what it reads in its `tool.yaml` (`reads:`).

CI enforces these on every change; see [security and privacy](docs/security.md). A tool that breaks one of them is a vulnerability: please report it.
