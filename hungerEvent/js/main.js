/* ═══════════════════════════════════════════════════════════
   MINEMORA · HUNGER GAMES — main.js
   
   ► CONFIGURACIÓN SUPABASE
     1. Crea un proyecto en https://supabase.com
     2. Ve a Settings → API y copia tu URL y anon key
     3. Pega los valores en SUPABASE_URL y SUPABASE_ANON_KEY
   
   ► ESQUEMA SQL (ejecuta esto en Supabase → SQL Editor)
   ─────────────────────────────────────────────────────────
   create table players (
     id            bigserial primary key,
     username      text not null,
     uuid          text default null,        -- Minecraft UUID (para skin)
     wins          int  default 0,
     kills         int  default 0,
     deaths        int  default 0,
     games_played  int  default 0,
     country       text default null,        -- "MX", "AR", "CO", etc.
     quote         text default null,        -- Frase del jugador
     created_at    timestamptz default now()
   );

   -- Activa RLS (Row Level Security)
   alter table players enable row level security;

   -- Lectura pública (todos pueden leer)
   create policy "read_all" on players
     for select using (true);

   -- Escritura solo autenticada (usa tu anon key con service_role
   --   en producción, o desactiva RLS para testing local)
   create policy "write_authenticated" on players
     for all using (auth.role() = 'authenticated');
   ─────────────────────────────────────────────────────────
   
   ► PANEL ADMIN
     El botón "Panel Admin" pide una contraseña simple definida
     en ADMIN_PASSWORD abajo. Para producción, usa auth de Supabase.
   ═══════════════════════════════════════════════════════════ */

// ── CONFIG ──────────────────────────────────────────────────
const SUPABASE_URL = "https://ymptkktodbzmfwhqbajj.supabase.co";
const SUPABASE_ANON_KEY =
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InltcHRra3RvZGJ6bWZ3aHFiYWpqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzkxMzUzNTYsImV4cCI6MjA5NDcxMTM1Nn0.S9osMlyFNJiO6FQSHFWmG5HZ0kI-OTm6JHuB-rB6o2E";
const ADMIN_PASSWORD = "minemora2026"; // ← Cambia esto
// ────────────────────────────────────────────────────────────

const { createClient } = supabase;
const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ── STATE ────────────────────────────────────────────────────
let allPlayers = [];
let filteredPlayers = [];
let currentSort = "wins";
let isAdminUnlocked = false;
let editingId = null;

// ── SKIN HELPER ──────────────────────────────────────────────
// Usa la API de Crafatar para avatares de Minecraft
function getSkinUrl(uuid, size = 64) {
    if (!uuid || uuid.trim() === "") return getFallbackSkin();
    const clean = uuid.replace(/-/g, "");
    return `https://crafatar.com/avatars/${clean}?size=${size}&overlay=true`;
}
function getBodyUrl(uuid) {
    if (!uuid || uuid.trim() === "") return getFallbackSkin();
    const clean = uuid.replace(/-/g, "");
    return `https://crafatar.com/renders/body/${clean}?scale=4&overlay=true`;
}
function getFallbackSkin() {
    // Steve head como fallback (base64 minimal)
    return "https://crafatar.com/avatars/8667ba71b85a4004af54457a9734eed7?size=64&overlay=true";
}

// ── COUNTRY FLAG HELPER ───────────────────────────────────────
function countryFlag(code) {
    if (!code) return "";
    const flags = {
        MX: "🇲🇽",
        AR: "🇦🇷",
        CO: "🇨🇴",
        ES: "🇪🇸",
        US: "🇺🇸",
        CL: "🇨🇱",
        PE: "🇵🇪",
        VE: "🇻🇪",
        EC: "🇪🇨",
        BO: "🇧🇴",
        UY: "🇺🇾",
        PY: "🇵🇾",
        CR: "🇨🇷",
        GT: "🇬🇹",
        PA: "🇵🇦",
        DO: "🇩🇴",
        CU: "🇨🇺",
        HN: "🇭🇳",
        SV: "🇸🇻",
        NI: "🇳🇮",
        BR: "🇧🇷",
        PT: "🇵🇹",
        FR: "🇫🇷",
        DE: "🇩🇪",
        IT: "🇮🇹",
    };
    return flags[code.toUpperCase()] || "🏳️";
}

// ── FETCH PLAYERS ─────────────────────────────────────────────
async function fetchPlayers() {
    try {
        const { data, error } = await db.from("players").select("*").order("wins", { ascending: false });

        if (error) throw error;
        return data || [];
    } catch (err) {
        console.error("Error fetching players:", err.message);
        showToast("Error al cargar jugadores: " + err.message, "error");
        return [];
    }
}

