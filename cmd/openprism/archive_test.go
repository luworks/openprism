package main

import (
	"bytes"
	"compress/gzip"
	"encoding/json"
	"io"
	"path/filepath"
	"testing"

	"github.com/klauspost/compress/zstd"
)

func TestReadCompressedSession(t *testing.T) {
	const session = `{"type":"assistant","uuid":"example-event","sessionId":"example-session","cwd":"/work/example","timestamp":"2026-01-01T00:00:03Z","message":{"id":"example-message","model":"example-model","usage":{"input_tokens":3,"output_tokens":5}}}
`
	for _, extension := range []string{".gz", ".zst"} {
		t.Run(extension, func(t *testing.T) {
			compressed := compressFixture(t, extension, session)
			path := filepath.Join(t.TempDir(), "example.jsonl"+extension)
			putFixture(t, path, string(compressed))
			for _, input := range []string{path, "-"} {
				var output bytes.Buffer
				err := run([]string{"-source", "claude-code", "-input", input}, bytes.NewReader(compressed), &output, io.Discard)
				if err != nil {
					t.Fatal(err)
				}
				var row struct {
					Workspace string
					Output    int
				}
				if err := json.Unmarshal(output.Bytes(), &row); err != nil || row.Workspace != "/work/example" || row.Output != 5 {
					t.Fatalf("unexpected output %q, error %v", output.String(), err)
				}
			}
			var output bytes.Buffer
			putFixture(t, path, "invalid archive")
			err := run([]string{"-source", "claude-code", "-input", path}, bytes.NewReader(nil), &output, io.Discard)
			if err == nil || output.Len() != 0 {
				t.Fatalf("corrupt archive returned %q, error %v", output.String(), err)
			}
		})
	}
}

func compressFixture(t *testing.T, extension, data string) []byte {
	t.Helper()
	var compressed bytes.Buffer
	var writer io.WriteCloser
	switch extension {
	case ".gz":
		writer = gzip.NewWriter(&compressed)
	case ".zst":
		encoder, err := zstd.NewWriter(&compressed, zstd.WithEncoderConcurrency(1))
		if err != nil {
			t.Fatal(err)
		}
		writer = encoder
	default:
		t.Fatalf("unexpected archive extension %q", extension)
	}
	if _, err := io.WriteString(writer, data); err != nil {
		t.Fatal(err)
	}
	if err := writer.Close(); err != nil {
		t.Fatal(err)
	}
	return compressed.Bytes()
}
