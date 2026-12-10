package main

import (
	"bufio"
	"bytes"
	"compress/gzip"
	"io"
	"strings"

	"github.com/klauspost/compress/zstd"
)

func isSessionLog(name string) bool {
	return strings.HasSuffix(name, ".jsonl") || strings.HasSuffix(name, ".jsonl.gz") ||
		strings.HasSuffix(name, ".jsonl.zst") || strings.HasSuffix(name, ".jsonl.zstd")
}

func sessionReader(input io.Reader, name string) (io.ReadCloser, error) {
	reader := bufio.NewReader(input)
	header, err := reader.Peek(4)
	if err != nil && err != io.EOF {
		return nil, err
	}
	switch {
	case bytes.HasPrefix(header, []byte{0x1f, 0x8b}) || strings.HasSuffix(name, ".gz"):
		return gzip.NewReader(reader)
	case bytes.HasPrefix(header, []byte{0x28, 0xb5, 0x2f, 0xfd}) ||
		(len(header) == 4 && header[0]&0xf0 == 0x50 && bytes.Equal(header[1:], []byte{0x2a, 0x4d, 0x18})) ||
		strings.HasSuffix(name, ".zst") || strings.HasSuffix(name, ".zstd"):
		decoder, err := zstd.NewReader(reader, zstd.WithDecoderConcurrency(1))
		if err != nil {
			return nil, err
		}
		return decoder.IOReadCloser(), nil
	default:
		return io.NopCloser(reader), nil
	}
}
