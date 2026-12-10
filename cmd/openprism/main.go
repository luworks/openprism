package main

import (
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"io"
	"os"

	"github.com/luworks/openprism/usage"
)

func main() {
	if err := run(os.Args[1:], os.Stdin, os.Stdout, os.Stderr); err != nil && !errors.Is(err, flag.ErrHelp) {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run(args []string, stdin io.Reader, stdout, stderr io.Writer) error {
	flags := flag.NewFlagSet("openprism", flag.ContinueOnError)
	flags.SetOutput(stderr)
	source := flags.String("source", "", "session format: codex, claude-code, or gemini")
	input := flags.String("input", "-", "session log path, or - for standard input")
	if err := flags.Parse(args); err != nil {
		return err
	}
	if flags.NArg() != 0 {
		return errors.New("unexpected positional arguments")
	}

	var parse func(io.Reader) ([]usage.Row, error)
	switch *source {
	case usage.AppCodex:
		parse = func(r io.Reader) ([]usage.Row, error) { return usage.ParseCodex(r, nil) }
	case usage.AppClaude:
		parse = func(r io.Reader) ([]usage.Row, error) { return usage.ParseClaude(r, "") }
	case usage.AppGemini:
		parse = func(r io.Reader) ([]usage.Row, error) { return usage.ParseGemini(r, "") }
	default:
		return errors.New("specify -source codex, claude-code, or gemini")
	}

	reader := stdin
	if *input != "-" {
		file, err := os.Open(*input)
		if err != nil {
			return err
		}
		defer file.Close()
		reader = file
	}
	rows, err := parse(reader)
	if err != nil {
		return err
	}
	out := json.NewEncoder(stdout)
	for _, row := range rows {
		if err := out.Encode(row); err != nil {
			return err
		}
	}
	return nil
}
