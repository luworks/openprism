# OpenPrism

OpenPrism turns local AI coding session logs into usage records. The CLI reads a file or standard input and writes newline-delimited JSON. The Go package can be embedded in your own applications.

## Quick start

With Go 1.25 or later, run the included synthetic example from this directory.

```sh
go run ./cmd/openprism -source claude-code -input examples/claude.jsonl
```

Install the CLI and point it at a session log from your own machine.

```sh
go install github.com/luworks/openprism/cmd/openprism@v0.1.0
openprism -source codex -input /path/to/session.jsonl
```

Use `-source codex` or `-source claude-code` for JSONL logs, or `-source gemini` for Gemini CLI session JSON or JSONL. Omit `-input` to read standard input.

Records include token counts, cache usage, model, and timing when present or inferable. Output may include session and account identifiers from the supplied file. Keep real logs and their output in your own environment. The CLI uses local input and standard output.

## Use as a Go library

Import `github.com/luworks/openprism/usage` and call `ParseCodex`, `ParseClaude`, or `ParseGemini` with an `io.Reader`. Your application chooses which logs to read and where to send the records.

Run `go test ./...` before submitting parser changes. Use synthetic examples when reporting format issues.

Licensed under the MIT License.
