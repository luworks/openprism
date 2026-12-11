#!/usr/bin/env python3
import argparse
import hashlib
import ipaddress
import re
import struct
import subprocess
import sys
from pathlib import Path

PATTERNS = {
    "credential": rb"-----BEGIN [A-Z ]*PRIVATE KEY-----|\b(?:sk-ant-[A-Za-z0-9_-]{16,}|sk-[A-Za-z0-9_-]{28,}|gh[pousr]_[A-Za-z0-9_]{25,}|github_pat_[A-Za-z0-9_]{25,}|AKIA[A-Z0-9]{16}|eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,})\b",
    "credential URL": rb"\b(?:https?|postgres(?:ql)?|mysql|redis)://[^/\s@]+:[^/\s@]+@",
    "local path or domain": rb"(?<![\w.])/(?:Users|home|data\d+tb)/[^\s/\"']+|\b[A-Z]:\\Users\\[^\s\\\"']+|\b(?:[\w-]+\.)+(?:ts\.net|internal|local|lan)\b(?![./-])",
    "personal phone": rb"(?<![\w.])(?:\+1[ .-]?)?(?:\(\d{3}\)[ .-]*|\d{3}[ .-])\d{3}[ .-]\d{4}(?![\w.])",
    "hardware address": rb"(?<![\da-f:])(?:[\da-f]{2}:){5}[\da-f]{2}(?![\da-f:])",
}
RULES = {name: re.compile(pattern, re.IGNORECASE) for name, pattern in PATTERNS.items()}
EMAIL = re.compile(rb"([\w.%+-]+)@([\w.-]+\.[a-z]{2,})\b", re.IGNORECASE)
SAFE_EMAIL_DOMAINS = {b"users.noreply.github.com", b"example.com", b"example.org", b"example.net"}
IPV4 = re.compile(rb"(?<![\w.])(?:\d{1,3}\.){3}\d{1,3}(?![\w.])")
IPV6 = re.compile(rb"(?<![\w:])(?:[a-f0-9]{0,4}:){2,7}[a-f0-9]{0,4}(?![\w:])", re.IGNORECASE)
SAFE_NETWORKS = tuple(map(ipaddress.ip_network, (
    "0.0.0.0/32", "127.0.0.0/8", "192.0.2.0/24", "198.51.100.0/24", "203.0.113.0/24", "::/127", "2001:db8::/32",
)))
PRIVATE_PATH = re.compile(rb"(?:^|/)(?:\.env(?:\.[^/]*)?|\.openprism|id_(?:rsa|ed25519)|[^/]+\.(?:log|sqlite3?|db|pem|key|pcapng?|har|csv))(?:$|/)", re.IGNORECASE)
DATA_DUMP = re.compile(rb"\.(?:jsonl|ndjson)(?:\.|$)", re.IGNORECASE)
PNG_HEADER = bytes.fromhex("89504e470d0a1a0a")
PNG_CHUNKS = {b"IHDR", b"PLTE", b"IDAT", b"IEND", b"tRNS", b"sRGB", b"gAMA", b"cHRM", b"pHYs"}
APPROVED_IMAGES = {
    b"assets/network-demo.png": "a059a52a2e72cd0426238c6188dd5fedd1321483adae5c26dc1fe8411a87791c",
    b"assets/openprism-github-qr.png": "a6a7fe16ecc218f1f3a3d36a6bd2e1973610aa9a772ac05716e4ba9c83f4aaca",
    b"assets/openprism.png": "e04435b4b8692b3c48f473b4f3de7c543490a6b300f3069e2a41b7815d0ccf54",
}


def git(*args):
    return subprocess.check_output(["git", *args], stderr=subprocess.DEVNULL)


def clean_png(data):
    if not data.startswith(PNG_HEADER):
        return False
    offset = len(PNG_HEADER)
    while offset + 12 <= len(data):
        size, kind = struct.unpack_from(">I4s", data, offset)
        offset += size + 12
        if kind not in PNG_CHUNKS:
            return False
        if kind == b"IEND":
            return size == 0 and offset == len(data)
    return False


def findings(data, literals):
    for name, pattern in RULES.items():
        if pattern.search(data):
            yield name
    for user, domain in EMAIL.findall(data.lower()):
        if domain in SAFE_EMAIL_DOMAINS or domain.endswith((b".test", b".invalid")):
            continue
        if (user, domain) != (b"noreply", b"github.com"):
            yield "non-example email"
            break
    for pattern in (IPV4, IPV6):
        for value in pattern.findall(data):
            try:
                address = ipaddress.ip_address(value.decode("ascii"))
            except ValueError:
                continue
            if not any(address in network for network in SAFE_NETWORKS):
                yield "non-example IP address"
                break
    if any(literal in data.lower() for literal in literals):
        yield "blocked text"


def scan_commit(commit, literals):
    metadata = git("show", "-s", "--format=%an%n%ae%n%cn%n%ce%n%B", commit)
    yield from findings(metadata, literals)
    changes = iter(git("diff-tree", "--root", "-m", "-r", "--no-commit-id", "--no-renames", "--no-abbrev",
                       "--diff-filter=AMT", "--raw", "-z", commit).split(b"\0"))
    for header, path in zip(changes, changes):
        _, mode, _, oid, _ = header.split()
        yield from findings(path, literals)
        if PRIVATE_PATH.search(path) or (DATA_DUMP.search(path) and not path.startswith(b"examples/")):
            yield "private file type"
        if mode not in {b"100644", b"100755"}:
            yield "symbolic link or submodule"
            continue
        data = git("cat-file", "blob", oid)
        if path.lower().endswith(b".png"):
            if not clean_png(data) or APPROVED_IMAGES.get(path) != hashlib.sha256(data).hexdigest():
                yield "image needs visual review or metadata removal"
            continue
        try:
            if b"\0" in data:
                raise ValueError
            data.decode("utf-8")
        except ValueError:
            yield "binary or image metadata"
            continue
        yield from findings(data, literals)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--literals-file", type=Path)
    parser.add_argument("--ref-name", action="append", default=[])
    parser.add_argument("refs", nargs="+")
    args = parser.parse_intermixed_args()
    literals = []
    try:
        if args.literals_file:
            literals = [line.strip().lower() for line in args.literals_file.read_bytes().splitlines()
                        if line.strip()]
        failed = False
        for ref_name in args.ref_name:
            for reason in sorted(set(findings(ref_name.encode(), literals))):
                print(f"privacy: outgoing ref name: {reason}", file=sys.stderr)
                failed = True
        for ref in args.refs:
            if git("cat-file", "-t", ref).strip() == b"tag":
                if any(findings(git("cat-file", "tag", ref), literals)):
                    print("privacy: annotated tag contains blocked data", file=sys.stderr)
                    failed = True
        commits = git("rev-list", *args.refs).decode().splitlines()
        for commit in commits:
            for reason in sorted(set(scan_commit(commit, literals))):
                print(f"privacy: {commit[:12]}: {reason}", file=sys.stderr)
                failed = True
    except (OSError, subprocess.CalledProcessError, ValueError):
        print("privacy: could not scan Git data", file=sys.stderr)
        return 2
    if failed:
        return 1
    print(f"privacy: scanned {len(commits)} commit(s)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