// ── KD HELPER ────────────────────────────────────────────────
function calcKD(kills, deaths) {
    if (!deaths || deaths === 0) return kills > 0 ? kills.toFixed(2) : "0.00";
    return (kills / deaths).toFixed(2);
}
function calcWinRate(wins, games) {
    if (!games || games === 0) return "0.0";
    return ((wins / games) * 100).toFixed(1);
}

// ── RENDER PODIUM ─────────────────────────────────────────────
function renderPodium(players) {
    const wrapper = document.getElementById("podium");
    const top3 = players.slice(0, 3);

    if (top3.length === 0) {
        wrapper.innerHTML =
            '<p style="color:var(--text-muted); text-align:center; width:100%; padding:40px">No hay jugadores aún.</p>';
        return;
    }

    const medals = ["🥇", "🥈", "🥉"];
    const rankClass = ["rank-1", "rank-2", "rank-3"];
    const rankLabel = ["1° LUGAR", "2° LUGAR", "3° LUGAR"];

    // Order: 2nd, 1st, 3rd (classic podium layout)
    const order = top3.length >= 3 ? [top3[1], top3[0], top3[2]] : top3.length === 2 ? [top3[1], top3[0]] : [top3[0]];

    const orderRank = top3.length >= 3 ? [1, 0, 2] : top3.length === 2 ? [1, 0] : [0];

    wrapper.innerHTML = order
        .map((p, i) => {
            const rank = orderRank[i];
            const kd = calcKD(p.kills, p.deaths);
            const wr = calcWinRate(p.wins, p.games_played);

            return `
      <div class="podium-card ${rankClass[rank]}" data-id="${p.id}" onclick="openPlayerModal(${p.id})">
        <div class="podium-medal">${medals[rank]}</div>
        <img
          class="podium-skin"
          src="${getSkinUrl(p.uuid, 80)}"
          alt="${p.username}"
          onerror="this.src='${getFallbackSkin()}'"
        />
        <div class="podium-pos">${rankLabel[rank]}</div>
        <div class="podium-name">${escapeHtml(p.username)}</div>
        <div class="podium-stats">
          <div class="podium-stat-row podium-wins-badge">
            <span>⚔️ Victorias</span>
            <span>${p.wins}</span>
          </div>
          <div class="podium-stat-row">
            <span>💀 Kills</span>
            <span>${p.kills}</span>
          </div>
          <div class="podium-stat-row">
            <span>📊 K/D</span>
            <span>${kd}</span>
          </div>
          <div class="podium-stat-row">
            <span>🎮 Partidas</span>
            <span>${p.games_played}</span>
          </div>
          <div class="podium-stat-row">
            <span>🏆 Win %</span>
            <span>${wr}%</span>
          </div>
        </div>
      </div>
    `;
        })
        .join("");
}

// ── RENDER TABLE ──────────────────────────────────────────────
function renderTable(players) {
    const tbody = document.getElementById("leaderboard-body");

    if (players.length === 0) {
        tbody.innerHTML = `
      <tr>
        <td colspan="9" style="text-align:center; padding:48px; color:var(--text-muted);">
          No se encontraron jugadores.
        </td>
      </tr>
    `;
        return;
    }

    // Map global rank from allPlayers
    const globalRankMap = {};
    allPlayers.forEach((p, i) => {
        globalRankMap[p.id] = i + 1;
    });

    tbody.innerHTML = players
        .map((p) => {
            const rank = globalRankMap[p.id];
            const kd = calcKD(p.kills, p.deaths);
            const wr = calcWinRate(p.wins, p.games_played);
            const wrNum = parseFloat(wr);
            const kdNum = parseFloat(kd);

            const rankClass = rank === 1 ? "r1" : rank === 2 ? "r2" : rank === 3 ? "r3" : "";
            const top3Class = rank <= 3 ? "top-3" : "";
            const kdClass = kdNum >= 3 ? "kd-high" : kdNum >= 1.5 ? "kd-med" : "";

            return `
      <tr class="${top3Class}" onclick="openPlayerModal(${p.id})">
        <td><span class="rank-cell ${rankClass}">${rank}</span></td>
        <td>
          <div class="player-cell">
            <img
              class="player-avatar"
              src="${getSkinUrl(p.uuid, 32)}"
              alt="${p.username}"
              onerror="this.src='${getFallbackSkin()}'"
            />
            <span class="player-name">${escapeHtml(p.username)}</span>
          </div>
        </td>
        <td><span class="country-flag">${countryFlag(p.country)}</span> ${p.country || "—"}</td>
        <td class="wins-cell">${p.wins}</td>
        <td>${p.kills}</td>
        <td>${p.deaths}</td>
        <td class="kd-cell ${kdClass}">${kd}</td>
        <td>${p.games_played}</td>
        <td>
          <div class="win-bar-wrap">
            <div class="win-bar">
              <div class="win-bar-fill" style="width:${Math.min(wrNum, 100)}%"></div>
            </div>
            <span class="win-pct-text">${wr}%</span>
          </div>
        </td>
      </tr>
    `;
        })
        .join("");
}

