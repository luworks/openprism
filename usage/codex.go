package usage

import (
	"encoding/json"
	"io"
	"strconv"
	"strings"
)

type codexTokens struct {
	Input     int64 `json:"input_tokens"`
	Cached    int64 `json:"cached_input_tokens"`
	CacheW    int64 `json:"cache_write_input_tokens"`
	Output    int64 `json:"output_tokens"`
	Reasoning int64 `json:"reasoning_output_tokens"`
	Total     int64 `json:"total_tokens"`
}

type codexLine struct {
	Type      string `json:"type"`
	Timestamp string `json:"timestamp"`
	Payload   struct {
		Type      string  `json:"type"`
		ID        string  `json:"id"`
		SessionID string  `json:"session_id"`
		Account   string  `json:"creator_account_id"`
		ForkedID  string  `json:"forked_from_id"`
		ParentID  string  `json:"parent_thread_id"`
		Model     string  `json:"model"`
		CWD       string  `json:"cwd"`
		Role      string  `json:"role"`
		StartedMs float64 `json:"started_at_ms"`
		Item      struct {
			Type string `json:"type"`
		} `json:"item"`
		Info *struct {
			Last  *codexTokens `json:"last_token_usage"`
			Total *codexTokens `json:"total_token_usage"`
		} `json:"info"`
	} `json:"payload"`
}

type CodexHead struct {
	Account string
	Parent  string
}

func DecodeCodexHead(line []byte) (string, CodexHead) {
	var record codexLine
	if json.Unmarshal(line, &record) != nil || record.Type != "session_meta" {
		return "", CodexHead{}
	}
	return record.head()
}

func (l codexLine) head() (string, CodexHead) {
	p := l.Payload
	return firstNonEmpty(p.ID, p.SessionID), CodexHead{
		Account: p.Account,
		Parent:  firstNonEmpty(p.ForkedID, p.ParentID),
	}
}

type codexReq struct {
	start, first, last, usage float64
	model, workspace          string
}

func (r codexReq) hasOutput() bool {
	return r.first > 0 || r.last > 0 || r.usage > 0
}

func (r codexReq) end() float64 {
	if r.usage > 0 {
		return r.usage
	}
	return r.last
}

var codexNeedles = [][]byte{
	[]byte(`"session_meta"`), []byte(`"turn_context"`), []byte(`"token_count"`),
	[]byte(`"token_usage_record"`), []byte(`"response_item"`), []byte(`"item_completed"`),
	[]byte(`"task_started"`),
}

func isModelOutput(payloadType, role string) bool {
	switch payloadType {
	case "message":
		return role == "assistant"
	case "reasoning":
		return true
	}
	return strings.HasSuffix(payloadType, "_call")
}

func isBoundary(payloadType, role string) bool {
	if payloadType == "message" {
		return role == "user"
	}
	return strings.HasSuffix(payloadType, "_output")
}

func ParseCodex(r io.Reader, heads map[string]CodexHead) ([]Row, error) {
	var rows []Row
	seen := map[string]int{}
	var session, model, account, workspace string
	var cur, pend codexReq
	havePend := false
	prevEnd := 0.0
	boundary := func(ts float64) {
		if cur.hasOutput() {
			pend, havePend = cur, true
		}
		cur = codexReq{start: ts}
	}
	err := eachLine(r, codexNeedles, func(line []byte) {
		var l codexLine
		if json.Unmarshal(line, &l) != nil {
			return
		}
		ts := epochMs(l.Timestamp)
		p := &l.Payload
		switch {
		case l.Type == "session_meta":
			workspace = firstNonEmpty(p.CWD, workspace)
			if id := firstNonEmpty(p.ID, p.SessionID); id != "" {
				session = id
			}
			if p.Account != "" {
				account = p.Account
			}
			if p.Model != "" {
				model = p.Model
			}
			if session != "" && heads != nil {
				_, head := l.head()
				head.Account = account
				heads[session] = head
			}
		case l.Type == "turn_context":
			workspace = firstNonEmpty(p.CWD, workspace)
			if p.Model != "" {
				model = p.Model
			}
		case l.Type == "token_usage_record":
			if cur.start == 0 {
				cur.start = prevEnd
			}
			cur.usage = ts
			cur.workspace = firstNonEmpty(cur.workspace, workspace)
			if p.Model != "" {
				cur.model = p.Model
			}
		case l.Type == "response_item":
			if isBoundary(p.Type, p.Role) {
				boundary(ts)
			} else if isModelOutput(p.Type, p.Role) {
				if cur.start == 0 {
					cur.start = prevEnd
				}
				cur.last = ts
				cur.workspace = firstNonEmpty(cur.workspace, workspace)
			}
		case p.Type == "task_started":
			boundary(ts)
		case p.Type == "item_completed":
			if (p.Item.Type == "Reasoning" || p.Item.Type == "AgentMessage") && p.StartedMs > 0 {
				if cur.first == 0 || p.StartedMs < cur.first {
					cur.first = p.StartedMs
					cur.workspace = firstNonEmpty(cur.workspace, workspace)
				}
			}
		case p.Type == "token_count":
			if p.Info == nil || p.Info.Last == nil || p.Info.Total == nil || session == "" || ts <= 0 {
				return
			}
			req := cur
			if havePend {
				req, havePend = pend, false
			} else {
				cur = codexReq{}
			}
			if end := req.end(); end > 0 {
				prevEnd = end
			}
			id := "cx:" + session + ":" + strconv.FormatInt(positive(p.Info.Total.Total), 10)
			if i, dup := seen[id]; dup {
				if ts/1000 > rows[i].TS {
					rows[i].TS = ts / 1000
				}
				return
			}
			last := p.Info.Last
			in, read, write := positive(last.Input), positive(last.Cached), positive(last.CacheW)
			m := firstNonEmpty(req.model, model, "unknown")
			row := Row{
				ID: id, TS: ts / 1000, App: AppCodex, Account: account, Model: m, Session: session,
				Workspace: firstNonEmpty(req.workspace, workspace),
				Fresh:     positive(in - read - write), CacheRead: read, CacheWrite: write,
				Output: positive(last.Output), Reasoning: positive(last.Reasoning),
			}
			row.LatencyMs, row.FirstTokenMs = timing(req.start, req.first, req.end())
			seen[id] = len(rows)
			rows = append(rows, row)
		}
	})
	return rows, err
}

func firstNonEmpty(values ...string) string {
	for _, v := range values {
		if v != "" {
			return v
		}
	}
	return ""
}

func InheritAccount(heads map[string]CodexHead, session string) string {
	for hop := 0; hop < 10 && session != ""; hop++ {
		h, ok := heads[session]
		if !ok {
			return ""
		}
		if h.Account != "" {
			return h.Account
		}
		session = h.Parent
	}
	return ""
}
