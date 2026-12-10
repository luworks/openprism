# Contributing to OpenPrism

## Review every commit before pushing

Public branches and draft pull requests are visible as soon as they are pushed. Build your branch from the public repository and use synthetic fixtures, screenshots, and examples. Keep real logs, account identifiers, private links, and deployment details in your own environment.

Enable the pre-push hook once in each clone. It uses Python 3 and scans the history of each ref you push, including commit messages, author and committer fields, filenames, and changed file contents. A value added in one commit and removed in a later commit still fails the scan.

```sh
git config core.hooksPath .githooks
python3 scripts/check-privacy.py HEAD
```

Set the commit email for this checkout to your GitHub-provided public address or `noreply` address. You can also configure a private list of exact strings, one per line, in a file outside the repository.

```sh
git config openprism.blockedLiteralsFile /path/to/private/blocked-literals.txt
```

Review the outgoing branch before you push. Automated checks cover common patterns and reject PNG metadata outside a small allowlist. Visually review images and manually review each commit, including messages, names, sample data, and links. Apply the same review to PR descriptions and attachments. GitHub CI and push protection provide additional checks.

## Test your change

Run `go test ./...` and `go vet ./...`. For format changes, include a small synthetic fixture that reproduces the behavior.
