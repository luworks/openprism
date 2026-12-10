package main

import (
	"cmp"
	"encoding/json"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"runtime"
	"slices"
	"strings"

	"github.com/luworks/openprism/usage"
)

type logRoot struct {
	app, dir string
}

func t3Roots(settingsPath, home string) ([]logRoot, error) {
	data, err := os.ReadFile(settingsPath)
	if err != nil {
		return nil, err
	}
	var settings struct {
		ProviderInstances map[string]struct {
			Driver string
			Config struct {
				HomePath string
			}
		}
	}
	if err := json.Unmarshal(data, &settings); err != nil {
		return nil, errors.New("invalid T3 Code settings JSON")
	}
	var roots []logRoot
	for name, instance := range settings.ProviderInstances {
		switch cmp.Or(instance.Driver, name) {
		case "codex":
			roots = addAgentRoot(roots, usage.AppCodex, instance.Config.HomePath, home)
		case "claudeAgent":
			roots = addAgentRoot(roots, usage.AppClaude, instance.Config.HomePath, home)
		}
	}
	return roots, nil
}

func orcaRoots(dataDir string) ([]logRoot, error) {
	var roots []logRoot
	for _, source := range []struct{ app, dir string }{
		{usage.AppCodex, "codex-accounts"}, {usage.AppClaude, "claude-profiles"},
	} {
		entries, err := os.ReadDir(filepath.Join(dataDir, source.dir))
		if errors.Is(err, fs.ErrNotExist) {
			continue
		}
		if err != nil {
			return nil, err
		}
		for _, entry := range entries {
			if entry.IsDir() {
				roots = addAgentRoot(roots, source.app, filepath.Join(dataDir, source.dir, entry.Name(), "home"), "")
			}
		}
	}
	return roots, nil
}

func orcaDataDir(home string, getenv func(string) string) string {
	if explicit := cmp.Or(getenv("ORCA_USER_DATA_PATH"), getenv("ORCA_USER_DATA")); explicit != "" {
		return explicit
	}
	switch runtime.GOOS {
	case "darwin":
		return filepath.Join(home, "Library", "Application Support", "orca")
	case "windows":
		return filepath.Join(cmp.Or(getenv("APPDATA"), filepath.Join(home, "AppData", "Roaming")), "orca")
	default:
		return filepath.Join(cmp.Or(getenv("XDG_CONFIG_HOME"), filepath.Join(home, ".config")), "orca")
	}
}

func addAgentRoot(roots []logRoot, app, agentHome, home string) []logRoot {
	agentHome = strings.TrimSpace(agentHome)
	if agentHome == "" {
		return roots
	}
	if strings.HasPrefix(agentHome, "~/") {
		agentHome = filepath.Join(home, agentHome[2:])
	}
	if app == usage.AppCodex {
		return append(roots, logRoot{app, filepath.Join(agentHome, "sessions")},
			logRoot{app, filepath.Join(agentHome, "archived_sessions")})
	}
	return append(roots, logRoot{app, filepath.Join(agentHome, "projects")})
}

func adeUsage(ade, dataDir, home string, getenv func(string) string) ([]usage.Row, error) {
	var roots []logRoot
	var err error
	switch ade {
	case "t3code":
		base := cmp.Or(dataDir, getenv("T3CODE_HOME"), filepath.Join(home, ".t3"))
		roots, err = t3Roots(filepath.Join(base, "userdata", "settings.json"), home)
		if dataDir == "" && errors.Is(err, fs.ErrNotExist) {
			err = nil
		}
	case "orca":
		roots, err = orcaRoots(cmp.Or(dataDir, orcaDataDir(home, getenv)))
	default:
		return nil, errors.New("specify -ade t3code or orca")
	}
	if err != nil {
		return nil, err
	}
	roots = addAgentRoot(roots, usage.AppCodex, cmp.Or(getenv("CODEX_HOME"), filepath.Join(home, ".codex")), home)
	roots = addAgentRoot(roots, usage.AppClaude, cmp.Or(getenv("CLAUDE_CONFIG_DIR"), filepath.Join(home, ".claude")), home)
	return readUsageRoots(roots)
}

func readUsageRoots(roots []logRoot) ([]usage.Row, error) {
	slices.SortFunc(roots, func(a, b logRoot) int {
		return cmp.Or(strings.Compare(a.app, b.app), strings.Compare(a.dir, b.dir))
	})
	seenRoots := make(map[logRoot]bool)
	rowsByID := make(map[string]usage.Row)
	for _, root := range roots {
		dir, err := filepath.EvalSymlinks(root.dir)
		if errors.Is(err, fs.ErrNotExist) {
			continue
		}
		if err != nil {
			return nil, err
		}
		key := logRoot{root.app, dir}
		if seenRoots[key] {
			continue
		}
		seenRoots[key] = true
		err = filepath.WalkDir(dir, func(path string, entry fs.DirEntry, err error) error {
			if err != nil {
				return err
			}
			if !entry.Type().IsRegular() || !isSessionLog(path) {
				return nil
			}
			file, err := os.Open(path)
			if err != nil {
				return err
			}
			defer file.Close()
			session, err := sessionReader(file, path)
			if err != nil {
				return err
			}
			defer session.Close()
			var records []usage.Row
			if root.app == usage.AppCodex {
				records, err = usage.ParseCodex(session, nil)
			} else {
				records, err = usage.ParseClaude(session, "")
			}
			for _, row := range records {
				old, exists := rowsByID[row.ID]
				if exists && !preferUsageRow(row, old) {
					row, old = old, row
				}
				row.Workspace = cmp.Or(row.Workspace, old.Workspace)
				rowsByID[row.ID] = row
			}
			return err
		})
		if err != nil {
			return nil, fmt.Errorf("read %s session logs: %w", root.app, err)
		}
	}
	if len(rowsByID) == 0 {
		return nil, errors.New("no usage records found in local Codex or Claude Code session logs")
	}
	rows := make([]usage.Row, 0, len(rowsByID))
	for _, row := range rowsByID {
		rows = append(rows, row)
	}
	slices.SortFunc(rows, func(a, b usage.Row) int {
		return cmp.Or(cmp.Compare(a.TS, b.TS), strings.Compare(a.ID, b.ID))
	})
	return rows, nil
}

func preferUsageRow(row, old usage.Row) bool {
	if row.Output != old.Output {
		return row.Output > old.Output
	}
	if (row.LatencyMs != nil) != (old.LatencyMs != nil) {
		return row.LatencyMs != nil
	}
	return row.TS > old.TS
}
