(function () {
  "use strict";

  const defaultTitle = "Match Results";

  function scoreLabel(value) {
    const raw = String(value ?? "").trim();
    if (!/^[+-]?\d+$/.test(raw)) return null;
    const score = Number(raw);
    if (score === 0) return "E";
    return score > 0 ? `+${score}` : String(score);
  }

  function matchTitle(rows) {
    for (const { course } of rows) {
      if (course === "9-hole") return "9-Hole Match Results";
      if (course === "18-hole") return "18-Hole Match Results";
    }
    return defaultTitle;
  }

  function matchRows(match, snapshot) {
    const entries = [...snapshot.entries].sort((a, b) => b.elo - a.elo);
    const ranks = new Map(entries.map((entry, index) => [String(entry.player_id), index + 1]));
    const profiles = snapshot.resolved?.players || {};
    return (match.results || []).flatMap(result => (result.players || []).map(player => ({
      id: String(player.player_id), place: result.place,
      score: scoreLabel(player.stats?.score), course: player.stats?.course,
      name: profiles[player.player_id]?.display_name || player.display_name || `Player ${player.player_id}`,
      elo: Number.isFinite(player.new_elo) ? Math.round(player.new_elo) : null,
      delta: Number.isFinite(player.delta) ? Math.round(player.delta) : null,
      rank: ranks.get(String(player.player_id)) ?? null
    }))).sort((a, b) => a.place - b.place || (b.elo ?? 0) - (a.elo ?? 0));
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { matchRows, matchTitle };
    return;
  }

  const config = window.NSSR_CONFIG;
  const playerId = new URLSearchParams(location.search).get("player_id");
  const list = document.getElementById("resultsList");
  const status = document.getElementById("status");
  const title = document.getElementById("matchTitle");
  const card = document.getElementById("card");
  let displayedMatch = null;

  function span(className, value) {
    const element = document.createElement("span");
    element.className = className;
    element.textContent = value;
    return element;
  }

  function message(value) {
    title.textContent = defaultTitle;
    card.classList.remove("has-scores");
    list.replaceChildren(span("loading", value));
  }

  function render(rows) {
    title.textContent = matchTitle(rows);
    card.classList.toggle("has-scores", rows.some(player => player.score !== null));
    list.replaceChildren(...rows.map(player => {
      const row = document.createElement("div");
      const medal = ["", "gold", "silver", "bronze"][player.place] || "";
      row.className = `entry${player.id === playerId ? ` highlight-${medal || "default"}` : ""}`;
      const delta = span(`elo-delta ${player.delta > 0 ? "delta-positive" : player.delta < 0 ? "delta-negative" : ""}`,
        player.delta == null || player.delta === 0 ? "" : Math.abs(player.delta));
      if (player.delta) delta.prepend(span("delta-arrow", player.delta > 0 ? "▲" : "▼"));
      const name = span("player-name", player.name);
      name.title = player.name;
      row.append(span(`place ${medal}`, player.place ?? "—"), name, span("score-value", player.score ?? "—"),
        span("elo-value", player.elo ?? "—"), delta, span("rank-value", player.rank ?? "—"));
      return row;
    }));
  }

  async function update() {
    try {
      const match = await window.NSSR_API.latestMatch(playerId);
      if (!match) {
        message("No matches recorded this season");
        displayedMatch = null;
      } else {
        const hash = JSON.stringify(match);
        if (hash !== displayedMatch?.hash) {
          // A score correction can change the payload after the match. Keep its original rank snapshot.
          const key = match.match_id ?? match.timestamp ?? hash;
          const snapshot = key === displayedMatch?.key ? displayedMatch.snapshot : await window.NSSR_API.snapshot();
          render(matchRows(match, snapshot));
          displayedMatch = { key, hash, snapshot };
        }
      }
      status.textContent = "";
    } catch (error) {
      status.textContent = `${error.message}. Retrying…`;
      if (!displayedMatch) message("Match results temporarily unavailable");
    } finally {
      setTimeout(update, config.REFRESH_MS);
    }
  }

  if (!playerId || !/^\d{1,20}$/.test(playerId)) {
    message("Add ?player_id=DISCORD_USER_ID to the URL");
    return;
  }
  update();
})();