// ── RENDER GLOBAL STATS ───────────────────────────────────────
function renderGlobalStats(players) {
    const totalPlayers = players.length;
    const totalGames = players.reduce((s, p) => s + (p.games_played || 0), 0);
    const totalKills = players.reduce((s, p) => s + (p.kills || 0), 0);

    animateNumber(document.getElementById("total-players"), totalPlayers);
    animateNumber(document.getElementById("total-games"), totalGames);
    animateNumber(document.getElementById("total-kills"), totalKills);
}

function animateNumber(el, target) {
    if (!el) return;
    const duration = 1200;
    const start = performance.now();
    const from = 0;
    function update(now) {
        const t = Math.min((now - start) / duration, 1);
        const ease = 1 - Math.pow(1 - t, 3);
        el.textContent = Math.round(from + (target - from) * ease).toLocaleString();
        if (t < 1) requestAnimationFrame(update);
    }
    requestAnimationFrame(update);
}

// ── SORT & FILTER ─────────────────────────────────────────────
function sortPlayers(players, sortKey) {
    return [...players].sort((a, b) => {
        switch (sortKey) {
            case "wins":
                return (b.wins || 0) - (a.wins || 0);
            case "kills":
                return (b.kills || 0) - (a.kills || 0);
            case "kd":
                return parseFloat(calcKD(b.kills, b.deaths)) - parseFloat(calcKD(a.kills, a.deaths));
            case "games_played":
                return (b.games_played || 0) - (a.games_played || 0);
            default:
                return (b.wins || 0) - (a.wins || 0);
        }
    });
}

function filterPlayers(players, query) {
    if (!query.trim()) return players;
    const q = query.toLowerCase();
    return players.filter(
        (p) => p.username.toLowerCase().includes(q) || (p.country && p.country.toLowerCase().includes(q)),
    );
}

function applyFiltersAndRender() {
    const query = document.getElementById("search-input").value;
    allPlayers = sortPlayers(allPlayers, currentSort);
    filteredPlayers = filterPlayers(allPlayers, query);
    renderTable(filteredPlayers);
    renderPodium(sortPlayers(allPlayers, "wins")); // podium always by wins
}

// ── PLAYER MODAL ──────────────────────────────────────────────
function openPlayerModal(playerId) {
    const p = allPlayers.find((p) => p.id === playerId);
    if (!p) return;

    const rank = allPlayers.indexOf(p) + 1;

    document.getElementById("modal-username").textContent = p.username;
    document.getElementById("modal-country").textContent = p.country ? `${countryFlag(p.country)} ${p.country}` : "";
    document.getElementById("modal-rank").textContent = `#${rank}`;
    document.getElementById("modal-skin").src = getSkinUrl(p.uuid, 100);
    document.getElementById("modal-skin").onerror = () => {
        document.getElementById("modal-skin").src = getFallbackSkin();
    };

    document.getElementById("mstat-wins").textContent = p.wins;
    document.getElementById("mstat-kills").textContent = p.kills;
    document.getElementById("mstat-deaths").textContent = p.deaths;
    document.getElementById("mstat-kd").textContent = calcKD(p.kills, p.deaths);
    document.getElementById("mstat-games").textContent = p.games_played;
    document.getElementById("mstat-winrate").textContent = calcWinRate(p.wins, p.games_played) + "%";

    const quoteEl = document.getElementById("modal-quote");
    quoteEl.textContent = p.quote ? `"${p.quote}"` : "";

    document.getElementById("player-modal").classList.remove("hidden");
}

// ── ADMIN PANEL ───────────────────────────────────────────────
function openAdminModal() {
    if (!isAdminUnlocked) {
        const pwd = prompt("Contraseña del panel admin:");
        if (pwd !== ADMIN_PASSWORD) {
            showToast("Contraseña incorrecta.", "error");
            return;
        }
        isAdminUnlocked = true;
    }
    document.getElementById("admin-modal").classList.remove("hidden");
    renderAdminList();
}

