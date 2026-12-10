package usage

import (
	"strings"
	"testing"
)

func i64(p *int64) int64 {
	if p == nil {
		return -1
	}
	return *p
}

func TestParseClaude(t *testing.T) {
	log := strings.Join([]string{
		`{"type":"user","uuid":"u1","parentUuid":null,"timestamp":"2026-12-10T10:00:00.000Z","sessionId":"s1","cwd":"/work/example-claude","message":{"role":"user","content":"example prompt"}}`,
		`{"type":"api-request","id":"ref1","timestamp":"2026-12-10T10:00:00.200Z"}`,
		`{"type":"assistant","uuid":"a1","parentUuid":"u1","timestamp":"2026-12-10T10:00:01.500Z","sessionId":"s1","requestId":"r1","requestRef":"ref1","apiBlockIndex":0,"thinkingDurationMs":500,"message":{"id":"m1","model":"example-claude","stop_reason":null,"content":[{"type":"thinking","thinking":"x"}],"usage":{"input_tokens":5,"output_tokens":10,"cache_read_input_tokens":1000,"cache_creation_input_tokens":200}}}`,
		`{"type":"assistant","uuid":"a2","parentUuid":"a1","timestamp":"2026-12-10T10:00:03.000Z","sessionId":"s1","requestId":"r1","requestRef":"ref1","apiBlockIndex":1,"message":{"id":"m1","model":"example-claude","stop_reason":"end_turn","content":[{"type":"text","text":"example output"}],"usage":{"input_tokens":5,"output_tokens":120,"cache_read_input_tokens":1000,"cache_creation_input_tokens":200}}}`,
		`{"type":"assistant","uuid":"a3","parentUuid":"a2","timestamp":"2026-12-10T10:00:04.000Z","sessionId":"s1","cwd":"/work/another-claude","requestId":"r2","apiBlockIndex":0,"message":{"id":"m2","model":"example-claude","content":[{"type":"text","text":"x"}],"usage":{"input_tokens":1,"output_tokens":3}}}`,
		`{"type":"assistant","uuid":"e1","parentUuid":"a3","timestamp":"2026-12-10T10:00:05.000Z","sessionId":"s1","isApiErrorMessage":true,"error":"rate_limit","requestedModel":"example-claude","message":{"id":"x","model":"<synthetic>","content":[{"type":"text","text":"API Error"}]}}`,
		`not json`,
	}, "\n")
	rows, err := ParseClaude(strings.NewReader(log), "claude-12345678")
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 3 {
		t.Fatalf("rows = %d, want 3", len(rows))
	}
	r := rows[0]
	if r.ID != "cc:m1:r1" || r.Output != 120 || r.Fresh != 5 || r.CacheRead != 1000 || r.CacheWrite != 200 {
		t.Errorf("tokens: %+v", r)
	}
	if r.TS != 1796896803 || r.Account != "claude-12345678" || r.Model != "example-claude" || r.Workspace != "/work/example-claude" {
		t.Errorf("meta: %+v", r)
	}
	if i64(r.LatencyMs) != 2800 || i64(r.FirstTokenMs) != 800 {
		t.Errorf("timing: latency=%d first=%d", i64(r.LatencyMs), i64(r.FirstTokenMs))
	}
	if rows[1].ID != "cc:m2:r2" || rows[1].LatencyMs != nil || rows[1].Workspace != "/work/another-claude" {
		t.Errorf("unfinished request should have no timing: %+v", rows[1])
	}
	e := rows[2]
	if e.ID != "cc:err:e1" || e.Status != "error" || e.Error != "rate_limit" || e.Model != "example-claude" || e.Workspace != "/work/another-claude" {
		t.Errorf("error row: %+v", e)
	}
}

