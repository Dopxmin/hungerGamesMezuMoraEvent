/* ═══════════════════════════════════════════════════════════
   MINEMORA · HUNGER GAMES — admin.js
   Autenticación via Supabase Auth (email + password).
   Solo el usuario registrado en Supabase puede entrar.

   ► CONFIGURACIÓN
     Pon tu URL y anon key de Supabase.
     La contraseña del admin se gestiona directamente en
     Supabase → Authentication → Users. NUNCA en este archivo.
   ═══════════════════════════════════════════════════════════ */

// ── CONFIG ───────────────────────────────────────────────────
const SUPABASE_URL = "https://ymptkktodbzmfwhqbajj.supabase.co";
const SUPABASE_ANON_KEY =
    "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InltcHRra3RvZGJ6bWZ3aHFiYWpqIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NzkxMzUzNTYsImV4cCI6MjA5NDcxMTM1Nn0.S9osMlyFNJiO6FQSHFWmG5HZ0kI-OTm6JHuB-rB6o2E";
// ─────────────────────────────────────────────────────────────

// Email del único administrador permitido.
// Supabase ya verifica la contraseña; esto añade una capa extra
// para que ningún otro usuario de tu proyecto pueda entrar.
const ALLOWED_EMAIL = "admin@0fu5c.sec";

const { createClient } = supabase;
const db = createClient(SUPABASE_URL, SUPABASE_ANON_KEY);

// ── STATE ─────────────────────────────────────────────────────
let allPlayers = [];
let editingId = null;
let pendingDeleteId = null;

// ── AUTH ──────────────────────────────────────────────────────
async function initAuth() {
    // Comprueba si ya hay sesión activa (token en localStorage de Supabase)
    const {
        data: { session },
    } = await db.auth.getSession();

    if (session && session.user.email === ALLOWED_EMAIL) {
        showPanel();
    } else {
        // Si hay sesión de otro usuario, la cerramos de inmediato
        if (session) await db.auth.signOut();
        showLoginGate();
    }
}

function showLoginGate() {
    document.getElementById("login-gate").style.display = "flex";
    document.getElementById("login-email").focus();
}

async function attemptLogin() {
    const email = document.getElementById("login-email").value.trim();
    const password = document.getElementById("login-password").value;
    const errorEl = document.getElementById("login-error");
    const btn = document.getElementById("login-btn");
    const btnText = document.getElementById("login-btn-text");

    // Bloquea si el email no es el permitido (sin siquiera tocar Supabase)
    if (email.toLowerCase() !== ALLOWED_EMAIL) {
        showLoginError("Acceso no autorizado.");
        return;
    }

    if (!email || !password) {
        showLoginError("Completa todos los campos.");
        return;
    }

    btn.disabled = true;
    btnText.textContent = "Verificando...";
    errorEl.classList.add("hidden");

    const { data, error } = await db.auth.signInWithPassword({ email, password });

    btn.disabled = false;
    btnText.textContent = "Entrar";

    if (error) {
        // Muestra el error exacto en consola para diagnóstico
        console.error("[Supabase Auth Error]", error.message, error);
        const msg = translateAuthError(error.message);
        showLoginError(msg);
        document.getElementById("login-password").value = "";
        document.getElementById("login-password").focus();
        shakeLoginBox();
        return;
    }

    // Doble verificación: el email del token debe coincidir
    if (data.user.email !== ALLOWED_EMAIL) {
        await db.auth.signOut();
        showLoginError("Acceso no autorizado.");
        return;
    }

    showPanel();
}

async function logout() {
    await db.auth.signOut();
    location.reload();
}

function showPanel() {
    document.getElementById("login-gate").style.display = "none";
    document.getElementById("admin-panel").classList.remove("hidden");
    loadAll();
}

function showLoginError(msg) {
    const el = document.getElementById("login-error");
    el.textContent = msg;
    el.classList.remove("hidden");
}

