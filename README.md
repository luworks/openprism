<div align="center">
  <img src="assets/openprism.png" width="176" height="176" alt="OpenPrism logo, a blue and violet prism splitting a signal">
  <h1>OpenPrism</h1>
  <p><strong>Understand how your AI coding tools use tokens.</strong></p>
  <p>Turn local session logs into usage records you can inspect, compare, and build on.</p>
  <p><a href="#quick-start">Quick start</a> · <a href="#what-it-does">Capabilities</a> · <a href="#use-it-in-go">Go library</a> · <a href="#acknowledgments">Acknowledgments</a></p>
</div>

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
go install github.com/luworks/openprism/cmd/openprism@v0.1.0
openprism -source codex -input /path/to/session.jsonl
```

## What it does

| Source | Input | CLI value |
| --- | --- | --- |
| Codex CLI | Session event log (JSONL) | `codex` |
| Claude Code | Session event log (JSONL) | `claude-code` |
| Gemini CLI | Session export (JSON or JSONL) | `gemini` |

- **Read usage as JSONL.** Each record can include the model, token counts, cache usage, and timing when the source provides enough information.
- **Work with the files you pick.** Use `-input` for a file, or omit it to pipe a log through standard input.
- **Build on the same parsers.** Embed the Go package in a local dashboard, pipeline, or analysis tool.

Output may include session and account identifiers from the input. Use synthetic logs and output in public issues or examples.

## Use it in Go

Import `github.com/luworks/openprism/usage` and call `ParseCodex`, `ParseClaude`, or `ParseGemini` with an `io.Reader`. Your application supplies the input and decides how to store or display the records.

## Acknowledgments

- **OpenTelemetry Collector** shows how to make collection reusable while letting each installation choose its own components and settings. That separation informs how we want OpenPrism to grow. [Distributions](https://opentelemetry.io/docs/concepts/distributions/)
- **Home Assistant** shows how users can extend a shared core through their own configuration and local integrations. [Custom integrations](https://contributors.home-assistant.io/core/integrations/file-structure/)
- **T3 Code** shows the value of one interface across several coding tools while using the tools people already run. [T3 Code](https://github.com/pingdotgg/t3code)
- **OpenClaw** inspired our practice of checking project-specific private strings before publication. [Contribution guide](https://github.com/openclaw/openclaw/blob/main/CONTRIBUTING.md#local-commit-hook)

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for local tests and the review step before pushing public commits.

[MIT License](LICENSE)
