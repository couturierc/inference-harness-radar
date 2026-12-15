# Inference Harness Radar

Interactive public literature radar tracking 60 arXiv papers and engineering reports (2025-2026) across five axes:

1. **Inference & Kernel Discovery** -- kernel synthesis, CUDA Graph / Triton / CuTe search, hardware-aware serving optimization
2. **RSI & Auto-Harnesses** -- recursive self-improvement, bounded verifier evolution, harness patch search, disaggregated GPU loops
3. **Reload & Zero-Downtime Serving** -- tiered warm reload, live weight / LoRA / engine swaps, CUDA Graph recapture pricing
4. **Failure Modes & Audit** -- verifier hacking, reward drift, held-out gates, anti-gaming invariants
5. **Broader AI & NeurIPS 2026** -- adjacent efficiency, sparsity, memory, and agentic systems papers

Live site: https://couturierc.github.io/inference-harness-radar/

## Design notes

- Pure static client-side bundle (index.html, styles.css, data.js, pp.js): zero third-party CDNs, zero external font fetches, zero trackers.
- Light Paper / Dark Ink themes, Compare-first table, filterable 60-entry Literature Atlas, Reload Tiers, Verification Gates, and Playbook Rules.
- All entries link directly to primary public sources (arXiv, alphaXiv, and verified open-source repositories).