function shakeLoginBox() {
    const box = document.querySelector(".login-box");
    box.classList.remove("shake");
    void box.offsetWidth; // reflow para reiniciar animación
    box.classList.add("shake");
}

function translateAuthError(msg) {
    if (msg.includes("Invalid login credentials")) return "Correo o contraseña incorrectos.";
    if (msg.includes("Email not confirmed")) return "Confirma tu correo antes de entrar.";
    if (msg.includes("Too many requests")) return "Demasiados intentos. Espera unos minutos.";
    if (msg.includes("User not found")) return "Usuario no encontrado.";
    return "Error al iniciar sesión. Intenta de nuevo.";
}

// Escucha cambios de sesión (ej: token expirado)
db.auth.onAuthStateChange((event, session) => {
    if (event === "SIGNED_OUT" || (event === "TOKEN_REFRESHED" && !session)) {
        location.reload();
    }
});

// ── SUPABASE DATA HELPERS ────────────────────────────────────
async function fetchPlayers() {
    const { data, error } = await db.from("players").select("*").order("wins", { ascending: false });
    if (error) {
        showToast("Error: " + error.message, "error");
        return [];
    }
    return data || [];
}

async function upsertPlayer(payload, id = null) {
    if (id) {
        const { error } = await db.from("players").update(payload).eq("id", id);
        if (error) throw error;
    } else {
        const { error } = await db.from("players").insert(payload);
        if (error) throw error;
    }
}

async function removePlayer(id) {
    const { error } = await db.from("players").delete().eq("id", id);
    if (error) throw error;
}

// ── HELPERS ───────────────────────────────────────────────────
function getSkinUrl(uuid, size = 44) {
    if (!uuid?.trim()) return getFallback();
    return `https://crafatar.com/avatars/${uuid.replace(/-/g, "")}?size=${size}&overlay=true`;
}
function getFallback() {
    return "https://crafatar.com/avatars/8667ba71b85a4004af54457a9734eed7?size=44&overlay=true";
}
function calcKD(k, d) {
    if (!d) return k > 0 ? k.toFixed(2) : "0.00";
    return (k / d).toFixed(2);
}
function escapeHtml(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}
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
    };
    return flags[code.toUpperCase()] || "🏳️";
}

// ── LOAD ALL ──────────────────────────────────────────────────
async function loadAll() {
    allPlayers = await fetchPlayers();
    renderPlayersTab();
    renderStatsTab();
}

// ── TAB: PLAYERS ──────────────────────────────────────────────
function renderPlayersTab(query = "") {
    const grid = document.getElementById("players-grid");
    const countEl = document.getElementById("player-count");

    let list = allPlayers;
    if (query.trim()) {
        const q = query.toLowerCase();
        list = allPlayers.filter(
            (p) => p.username.toLowerCase().includes(q) || (p.country && p.country.toLowerCase().includes(q)),
        );
    }

    countEl.textContent = `${list.length} jugador${list.length !== 1 ? "es" : ""}`;

    if (list.length === 0) {
        grid.innerHTML = `
      <div style="grid-column:1/-1; padding:40px 0; color:var(--text-muted); font-size:0.9rem;">
        No se encontraron jugadores.
      </div>`;
        return;
    }

    grid.innerHTML = list
        .map(
            (p, i) => `
    <div class="player-admin-card" style="animation-delay:${i * 0.03}s">
      <img
        class="pac-skin"
        src="${getSkinUrl(p.uuid, 44)}"
        alt="${p.username}"
        onerror="this.src='${getFallback()}'"
      />
      <div class="pac-info">
        <div class="pac-name">${escapeHtml(p.username)} ${p.country ? countryFlag(p.country) : ""}</div>
        <div class="pac-meta">
          <span>${p.wins}</span> victorias ·
          <span>${p.kills}</span> kills ·
          K/D <span>${calcKD(p.kills, p.deaths)}</span>
        </div>
      </div>
      <div class="pac-actions">
        <button class="btn-edit btn-sm" onclick="startEdit(${p.id})">Editar</button>
        <button class="btn-delete btn-sm" onclick="confirmDelete(${p.id})">Eliminar</button>
      </div>
    </div>
  `,
        )
        .join("");
}

