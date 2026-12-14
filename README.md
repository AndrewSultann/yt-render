# Ideas Bank

- `inbox.json`: written by the dashboard (through `ideas.yml`). The open ideas, comments and current draft versions.
- `drafts/<idea id>.json`: written by Claude. Pushing a draft here sends it to the dashboard (Ideas tab).

Draft format: `{"idea": 12, "channel": "food", "kind": "short"|"long", "note": "...", "story": {"t", "style", "c", "d", "x", "lines": [{"n", "img"}]}}`.
Use `"idea": null` with `"text"` for an idea Claude suggests.