func TestParseCodex(t *testing.T) {
	log := strings.Join([]string{
		`{"timestamp":"2026-12-10T10:00:00.000Z","type":"session_meta","payload":{"id":"sess","creator_account_id":"acct-1","cwd":"/work/example-codex"}}`,
		`{"timestamp":"2026-12-10T10:00:00.000Z","type":"turn_context","payload":{"model":"example-codex"}}`,
		`{"timestamp":"2026-12-10T10:00:00.000Z","type":"event_msg","payload":{"type":"task_started"}}`,
		`{"timestamp":"2026-12-10T10:00:00.100Z","type":"response_item","payload":{"type":"message","role":"user","content":[{"type":"input_text","text":"example message"}]}}`,
		`{"timestamp":"2026-12-10T10:00:02.000Z","type":"event_msg","payload":{"type":"item_completed","item":{"type":"Reasoning"},"started_at_ms":1796896800900}}`,
		`{"timestamp":"2026-12-10T10:00:02.000Z","type":"response_item","payload":{"type":"reasoning"}}`,
		`{"timestamp":"2026-12-10T10:00:03.000Z","type":"response_item","payload":{"type":"custom_tool_call"}}`,
		`{"timestamp":"2026-12-10T10:00:03.100Z","type":"token_usage_record","payload":{"model":"example-codex"}}`,
		`{"timestamp":"2026-12-10T10:00:05.000Z","type":"response_item","payload":{"type":"custom_tool_call_output"}}`,
		`{"timestamp":"2026-12-10T10:00:05.050Z","type":"turn_context","payload":{"cwd":"/work/another-codex"}}`,
		`{"timestamp":"2026-12-10T10:00:05.100Z","type":"event_msg","payload":{"type":"token_count","info":{"last_token_usage":{"input_tokens":1000,"cached_input_tokens":800,"output_tokens":50,"reasoning_output_tokens":20,"total_tokens":1050},"total_token_usage":{"total_tokens":1050}}}}`,
		`{"timestamp":"2026-12-10T10:00:07.000Z","type":"response_item","payload":{"type":"message","role":"assistant"}}`,
		`{"timestamp":"2026-12-10T10:00:07.100Z","type":"event_msg","payload":{"type":"token_count","info":{"last_token_usage":{"input_tokens":1100,"cached_input_tokens":1000,"output_tokens":30,"total_tokens":1130},"total_token_usage":{"total_tokens":2180}}}}`,
		`{"timestamp":"2026-12-10T10:00:09.000Z","type":"event_msg","payload":{"type":"token_count","info":{"last_token_usage":{"input_tokens":1100,"cached_input_tokens":1000,"output_tokens":30,"total_tokens":1130},"total_token_usage":{"total_tokens":2180}}}}`,
	}, "\n")
	heads := map[string]CodexHead{}
	rows, err := ParseCodex(strings.NewReader(log), heads)
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 2 {
		t.Fatalf("rows = %d, want 2: %+v", len(rows), rows)
	}
	a, b := rows[0], rows[1]
	if a.ID != "cx:sess:1050" || a.Fresh != 200 || a.CacheRead != 800 || a.Output != 50 || a.Reasoning != 20 {
		t.Errorf("first: %+v", a)
	}
	if a.Account != "acct-1" || a.Model != "example-codex" || a.Workspace != "/work/example-codex" {
		t.Errorf("first meta: %+v", a)
	}
	if i64(a.LatencyMs) != 3000 || i64(a.FirstTokenMs) != 800 {
		t.Errorf("first timing: latency=%d first=%d", i64(a.LatencyMs), i64(a.FirstTokenMs))
	}
	if b.ID != "cx:sess:2180" || b.Fresh != 100 || b.TS != 1796896809 || b.Workspace != "/work/another-codex" {
		t.Errorf("second (duplicate must bump ts): %+v", b)
	}
	if i64(b.LatencyMs) != 2000 {
		t.Errorf("second latency=%d", i64(b.LatencyMs))
	}
	if heads["sess"].Account != "acct-1" {
		t.Errorf("heads: %+v", heads)
	}
}