// ── TAB: FORM ─────────────────────────────────────────────────
function resetForm() {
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
    document.getElementById("form-section-title").textContent = "Añadir Jugador";
    document.getElementById("form-save-btn").textContent = "Guardar Jugador";
    document.getElementById("form-cancel-btn").classList.add("hidden");
    updateSkinPreview("");
}

function startEdit(id) {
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

    document.getElementById("form-section-title").textContent = `Editando: ${p.username}`;
    document.getElementById("form-save-btn").textContent = "Guardar Cambios";
    document.getElementById("form-cancel-btn").classList.remove("hidden");

    updateSkinPreview(p.uuid);
    switchTab("add");
}

async function savePlayer() {
    const username = document.getElementById("form-username").value.trim();
    if (!username) {
        showToast("El nombre del jugador es obligatorio.", "error");
        document.getElementById("form-username").focus();
        return;
    }

    const btn = document.getElementById("form-save-btn");
    btn.disabled = true;
    btn.textContent = "Guardando...";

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
        await upsertPlayer(payload, editingId);
        showToast(editingId ? `✓ ${username} actualizado` : `✓ ${username} añadido`, "success");
        resetForm();
        await loadAll();
        switchTab("players");
    } catch (err) {
        showToast("Error: " + err.message, "error");
    } finally {
        btn.disabled = false;
        btn.textContent = editingId ? "Guardar Cambios" : "Guardar Jugador";
    }
}

// ── SKIN PREVIEW ──────────────────────────────────────────────
function updateSkinPreview(uuid) {
    const img = document.getElementById("skin-preview-img");
    const empty = document.getElementById("skin-preview-empty");

    if (!uuid?.trim()) {
        img.classList.remove("loaded");
        empty.style.display = "block";
        return;
    }

    img.src = getSkinUrl(uuid.trim(), 72);
    img.onload = () => {
        img.classList.add("loaded");
        empty.style.display = "none";
    };
    img.onerror = () => {
        img.classList.remove("loaded");
        empty.style.display = "block";
    };
}

// ── TAB: STATS ────────────────────────────────────────────────
function renderStatsTab() {
    const totalPlayers = allPlayers.length;
    const totalGames = allPlayers.reduce((s, p) => s + (p.games_played || 0), 0);
    const totalKills = allPlayers.reduce((s, p) => s + (p.kills || 0), 0);
    const totalDeaths = allPlayers.reduce((s, p) => s + (p.deaths || 0), 0);

    document.getElementById("ov-players").textContent = totalPlayers;
    document.getElementById("ov-games").textContent = totalGames.toLocaleString();
    document.getElementById("ov-kills").textContent = totalKills.toLocaleString();
    document.getElementById("ov-kd").textContent = calcKD(totalKills, totalDeaths);

    const byWins = [...allPlayers].sort((a, b) => (b.wins || 0) - (a.wins || 0)).slice(0, 5);
    const byKills = [...allPlayers].sort((a, b) => (b.kills || 0) - (a.kills || 0)).slice(0, 5);
    const byKD = [...allPlayers]
        .sort((a, b) => parseFloat(calcKD(b.kills, b.deaths)) - parseFloat(calcKD(a.kills, a.deaths)))
        .slice(0, 5);

    renderTopList("top-wins-list", byWins, (p) => p.wins + " victorias");
    renderTopList("top-kills-list", byKills, (p) => p.kills + " kills");
    renderTopList("top-kd-list", byKD, (p) => "K/D " + calcKD(p.kills, p.deaths));
}

