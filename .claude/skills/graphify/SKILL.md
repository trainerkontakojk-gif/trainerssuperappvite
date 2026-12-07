---
name: graphify
description: Query the local Graphify code graph (graphify-out/graph.json) for symbol relationships, callers, impact, and paths before cross-file (Lane C) or cross-module (Lane D) work, and run the single post-batch `graphify update .`.
---

# Graphify

```bash
graphify explain "<exact symbol or file path>"   # node + neighbours
graphify affected "<exact symbol>" --depth 2     # reverse impact
graphify path "<symbol A>" "<symbol B>"
graphify query "<narrow question>" --budget 1500
graphify update .                                # once, after the final code batch
```

Live source outranks the graph. If an answer is irrelevant, retry once with an exact symbol, then use `rg`.
