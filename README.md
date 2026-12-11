<div align="center">
  <img src="assets/openprism.png" width="176" height="176" alt="OpenPrism logo, a blue and violet prism splitting a signal">
  <h1>OpenPrism</h1>
  <p><strong>Own your memory. Stay human.</strong></p>
  <p>Local activity and usage analytics for coding agents and devices.</p>
  <p><a href="https://luworks.github.io/openprism/">Browser demo</a> · <a href="#docker-demo">Docker demo</a> · <a href="#quick-start">CLI quick start</a> · <a href="#t3-code-and-orca">T3 Code &amp; Orca</a> · <a href="#what-it-does">Capabilities</a> · <a href="#use-it-in-go">Go library</a> · <a href="#acknowledgments">Acknowledgments</a></p>
</div>

[![OpenPrism network demo showing synthetic devices, direct paths, and relayed traffic](assets/network-demo.png)](https://luworks.github.io/openprism/)

<details>
  <summary>Open the GitHub repository on your phone</summary>
  <a href="https://github.com/luworks/openprism"><img src="assets/openprism-github-qr.png" width="192" height="192" alt="QR code for the OpenPrism GitHub repository"></a>
</details>

## Docker demo

With Docker Compose installed, run the demo from a fresh clone.

```sh
git clone https://github.com/luworks/openprism.git
cd openprism
docker compose up --build --wait
```

Open **http://localhost:8080**. Select a device in **Network**, search for `Atlas` or expand an event in **Activity**, and compare requests, tokens, and cache hits in **Agent usage**. The demo seeds a 16-device network mesh and 14 days of activity and agent usage for three of those devices. All examples are synthetic.

SQLite runs in the Bun app container by default. To try the same demo with Postgres, run:

```sh
docker compose --profile postgres up --build --wait demo-postgres
```

Open **http://localhost:8081**. Compose starts Postgres on its internal network, and each backend persists its seed data in its own named volume. Set `OPENPRISM_PORT` or `OPENPRISM_POSTGRES_PORT` if a demo port is already in use. Stop the containers with `docker compose --profile postgres down`.

The [browser demo](https://luworks.github.io/openprism/) shows the same examples without installing Docker. For local frontend development, run `cd web && bun install --frozen-lockfile && bun run dev`. To run the SQLite-backed build directly with Bun, run `bun run build:database && bun run serve` from `web/` and open **http://localhost:8080**.

## Why OpenPrism?

Coding tools record usage in different formats. Comparing token counts, cache behavior, and timing across tools often means reading raw event logs or building a new parser for each one. OpenPrism gives those records a common shape so you can answer questions about usage with the files already on your machine.

OpenPrism reads the input you select and writes results to standard output. You decide where those results go.

## Quick start

With Go 1.25 or later, try a synthetic session. It works on a machine with no coding-agent logs.

```sh
git clone https://github.com/luworks/openprism.git
cd openprism
go run ./cmd/openprism -source claude-code -input examples/claude.jsonl
```

The sample produces one JSON record with 12 fresh input tokens, 32 cache-read tokens, 8 output tokens, and 2,000 ms of request latency.

To use your own logs, install the CLI and point it at an individual session file.

```sh
go install github.com/luworks/openprism/cmd/openprism@v0.2.0
openprism -source codex -input /path/to/session.jsonl
```

## T3 Code and Orca

After installing OpenPrism, choose the ADE whose local logs you want to scan.

```sh
openprism -ade t3code
openprism -ade orca
```

| ADE | Local sources |
| --- | --- |
| [T3 Code](https://github.com/pingdotgg/t3code) | Codex and Claude Code homes configured in T3 Code provider settings |
| [Orca](https://github.com/stablyai/orca) | Codex account homes and Claude Code profile homes under Orca's app data directory |

Both modes include the standard Codex and Claude Code homes, respect `CODEX_HOME` and `CLAUDE_CONFIG_DIR`, and deduplicate records within a scan. Use `-ade-home /path/to/ade-data` for a custom layout. Run OpenPrism on the machine where the agents write their logs.

Discovery reads plain JSONL logs and gzip or Zstandard archives (`.jsonl.gz`, `.jsonl.zst`, or `.jsonl.zstd`). Codex and Claude Code usage records include an optional `workspace` field with the working directory recorded by the agent. Shared history can include sessions started outside the ADE.

## What it does

| Source | Input | CLI value |
| --- | --- | --- |
| Codex CLI | Session event log (JSONL) | `codex` |
| Claude Code | Session event log (JSONL) | `claude-code` |
| Gemini CLI | Session export (JSON or JSONL) | `gemini` |

- **Read usage as JSONL.** Each record can include the model, token counts, cache usage, and timing when the source provides enough information.
- **Work with the files you pick.** Use `-input` for a file, or omit it to pipe a log through standard input. Both accept plain, gzip, and Zstandard input.
- **Build on the same parsers.** Embed the Go package in a local dashboard, pipeline, or analysis tool.

Output may include workspace paths and session or account identifiers from the input. Use synthetic logs and output in public issues or examples.

## Use it in Go

Import `github.com/luworks/openprism/usage` and call `ParseCodex`, `ParseClaude`, or `ParseGemini` with an `io.Reader`. Your application supplies the input and decides how to store or display the records.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for local tests and the review step before pushing public commits.

## Acknowledgments

These projects informed OpenPrism and the tools we learned from while building it.

- **CLIProxyAPI** inspired our metered API gateway architecture. [CLIProxyAPI](https://github.com/router-for-me/CLIProxyAPI)
- **CLIProxyAPI Management Center** informed the panel's shell and mobile navigation. [Management Center](https://github.com/router-for-me/Cli-Proxy-API-Management-Center)
- **CC Switch** informed the usage and session views. [CC Switch](https://github.com/farion1231/cc-switch)
- **LiteLLM** informed the interaction design of the request detail drawer. [LiteLLM](https://github.com/BerriAI/litellm)
- **Lucide** and **Lobe Icons** provided icon references for the panel. [Lucide](https://lucide.dev/) · [Lobe Icons](https://github.com/lobehub/lobe-icons)
- **OpenTelemetry Collector** shows how to make collection reusable while letting each installation choose its own components and settings. That separation informs how we want OpenPrism to grow. [Distributions](https://opentelemetry.io/docs/concepts/distributions/)
- **Home Assistant** shows how users can extend a shared core through their own configuration and local integrations. [Custom integrations](https://contributors.home-assistant.io/core/integrations/file-structure/)
- **T3 Code** and **Orca** show how teams can run multiple agents inside one development environment. [T3 Code](https://github.com/pingdotgg/t3code) · [Orca](https://github.com/stablyai/orca)
- **OpenClaw** inspired our practice of checking project-specific private strings before publication. [Contribution guide](https://github.com/openclaw/openclaw/blob/main/CONTRIBUTING.md#local-commit-hook)

## License

OpenPrism is released under the [MIT License](LICENSE). See [third-party notices](THIRD_PARTY_NOTICES) for the Zstandard dependency and the [web demo notices](web/public/third-party-notices.txt) for its browser dependencies.
