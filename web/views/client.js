(() => {
  const presets = window.__RAG_PRESETS__ || [];
  const passagesEl = document.getElementById("passages-input");
  const answerEl = document.getElementById("answer-input");
  const thresholdEl = document.getElementById("threshold-slider");
  const thresholdOut = document.getElementById("threshold-output");
  const runBtn = document.getElementById("run-check-btn");
  const byokToggle = document.getElementById("byok-toggle");
  const byokRow = document.getElementById("byok-row");
  const byokInput = document.getElementById("byok-key-input");
  const quotaBadge = document.getElementById("quota-badge");
  const resultPanel = document.getElementById("result-panel");
  const errorBox = document.getElementById("checker-error");

  let activePresetId = presets[0]?.id || "custom";
  let activeLangTab = "python";

  function track(eventName) {
    if (new URLSearchParams(window.location.search).get("internal") === "1") return;
    try {
      fetch("/api/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event: eventName }),
        keepalive: true,
      }).catch(() => {});
    } catch {
      // ignore
    }
  }

  function escapeHtml(s) {
    return String(s ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function buildSnippet(lang, threshold) {
    const thr = Number(threshold || 0.72).toFixed(2);
    if (lang === "python") {
      return `# pip install git+https://github.com/decisionmodels/dm-rag-gate.git
from dm_rag_gate import check_answer

result = check_answer(
    answer=drafted_answer,
    passages=retrieved_passages,
    support_threshold=${thr},  # EU-TEE reax-1.5 · zero retention
)
if result.decision == "send":
    send_to_customer(drafted_answer)
elif result.decision == "regenerate":
    drafted_answer = regenerate_strict(retrieved_passages, result.claims)
else:  # "escalate"
    escalate_to_human(drafted_answer, result.reason)`;
    }
    if (lang === "langchain") {
      return `from langchain_core.runnables import RunnableLambda
from dm_rag_gate import langchain_citation_gate

# Drop right after your RAG chain — verifies every claim in EU-TEE reax-1.5
citation_gate = RunnableLambda(
    langchain_citation_gate(support_threshold=${thr})
)
verified_chain = rag_chain | citation_gate
out = verified_chain.invoke({"question": user_query})
# out["decision"] -> "send" | "regenerate" | "escalate"`;
    }
    if (lang === "ts") {
      return `// npm install github:decisionmodels/dm-rag-gate
import { checkRagEvidence } from "@decisionmodels/rag-gate";

const res = await checkRagEvidence({
  answer: draftedAnswer,
  passages: retrievedPassages,
  supportThreshold: ${thr}, // EU-TEE reax-1.5 · S1-Region: eu
});

if (res.decision === "send") return draftedAnswer;
if (res.decision === "regenerate") return regenerateWithPassages(res.claims);
return escalateToSupportAgent(res.reason);`;
    }
    return `curl -sS https://evidence.decisionmodels.io/api/check \\
  -H "Content-Type: application/json" \\
  -H "X-DM-API-Key: $DECISIONMODELS_API_KEY" \\
  -d '{
    "passages": ["Pro costs EUR 49/month excluding VAT for 50,000 checks."],
    "answer": "Pro costs EUR 49/month excluding VAT and includes 50,000 checks.",
    "support_threshold": ${thr}
  }'`;
  }

  function updateSnippetView() {
    const codeEl = document.getElementById("snippet-code");
    if (!codeEl) return;
    codeEl.textContent = buildSnippet(activeLangTab, thresholdEl?.value || 0.72);
  }

  // Preset buttons
  document.querySelectorAll(".preset-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      const id = btn.dataset.presetId;
      const found = presets.find((p) => p.id === id);
      if (!found || !passagesEl || !answerEl) return;
      activePresetId = id;
      passagesEl.value = found.passages;
      answerEl.value = found.answer;
      document.querySelectorAll(".preset-btn").forEach((b) => b.classList.toggle("is-selected", b === btn));
    });
  });

  if (passagesEl) passagesEl.addEventListener("input", () => { activePresetId = "custom"; });
  if (answerEl) answerEl.addEventListener("input", () => { activePresetId = "custom"; });

  if (thresholdEl && thresholdOut) {
    thresholdEl.addEventListener("input", () => {
      thresholdOut.textContent = Number(thresholdEl.value).toFixed(2);
      updateSnippetView();
    });
  }

  if (byokToggle && byokRow) {
    byokToggle.addEventListener("click", () => {
      byokRow.classList.toggle("is-open");
      byokToggle.textContent = byokRow.classList.contains("is-open")
        ? "Hide BYOK API key"
        : "Use your own Decision Models API key (BYOK)";
    });
  }

  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      activeLangTab = btn.dataset.tab || "python";
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("is-active", b === btn));
      updateSnippetView();
    });
  });

  const copyBtn = document.getElementById("copy-snippet-btn");
  if (copyBtn) {
    copyBtn.addEventListener("click", async () => {
      const codeEl = document.getElementById("snippet-code");
      if (!codeEl) return;
      try {
        await navigator.clipboard.writeText(codeEl.textContent || "");
        copyBtn.textContent = "Copied!";
        track("snippet_copies");
        setTimeout(() => { copyBtn.textContent = "Copy snippet"; }, 1600);
      } catch {
        copyBtn.textContent = "Select & copy";
      }
    });
  }

  function renderResult(data) {
    if (!resultPanel) return;
    resultPanel.classList.remove("is-hidden");

    const banner = document.getElementById("decision-banner");
    const badge = document.getElementById("decision-badge");
    const reasonEl = document.getElementById("decision-reason");
    const metaEl = document.getElementById("result-meta");
    const diffEl = document.getElementById("inline-diff-body");
    const claimsEl = document.getElementById("claims-list");

    const dec = data.decision || "regenerate";
    banner.className = `decision-banner is-${dec}`;
    badge.textContent = dec === "send" ? "✓ SEND" : dec === "regenerate" ? "↻ REGENERATE" : "⚑ ESCALATE";
    reasonEl.textContent = data.reason || "";

    const citeChip = data.citation_check
      ? data.citation_check.passed
        ? `<span class="meta-chip">Citations: OK</span>`
        : `<span class="meta-chip" style="color:var(--red);border-color:var(--red-border);">Citations: flagged</span>`
      : "";

    metaEl.innerHTML = [
      `<span class="meta-chip">${escapeHtml(data.model || "reax-1.5")} (${escapeHtml((data.tier || "eu").toUpperCase())}${data.tee_attested ? " TEE" : ""})</span>`,
      `<span class="meta-chip">${escapeHtml(data.latency_ms)} ms</span>`,
      `<span class="meta-chip">${escapeHtml(data.supported_count)}/${escapeHtml(data.total_claims)} supported</span>`,
      `<span class="meta-chip">${escapeHtml(data.input_tokens)} tokens (~$${Number(data.est_cost_usd || 0).toFixed(5)})</span>`,
      citeChip,
    ].join("");

    // Inline color-highlighted sentences
    diffEl.innerHTML = (data.claims || [])
      .map((c) => {
        const cls =
          c.label === "contradicted" || c.action === "escalate" && c.probabilities.contradicted >= 0.35
            ? "hl-contradicted"
            : c.action === "send"
            ? "hl-supported"
            : "hl-unsupported";
        const tip = `${c.label.toUpperCase()} · sup ${(c.probabilities.supported * 100).toFixed(0)}% / con ${(c.probabilities.contradicted * 100).toFixed(0)}% / uns ${(c.probabilities.unsupported * 100).toFixed(0)}%`;
        return `<span class="${cls}" title="${escapeHtml(tip)}">${escapeHtml(c.sentence)}</span>`;
      })
      .join(" ");

    // Claim cards with calibrated probability bars
    claimsEl.innerHTML = (data.claims || [])
      .map((c) => {
        const pSup = Math.round((c.probabilities.supported || 0) * 100);
        const pCon = Math.round((c.probabilities.contradicted || 0) * 100);
        const pUns = Math.round((c.probabilities.unsupported || 0) * 100);
        const tagCls =
          c.label === "contradicted"
            ? "tag-contradicted"
            : c.action === "send"
            ? "tag-supported"
            : "tag-unsupported";
        return `
          <div class="claim-row">
            <div class="claim-top">
              <div class="claim-text"><strong>#${c.index}</strong> ${escapeHtml(c.sentence)}</div>
              <span class="claim-tag ${tagCls}">${escapeHtml(c.label)} · ${escapeHtml(c.action)}</span>
            </div>
            <div class="prob-bars">
              <div class="prob-item">
                <div class="prob-head"><span>supported</span><span>${pSup}%</span></div>
                <div class="prob-track"><div class="prob-fill-sup" style="width:${pSup}%"></div></div>
              </div>
              <div class="prob-item">
                <div class="prob-head"><span>contradicted</span><span>${pCon}%</span></div>
                <div class="prob-track"><div class="prob-fill-con" style="width:${pCon}%"></div></div>
              </div>
              <div class="prob-item">
                <div class="prob-head"><span>unsupported</span><span>${pUns}%</span></div>
                <div class="prob-track"><div class="prob-fill-uns" style="width:${pUns}%"></div></div>
              </div>
            </div>
          </div>`;
      })
      .join("");

    updateSnippetView();
  }

  async function executeCheck() {
    if (!passagesEl || !answerEl || !runBtn) return;
    errorBox.style.display = "none";
    errorBox.textContent = "";

    const passages = passagesEl.value.trim();
    const answer = answerEl.value.trim();
    if (!passages || !answer) {
      errorBox.textContent = "Please enter both retrieved source passages and a drafted RAG answer.";
      errorBox.style.display = "block";
      return;
    }

    runBtn.disabled = true;
    const origText = runBtn.textContent;
    runBtn.textContent = "Verifying in EU-TEE…";

    try {
      const headers = { "Content-Type": "application/json" };
      const byokVal = byokInput?.value.trim();
      if (byokVal) headers["X-DM-API-Key"] = byokVal;
      if (new URLSearchParams(window.location.search).get("internal") === "1") {
        headers["X-Internal-Test"] = "1";
      }

      const resp = await fetch("/api/check", {
        method: "POST",
        headers,
        body: JSON.stringify({
          passages,
          answer,
          support_threshold: Number(thresholdEl?.value || 0.72),
          preset_id: activePresetId,
        }),
      });

      const rem = resp.headers.get("X-RateLimit-Remaining");
      if (rem !== null && quotaBadge) {
        quotaBadge.textContent = byokVal ? "BYOK active (unlimited)" : `${rem}/20 free checks left today`;
      }

      const payload = await resp.json();
      if (!resp.ok) {
        errorBox.textContent = payload.error || `Verification failed (HTTP ${resp.status}).`;
        errorBox.style.display = "block";
        return;
      }
      renderResult(payload);
    } catch (err) {
      errorBox.textContent = "Network error while contacting the EU-TEE gate. Please retry.";
      errorBox.style.display = "block";
    } finally {
      runBtn.disabled = false;
      runBtn.textContent = origText;
    }
  }

  if (runBtn) {
    runBtn.addEventListener("click", executeCheck);
  }

  // Stripe Checkout triggers
  document.querySelectorAll("[data-checkout-btn]").forEach((btn) => {
    const checkboxId = btn.dataset.consentCheckbox;
    if (checkboxId) {
      const cb = document.getElementById(checkboxId);
      if (cb) {
        cb.addEventListener("change", () => {
          const msgEl = document.getElementById(`${checkboxId}-error`);
          if (msgEl && cb.checked) msgEl.style.display = "none";
        });
      }
    }
    btn.addEventListener("click", async () => {
      const checkboxId = btn.dataset.consentCheckbox;
      if (checkboxId) {
        const cb = document.getElementById(checkboxId);
        if (cb && !cb.checked) {
          const msgEl = document.getElementById(`${checkboxId}-error`);
          if (msgEl) msgEl.style.display = "block";
          cb.focus();
          return;
        }
      }
      btn.disabled = true;
      const orig = btn.textContent;
      btn.textContent = "Opening Stripe Checkout…";
      track("checkout_clicks");
      try {
        const headers = { "Content-Type": "application/json" };
        if (new URLSearchParams(window.location.search).get("internal") === "1") {
          headers["X-Internal-Test"] = "1";
        }
        const resp = await fetch("/api/checkout", {
          method: "POST",
          headers,
          body: JSON.stringify({
            terms_accepted: true,
            source_path: window.location.pathname,
          }),
        });
        const data = await resp.json();
        if (!resp.ok || !data.url) {
          alert(data.error || "Could not start Stripe Checkout. Please contact info@decisionmodels.io.");
          btn.disabled = false;
          btn.textContent = orig;
          return;
        }
        window.location.href = data.url;
      } catch {
        alert("Network error starting Stripe Checkout. Please try again.");
        btn.disabled = false;
        btn.textContent = orig;
      }
    });
  });

  updateSnippetView();
})();