function renderAdminList() {
    const container = document.getElementById("admin-players-list");
    if (allPlayers.length === 0) {
        container.innerHTML =
            '<p style="color:var(--text-muted); font-size:0.88rem;">No hay jugadores registrados.</p>';
        return;
    }
    container.innerHTML = allPlayers
        .map(
            (p) => `
    <div class="admin-player-row">
      <img
        src="${getSkinUrl(p.uuid, 32)}"
        alt="${p.username}"
        onerror="this.src='${getFallbackSkin()}'"
      />
      <span class="admin-player-name">${escapeHtml(p.username)}</span>
      <span style="font-size:0.8rem; color:var(--text-muted);">${p.wins}W · ${p.kills}K</span>
      <div class="admin-player-actions">
        <button class="btn-edit" onclick="editPlayer(${p.id})">Editar</button>
        <button class="btn-delete" onclick="deletePlayer(${p.id})">Eliminar</button>
      </div>
    </div>
  `,
        )
        .join("");
}

function editPlayer(id) {
    const p = allPlayers.find((p) => p.id === id);
    if (!p) return;

    editingId = id;
    document.getElementById("edit-player-id").value = id;
    document.getElementById("form-username").value = p.username || "";
    document.getElementById("form-uuid").value = p.uuid || "";
    document.getElementById("form-country").value = p.country || "";
    document.getElementById("form-wins").value = p.wins || 0;
    document.getElementById("form-kills").value = p.kills || 0;
    document.getElementById("form-deaths").value = p.deaths || 0;
    document.getElementById("form-games").value = p.games_played || 0;
    document.getElementById("form-quote").value = p.quote || "";

    document.getElementById("form-cancel-btn").classList.remove("hidden");
    document.getElementById("form-save-btn").textContent = "Guardar Cambios";

    // Scroll to form
    document.getElementById("form-username").scrollIntoView({ behavior: "smooth", block: "center" });
}

function cancelEdit() {
    editingId = null;
    document.getElementById("edit-player-id").value = "";
    document.getElementById("form-username").value = "";
    document.getElementById("form-uuid").value = "";
    document.getElementById("form-country").value = "";
    document.getElementById("form-wins").value = 0;
    document.getElementById("form-kills").value = 0;
    document.getElementById("form-deaths").value = 0;
    document.getElementById("form-games").value = 0;
    document.getElementById("form-quote").value = "";

    document.getElementById("form-cancel-btn").classList.add("hidden");
    document.getElementById("form-save-btn").textContent = "Guardar Jugador";
}

async function savePlayer() {
    const username = document.getElementById("form-username").value.trim();
    if (!username) {
        showToast("El nombre del jugador es obligatorio.", "error");
        return;
    }

    const payload = {
        username,
        uuid: document.getElementById("form-uuid").value.trim() || null,
        country: document.getElementById("form-country").value.trim() || null,
        wins: parseInt(document.getElementById("form-wins").value) || 0,
        kills: parseInt(document.getElementById("form-kills").value) || 0,
        deaths: parseInt(document.getElementById("form-deaths").value) || 0,
        games_played: parseInt(document.getElementById("form-games").value) || 0,
        quote: document.getElementById("form-quote").value.trim() || null,
    };

    try {
        let error;
        if (editingId) {
            ({ error } = await db.from("players").update(payload).eq("id", editingId));
        } else {
            ({ error } = await db.from("players").insert(payload));
        }
        if (error) throw error;

        showToast(editingId ? "Jugador actualizado ✓" : "Jugador añadido ✓", "success");
        cancelEdit();
        await loadAll();
        renderAdminList();
    } catch (err) {
        showToast("Error: " + err.message, "error");
    }
}

async function deletePlayer(id) {
    const p = allPlayers.find((p) => p.id === id);
    if (!p) return;
    if (!confirm(`¿Eliminar a "${p.username}"? Esta acción no se puede deshacer.`)) return;

    try {
        const { error } = await db.from("players").delete().eq("id", id);
        if (error) throw error;
        showToast("Jugador eliminado.", "success");
        await loadAll();
        renderAdminList();
    } catch (err) {
        showToast("Error: " + err.message, "error");
    }
}

// ── LOAD ALL DATA ─────────────────────────────────────────────
async function loadAll() {
    const players = await fetchPlayers();
    allPlayers = sortPlayers(players, currentSort);
    filteredPlayers = allPlayers;

    renderGlobalStats(allPlayers);
    renderPodium(allPlayers);
    renderTable(allPlayers);
}

// ── TOAST ─────────────────────────────────────────────────────
let toastTimer = null;
function showToast(message, type = "info") {
    const toast = document.getElementById("toast");
    toast.textContent = message;
    toast.className = `toast toast-${type}`;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
        toast.classList.add("hidden");
    }, 3500);
}