func TestDecodeCodexHead(t *testing.T) {
	id, head := DecodeCodexHead([]byte(`{"type":"session_meta","payload":{"session_id":"child","parent_thread_id":"root","creator_account_id":"example-account"}}`))
	if id != "child" || head.Parent != "root" || head.Account != "example-account" {
		t.Fatalf("decoded %q, %+v", id, head)
	}
	id, _ = DecodeCodexHead([]byte(`{"type":"turn_context","payload":{"id":"other"}}`))
	if id != "" {
		t.Fatalf("decoded a non-session event: %q", id)
	}
}

func TestInheritAccount(t *testing.T) {
	heads := map[string]CodexHead{
		"root":  {Account: "acct"},
		"child": {Parent: "root"},
		"leaf":  {Parent: "child"},
		"loop":  {Parent: "loop"},
	}
	for session, want := range map[string]string{"leaf": "acct", "root": "acct", "loop": "", "missing": ""} {
		if got := InheritAccount(heads, session); got != want {
			t.Errorf("%s: got %q want %q", session, got, want)
		}
	}
}

func TestParseGemini(t *testing.T) {
	doc := `{"sessionId":"g1","messages":[
		{"id":"q","type":"user","timestamp":"2026-12-10T10:00:00Z","content":"example message"},
		{"id":"m1","type":"gemini","timestamp":"2026-12-10T10:00:02Z","model":"example-gemini","tokens":{"input":1000,"output":40,"cached":600,"thoughts":10}},
		{"id":"m2","type":"gemini","timestamp":"2026-12-10T10:00:04Z","model":"example-gemini"}]}`
	rows, err := ParseGemini(strings.NewReader(doc), "gemini-abcdef01")
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 1 {
		t.Fatalf("rows = %d", len(rows))
	}
	r := rows[0]
	if r.ID != "gm:g1:m1" || r.Fresh != 400 || r.CacheRead != 600 || r.Output != 50 || r.Reasoning != 10 || r.App != AppGemini {
		t.Errorf("%+v", r)
	}
	jsonl := strings.Join([]string{
		`{"sessionId":"g2"}`,
		`{"messages":[{"id":"a","type":"gemini","timestamp":"2026-12-10T10:00:02Z","model":"m","tokens":{"input":10,"output":1}}]}`,
		`{"messages":[{"id":"b","type":"gemini","timestamp":"2026-12-10T10:00:03Z","model":"m","tokens":{"input":10,"output":1}}]}`,
		`{"$rewindTo":"b"}`,
	}, "\n")
	rows, err = ParseGemini(strings.NewReader(jsonl), "")
	if err != nil {
		t.Fatal(err)
	}
	if len(rows) != 1 || rows[0].ID != "gm:g2:a" {
		t.Errorf("rewind: %+v", rows)
	}
}

func TestTiming(t *testing.T) {
	cases := []struct {
		name               string
		start, first, end  float64
		wantLat, wantFirst int64
	}{
		{"normal", 1000, 1500, 4000, 3000, 500},
		{"no first", 1000, 0, 4000, 3000, -1},
		{"first after end", 1000, 5000, 4000, 3000, -1},
		{"too short", 1000, 0, 1050, -1, -1},
		{"too long", 0, 0, 0, -1, -1},
		{"over an hour", 1000, 0, 1000 + 3600001, -1, -1},
	}
	for _, c := range cases {
		lat, first := timing(c.start, c.first, c.end)
		if i64(lat) != c.wantLat || i64(first) != c.wantFirst {
			t.Errorf("%s: got %d/%d want %d/%d", c.name, i64(lat), i64(first), c.wantLat, c.wantFirst)
		}
	}
}

func TestCategory(t *testing.T) {
	for in, want := range map[string]string{"rate_limit": "rate_limit", "": "unknown", "Has Spaces": "unknown", "example_non_category!": "unknown"} {
		if got := category(in); got != want {
			t.Errorf("%q: got %q want %q", in, got, want)
		}
	}
}
