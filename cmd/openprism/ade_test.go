package main

import (
	"os"
	"path/filepath"
	"strings"
	"testing"
)

func TestADEUsage(t *testing.T) {
	const codex = `{"type":"session_meta","payload":{"id":"example-codex","cwd":"/work/example-codex"}}
{"type":"event_msg","timestamp":"2026-01-01T00:00:02Z","payload":{"type":"token_count","info":{"last_token_usage":{"input_tokens":12,"output_tokens":8},"total_token_usage":{"total_tokens":20}}}}
`
	const claude = `{"type":"assistant","uuid":"example-assistant","sessionId":"example-claude","cwd":"/work/example-claude","timestamp":"2026-01-01T00:00:03Z","message":{"id":"example-message","model":"example-model","usage":{"input_tokens":3,"output_tokens":5}}}
`
	for _, ade := range []string{"t3code", "orca"} {
		t.Run(ade, func(t *testing.T) {
			home := t.TempDir()
			base := filepath.Join(home, "ade-data")
			codexHome := filepath.Join(home, "work-codex")
			claudeHome := filepath.Join(home, "work-claude")
			if ade == "t3code" {
				putFixture(t, filepath.Join(base, "userdata", "settings.json"), `{
					"providerInstances": {
						"work-codex": {"driver":"codex","config":{"homePath":"~/work-codex"}},
						"work-claude": {"driver":"claudeAgent","config":{"homePath":"~/work-claude"}}
					}
				}`)
			} else {
				codexHome = filepath.Join(base, "codex-accounts", "example", "home")
				claudeHome = filepath.Join(base, "claude-profiles", "example", "home")
			}
			putFixture(t, filepath.Join(codexHome, "sessions", "example.jsonl"), strings.Replace(codex, `,"cwd":"/work/example-codex"`, "", 1))
			putFixture(t, filepath.Join(codexHome, "archived_sessions", "example.jsonl.gz"), string(compressFixture(t, ".gz", codex)))
			putFixture(t, filepath.Join(claudeHome, "projects", "example", "example.jsonl.zst"), string(compressFixture(t, ".zst", claude)))
			putFixture(t, filepath.Join(home, ".codex", "sessions", "example.jsonl"), strings.Replace(codex, "example-codex", "example-shared", 1))
			putFixture(t, filepath.Join(codexHome, "auth.json"), "deliberately invalid JSON")

			rows, err := adeUsage(ade, base, home, func(string) string { return "" })
			if err != nil {
				t.Fatal(err)
			}
			if len(rows) != 3 || rows[0].Session != "example-codex" || rows[0].Output != 8 || rows[0].Workspace != "/work/example-codex" ||
				rows[1].Session != "example-shared" || rows[2].Output != 5 || rows[2].Workspace != "/work/example-claude" {
				t.Fatalf("unexpected usage: %+v", rows)
			}
		})
	}
}

func putFixture(t *testing.T, path, data string) {
	t.Helper()
	if err := os.MkdirAll(filepath.Dir(path), 0o700); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(path, []byte(data), 0o600); err != nil {
		t.Fatal(err)
	}
}