function renderTopList(containerId, players, valueFn) {
    const ranks = ["r1", "r2", "r3", "", ""];
    document.getElementById(containerId).innerHTML = players
        .map(
            (p, i) => `
    <div class="top-list-row">
      <span class="top-list-rank ${ranks[i]}">${i + 1}</span>
      <img class="top-list-skin" src="${getSkinUrl(p.uuid, 28)}"
           onerror="this.src='${getFallback()}'" />
      <span class="top-list-name">${escapeHtml(p.username)}</span>
      <span class="top-list-val">${valueFn(p)}</span>
    </div>
  `,
        )
        .join("");
}

// ── DELETE CONFIRM ────────────────────────────────────────────
function confirmDelete(id) {
    const p = allPlayers.find((p) => p.id === id);
    if (!p) return;
    pendingDeleteId = id;
    document.getElementById("confirm-msg").textContent =
        `¿Seguro que quieres eliminar a "${p.username}"? Esta acción no se puede deshacer.`;
    document.getElementById("confirm-modal").classList.remove("hidden");
}

async function executeDelete() {
    if (!pendingDeleteId) return;
    const p = allPlayers.find((p) => p.id === pendingDeleteId);
    try {
        await removePlayer(pendingDeleteId);
        showToast(`${p?.username || "Jugador"} eliminado.`, "success");
        pendingDeleteId = null;
        document.getElementById("confirm-modal").classList.add("hidden");
        await loadAll();
    } catch (err) {
        showToast("Error: " + err.message, "error");
    }
}

// ── TAB SWITCHING ─────────────────────────────────────────────
function switchTab(tabId) {
    document.querySelectorAll(".admin-tab").forEach((t) => {
        t.classList.toggle("active", t.dataset.tab === tabId);
    });
    document.querySelectorAll(".admin-content").forEach((s) => {
        s.classList.toggle("active", s.id === `tab-${tabId}`);
        s.classList.toggle("hidden", s.id !== `tab-${tabId}`);
    });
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

// ── INIT ──────────────────────────────────────────────────────
document.addEventListener("DOMContentLoaded", () => {
    initAuth();

    // Login form
    document.getElementById("login-btn").addEventListener("click", attemptLogin);
    document.getElementById("login-password").addEventListener("keydown", (e) => {
        if (e.key === "Enter") attemptLogin();
    });
    document.getElementById("login-email").addEventListener("keydown", (e) => {
        if (e.key === "Enter") document.getElementById("login-password").focus();
    });

    // Tab buttons
    document.querySelectorAll(".admin-tab").forEach((tab) => {
        tab.addEventListener("click", () => switchTab(tab.dataset.tab));
    });

    // Logout
    document.getElementById("logout-btn").addEventListener("click", logout);

    // Form
    document.getElementById("form-save-btn").addEventListener("click", savePlayer);
    document.getElementById("form-cancel-btn").addEventListener("click", () => {
        resetForm();
        switchTab("players");
    });

    // UUID → skin preview en tiempo real
    document.getElementById("form-uuid").addEventListener("input", (e) => {
        updateSkinPreview(e.target.value);
    });

    // Búsqueda en tab jugadores
    document.getElementById("admin-search").addEventListener("input", (e) => {
        renderPlayersTab(e.target.value);
    });

    // Confirm modal
    document.getElementById("confirm-ok").addEventListener("click", executeDelete);
    document.getElementById("confirm-cancel").addEventListener("click", () => {
        pendingDeleteId = null;
        document.getElementById("confirm-modal").classList.add("hidden");
    });
    document.getElementById("confirm-modal").addEventListener("click", (e) => {
        if (e.target === e.currentTarget) {
            pendingDeleteId = null;
            e.currentTarget.classList.add("hidden");
        }
    });

    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") document.getElementById("confirm-modal").classList.add("hidden");
    });
});

// Expuesto para onclick inline
window.startEdit = startEdit;
window.confirmDelete = confirmDelete;
