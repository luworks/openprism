package usage

import (
	"encoding/json"
	"io"
	"sort"
	"strings"
)

const claudeChainHops = 32

type claudeUsage struct {
	Input      int64 `json:"input_tokens"`
	Output     int64 `json:"output_tokens"`
	CacheRead  int64 `json:"cache_read_input_tokens"`
	CacheWrite int64 `json:"cache_creation_input_tokens"`
}

type claudeLine struct {
	Type           string          `json:"type"`
	UUID           string          `json:"uuid"`
	Parent         string          `json:"parentUuid"`
	ID             string          `json:"id"`
	Timestamp      string          `json:"timestamp"`
	SessionID      string          `json:"sessionId"`
	CWD            string          `json:"cwd"`
	RequestID      string          `json:"requestId"`
	RequestRef     string          `json:"requestRef"`
	IsAPIError     bool            `json:"isApiErrorMessage"`
	Error          json.RawMessage `json:"error"`
	RequestedModel string          `json:"requestedModel"`
	BlockIndex     *int            `json:"apiBlockIndex"`
	ThinkingMs     float64         `json:"thinkingDurationMs"`
	Message        *struct {
		ID         string          `json:"id"`
		Model      string          `json:"model"`
		StopReason *string         `json:"stop_reason"`
		Usage      *claudeUsage    `json:"usage"`
		Content    json.RawMessage `json:"content"`
	} `json:"message"`
}

type claudeNode struct {
	ts     float64
	typ    string
	parent string
}

type claudeReq struct {
	key        string
	session    string
	workspace  string
	model      string
	usage      claudeUsage
	firstTS    float64
	firstSeen  bool
	firstThink float64
	firstIsThk bool
	endTS      float64
	stopped    bool
	ref        string
	parent     string
	order      int
}

func firstBlockType(raw json.RawMessage) string {
	var blocks []struct {
		Type string `json:"type"`
	}
	if json.Unmarshal(raw, &blocks) != nil || len(blocks) == 0 {
		return ""
	}
	return blocks[0].Type
}

func errorText(raw json.RawMessage) string {
	var s string
	if json.Unmarshal(raw, &s) == nil {
		return s
	}
	var obj struct {
		Type  string `json:"type"`
		Error struct {
			Type string `json:"type"`
		} `json:"error"`
	}
	if json.Unmarshal(raw, &obj) == nil {
		if obj.Error.Type != "" {
			return obj.Error.Type
		}
		return obj.Type
	}
	return ""
}

var claudeNeedles = [][]byte{[]byte(`"uuid"`), []byte(`"api-request"`), []byte(`"cwd"`)}

func ParseClaude(r io.Reader, account string) ([]Row, error) {
	nodes := map[string]claudeNode{}
	starts := map[string]float64{}
	workspaces := map[string]string{}
	reqs := map[string]*claudeReq{}
	var errs []Row
	err := eachLine(r, claudeNeedles, func(line []byte) {
		var l claudeLine
		if json.Unmarshal(line, &l) != nil {
			return
		}
		if l.CWD != "" && l.SessionID != "" {
			workspaces[l.SessionID] = l.CWD
		}
		ts := epochMs(l.Timestamp)
		if l.Type == "api-request" {
			if l.ID != "" && ts > 0 {
				starts[l.ID] = ts
			}
			return
		}
		if l.UUID != "" {
			nodes[l.UUID] = claudeNode{ts: ts, typ: l.Type, parent: l.Parent}
		}
		if l.Type != "assistant" || l.Message == nil || ts <= 0 {
			return
		}
		if l.IsAPIError {
			if l.UUID == "" {
				return
			}
			model := l.RequestedModel
			if model == "" || strings.HasPrefix(model, "<") {
				model = "unknown"
			}
			errs = append(errs, Row{
				ID: "cc:err:" + l.UUID, TS: ts / 1000, App: AppClaude, Account: account,
				Model: model, Session: l.SessionID, Workspace: firstNonEmpty(l.CWD, workspaces[l.SessionID]), Status: "error", Error: category(errorText(l.Error)),
			})
			return
		}
		m := l.Message
		if m.ID == "" || m.Usage == nil || m.Model == "" || strings.HasPrefix(m.Model, "<") {
			return
		}
		key := "cc:" + m.ID + ":" + l.RequestID
		req, ok := reqs[key]
		if !ok {
			req = &claudeReq{key: key, order: len(reqs)}
			reqs[key] = req
		}
		req.session = l.SessionID
		req.workspace = firstNonEmpty(l.CWD, req.workspace, workspaces[l.SessionID])
		req.model = m.Model
		if m.Usage.Output >= req.usage.Output {
			req.usage = *m.Usage
		}
		if ts > req.endTS {
			req.endTS = ts
		}
		if m.StopReason != nil && *m.StopReason != "" {
			req.stopped = true
		}
		if l.RequestRef != "" {
			req.ref = l.RequestRef
		}
		first := l.BlockIndex == nil || *l.BlockIndex == 0
		if first && (!req.firstSeen || ts < req.firstTS) {
			req.firstSeen = true
			req.firstTS = ts
			req.parent = l.Parent
			req.firstIsThk = firstBlockType(m.Content) == "thinking"
			req.firstThink = l.ThinkingMs
		}
	})
	list := make([]*claudeReq, 0, len(reqs))
	for _, req := range reqs {
		list = append(list, req)
	}
	sort.Slice(list, func(i, j int) bool { return list[i].order < list[j].order })
	rows := make([]Row, 0, len(list)+len(errs))
	for _, req := range list {
		row := Row{
			ID: req.key, TS: req.endTS / 1000, App: AppClaude, Account: account, Model: req.model,
			Session: req.session, Workspace: req.workspace, Fresh: positive(req.usage.Input), CacheRead: positive(req.usage.CacheRead),
			CacheWrite: positive(req.usage.CacheWrite), Output: positive(req.usage.Output),
		}
		if req.stopped && req.firstSeen {
			start := chainStart(nodes, req.parent)
			if s, ok := starts[req.ref]; ok && s > start {
				start = s
			}
			first := 0.0
			if req.firstIsThk && req.firstThink > 0 {
				first = req.firstTS - req.firstThink
			}
			row.LatencyMs, row.FirstTokenMs = timing(start, first, req.endTS)
		}
		rows = append(rows, row)
	}
	return append(rows, errs...), err
}

func chainStart(nodes map[string]claudeNode, parent string) float64 {
	for hop := 0; hop < claudeChainHops && parent != ""; hop++ {
		n, ok := nodes[parent]
		if !ok {
			return 0
		}
		if n.typ == "user" || n.typ == "assistant" {
			return n.ts
		}
		parent = n.parent
	}
	return 0
}
