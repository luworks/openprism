package usage

import (
	"bufio"
	"bytes"
	"io"
	"regexp"
	"time"
)

const (
	AppClaude = "claude-code"
	AppCodex  = "codex"
	AppGemini = "gemini"

	minLatencyMs = 100
	maxLatencyMs = 3600 * 1000
)

type Row struct {
	ID           string  `json:"id"`
	TS           float64 `json:"ts"`
	App          string  `json:"app"`
	Account      string  `json:"account,omitempty"`
	Model        string  `json:"model"`
	Session      string  `json:"session,omitempty"`
	Workspace    string  `json:"workspace,omitempty"`
	Status       string  `json:"status,omitempty"`
	Error        string  `json:"error,omitempty"`
	Fresh        int64   `json:"fresh,omitempty"`
	CacheRead    int64   `json:"cache_read,omitempty"`
	CacheWrite   int64   `json:"cache_write,omitempty"`
	Output       int64   `json:"output,omitempty"`
	Reasoning    int64   `json:"reasoning,omitempty"`
	LatencyMs    *int64  `json:"latency_ms,omitempty"`
	FirstTokenMs *int64  `json:"first_token_ms,omitempty"`
}

var errorCategory = regexp.MustCompile(`^[a-z_]{1,40}$`)

func category(s string) string {
	if errorCategory.MatchString(s) {
		return s
	}
	return "unknown"
}

func epochMs(s string) float64 {
	if s == "" {
		return 0
	}
	t, err := time.Parse(time.RFC3339Nano, s)
	if err != nil {
		return 0
	}
	return float64(t.UnixNano()) / 1e6
}

func positive(n int64) int64 {
	if n > 0 {
		return n
	}
	return 0
}

func timing(startMs, firstMs, endMs float64) (*int64, *int64) {
	if startMs <= 0 || endMs <= 0 {
		return nil, nil
	}
	latency := int64(endMs - startMs + 0.5)
	if latency < minLatencyMs || latency > maxLatencyMs {
		return nil, nil
	}
	if firstMs <= startMs || firstMs > endMs {
		return &latency, nil
	}
	first := int64(firstMs - startMs + 0.5)
	if first <= 0 || first > latency {
		return &latency, nil
	}
	return &latency, &first
}

func eachLine(r io.Reader, needles [][]byte, fn func(line []byte)) error {
	br := bufio.NewReaderSize(r, 256<<10)
	var long []byte
	for {
		chunk, err := br.ReadSlice('\n')
		if err == bufio.ErrBufferFull {
			long = append(long, chunk...)
			continue
		}
		line := chunk
		if long != nil {
			long = append(long, chunk...)
			line = long
		}
		if len(line) > 0 {
			for _, n := range needles {
				if bytes.Contains(line, n) {
					fn(line)
					break
				}
			}
		}
		long = nil
		if err == io.EOF {
			return nil
		}
		if err != nil {
			return err
		}
	}
}
