# Contributing to OpenPrism

## Review every commit before pushing

Public branches and draft pull requests are visible as soon as they are pushed. Build your branch from the public repository and use synthetic fixtures, screenshots, and examples. Keep real logs, account identifiers, private links, and deployment details in your own environment.

Enable the pre-push hook once in each publishing clone. It uses Python 3 and scans the history of each outgoing ref, including ref names, annotated tags, commit messages, author and committer fields, filenames, and changed blobs. A value added in one commit and removed in a later commit still fails the scan. Findings show only the commit ID and category.

```sh
git config core.hooksPath .githooks
python3 scripts/check-privacy.py HEAD
```

Set the commit email for this checkout to your GitHub-provided public address or `noreply` address. You can also configure a private list of exact strings, one per line, in a file outside the repository.

```sh
git config openprism.blockedLiteralsFile /path/to/private/blocked-literals.txt
```

Before pushing a release branch:

1. Start from public `origin/main`. Copy only the reviewed files or changes into this checkout and make fresh commits. Keep private history, live data, exports, and deployment configuration in the originating environment.
2. Review the file list and patch for **each** outgoing commit (`git log -p origin/main..HEAD`). Check author information, branch and tag names, links, fixture provenance, and PR text. Use reserved example addresses and synthetic data. Run the scanner with the private literals file when publishing from an environment that handles private data.
3. Review every image at its full resolution and decode any QR code. For an approved metadata-free PNG, record its SHA-256 in `APPROVED_IMAGES` in `scripts/check-privacy.py`. This binds approval to the reviewed bytes. The scanner rejects other binary files and unreviewed PNGs.
4. Push the reviewed branch and open a pull request. GitHub runs the `privacy` check as a second check before merging to `main`. Secret scanning push protection also runs on GitHub. Branches and attachments become public when uploaded, so do the local review first.

## Test your change

Run `go test ./...` and `go vet ./...`. For format changes, include a small synthetic fixture that reproduces the behavior.