// ── PARTICLES ─────────────────────────────────────────────────
function initParticles() {
    const canvas = document.getElementById("particles-canvas");
    const ctx = canvas.getContext("2d");
    let W = window.innerWidth;
    let H = window.innerHeight;

    canvas.width = W;
    canvas.height = H;

    window.addEventListener("resize", () => {
        W = window.innerWidth;
        H = window.innerHeight;
        canvas.width = W;
        canvas.height = H;
    });

    // Embers / sparks
    const embers = Array.from({ length: 55 }, () => createEmber(W, H));

    function createEmber(W, H, fromBottom = false) {
        return {
            x: Math.random() * W,
            y: fromBottom ? H + 10 : Math.random() * H,
            vx: (Math.random() - 0.5) * 0.6,
            vy: -(Math.random() * 1.2 + 0.3),
            size: Math.random() * 2.5 + 0.5,
            life: Math.random(),
            maxLife: Math.random() * 0.6 + 0.4,
            color: Math.random() < 0.6 ? "#e8841a" : Math.random() < 0.5 ? "#f5a640" : "#c0392b",
        };
    }

    function draw() {
        ctx.clearRect(0, 0, W, H);

        embers.forEach((e, i) => {
            e.x += e.vx + Math.sin(Date.now() * 0.001 + i) * 0.3;
            e.y += e.vy;
            e.life -= 0.003;

            if (e.life <= 0 || e.y < -20) {
                embers[i] = createEmber(W, H, true);
                return;
            }

            const alpha = Math.min(e.life / e.maxLife, 1) * 0.8;
            ctx.save();
            ctx.globalAlpha = alpha;
            ctx.fillStyle = e.color;
            ctx.shadowBlur = 6;
            ctx.shadowColor = e.color;
            ctx.beginPath();
            ctx.arc(e.x, e.y, e.size, 0, Math.PI * 2);
            ctx.fill();
            ctx.restore();
        });

        requestAnimationFrame(draw);
    }

    draw();
}

// ── ESCAPE HTML ───────────────────────────────────────────────
function escapeHtml(str) {
    return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// ── NAVBAR SCROLL ─────────────────────────────────────────────
window.addEventListener(
    "scroll",
    () => {
        const nav = document.querySelector(".navbar");
        nav.classList.toggle("scrolled", window.scrollY > 60);
    },
    { passive: true },
);

// ── INIT ──────────────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", () => {
    // Particles
    initParticles();

    // Load data
    loadAll();

    // Navbar smooth scroll
    document.querySelectorAll('.nav-link[href^="#"]').forEach((link) => {
        link.addEventListener("click", (e) => {
            e.preventDefault();
            const target = document.querySelector(link.getAttribute("href"));
            if (target) target.scrollIntoView({ behavior: "smooth" });
        });
    });

    // Sort tabs
    document.querySelectorAll(".sort-tab").forEach((tab) => {
        tab.addEventListener("click", () => {
            document.querySelectorAll(".sort-tab").forEach((t) => t.classList.remove("active"));
            tab.classList.add("active");
            currentSort = tab.dataset.sort;
            applyFiltersAndRender();
        });
    });

    // Search
    document.getElementById("search-input").addEventListener("input", () => {
        applyFiltersAndRender();
    });

    // Admin button
    document.getElementById("admin-btn").addEventListener("click", openAdminModal);

    // Close modals
    document.getElementById("modal-close-btn").addEventListener("click", () => {
        document.getElementById("player-modal").classList.add("hidden");
    });
    document.getElementById("admin-close-btn").addEventListener("click", () => {
        document.getElementById("admin-modal").classList.add("hidden");
    });
    document.getElementById("player-modal").addEventListener("click", (e) => {
        if (e.target === e.currentTarget) e.currentTarget.classList.add("hidden");
    });
    document.getElementById("admin-modal").addEventListener("click", (e) => {
        if (e.target === e.currentTarget) e.currentTarget.classList.add("hidden");
    });

    // Admin form
    document.getElementById("form-save-btn").addEventListener("click", savePlayer);
    document.getElementById("form-cancel-btn").addEventListener("click", cancelEdit);

    // Keyboard
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") {
            document.getElementById("player-modal").classList.add("hidden");
            document.getElementById("admin-modal").classList.add("hidden");
        }
    });
});

// Expose to HTML onclick handlers
window.openPlayerModal = openPlayerModal;
window.editPlayer = editPlayer;
window.deletePlayer = deletePlayer;
