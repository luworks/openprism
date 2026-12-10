package usage

import (
	"bufio"
	"bytes"
	"encoding/json"
	"io"
)

type geminiTokens struct {
	Input    int64 `json:"input"`
	Output   int64 `json:"output"`
	Cached   int64 `json:"cached"`
	Thoughts int64 `json:"thoughts"`
	Tool     int64 `json:"tool"`
}

type geminiMessage struct {
	ID        string        `json:"id"`
	Type      string        `json:"type"`
	Timestamp string        `json:"timestamp"`
	Model     string        `json:"model"`
	Tokens    *geminiTokens `json:"tokens"`
}

type geminiRecord struct {
	geminiMessage
	SessionID string          `json:"sessionId"`
	Messages  []geminiMessage `json:"messages"`
	Set       json.RawMessage `json:"$set"`
	RewindTo  string          `json:"$rewindTo"`
}

func ParseGemini(r io.Reader, account string) ([]Row, error) {
	data, err := io.ReadAll(r)
	if err != nil {
		return nil, err
	}
	session := ""
	order := []string{}
	byID := map[string]geminiMessage{}
	add := func(m geminiMessage) {
		if m.ID == "" {
			return
		}
		if _, ok := byID[m.ID]; !ok {
			order = append(order, m.ID)
		}
		byID[m.ID] = m
	}
	var doc geminiRecord
	if trimmed := bytes.TrimSpace(data); len(trimmed) > 0 && trimmed[0] == '{' && json.Unmarshal(trimmed, &doc) == nil && doc.Messages != nil {
		session = doc.SessionID
		for _, m := range doc.Messages {
			add(m)
		}
	} else {
		sc := bufio.NewScanner(bytes.NewReader(data))
		sc.Buffer(make([]byte, 1<<20), 64<<20)
		for sc.Scan() {
			var rec geminiRecord
			if json.Unmarshal(sc.Bytes(), &rec) != nil {
				continue
			}
			if rec.SessionID != "" {
				session = rec.SessionID
			}
			if rec.RewindTo != "" {
				for i, id := range order {
					if id == rec.RewindTo {
						for _, gone := range order[i:] {
							delete(byID, gone)
						}
						order = order[:i]
						break
					}
				}
				continue
			}
			for _, m := range rec.Messages {
				add(m)
			}
			add(rec.geminiMessage)
		}
	}
	if session == "" {
		return nil, nil
	}
	var rows []Row
	for _, id := range order {
		m, ok := byID[id]
		if !ok || m.Type != "gemini" || m.Tokens == nil {
			continue
		}
		ts := epochMs(m.Timestamp)
		if ts <= 0 {
			continue
		}
		t := m.Tokens
		cached := positive(t.Cached)
		rows = append(rows, Row{
			ID: "gm:" + session + ":" + m.ID, TS: ts / 1000, App: AppGemini, Account: account,
			Model: firstNonEmpty(m.Model, "unknown"), Session: session,
			Fresh: positive(t.Input - cached), CacheRead: cached,
			Output: positive(t.Output) + positive(t.Thoughts), Reasoning: positive(t.Thoughts),
		})
	}
	return rows, nil
}
