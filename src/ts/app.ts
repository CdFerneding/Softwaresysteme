// type-only import for shapes used in function signatures (erased at runtime)
import type { WireShape } from "./drawer/wire.js";

let drawerMod: any | null = null;
let shapesMod: any | null = null;
let preloadDrawerPromise: Promise<void> | null = null;

const murl = (rel: string) => new URL(rel, import.meta.url).href;

// track jwt server side log (task 5.3) test
let jwtLoggedThisSession = false;

// web socket vars
let socket: WebSocket | null = null;
let clientId: string | null = null;
let activeCanvasId: string | null = null;
let wsShouldReconnect = false;
let selfUserId: string | undefined;

type Match = {
    html: string;
    protected?: boolean;
    params?: Record<string, string>
};

// ---------------- Router logic ----------------

const router = async () => {
    //console.log("Router triggered for:", location.pathname);

    // Determine route, default to home
    const m = match(location.pathname);

    // if canvas_id changes going into new pathname, disconnect websocket
    const nextId = m.params?.id ?? null;
    if (activeCanvasId && nextId !== activeCanvasId) {
        await disconnectWebSocket();
    }

    // If route is protected, validate JWT first. Redirect to login if not authenticated
    if (m.protected) {
        const authResp = await fetch('/api/check', { method: 'GET', credentials: 'include' });
        if (authResp.status !== 200) return navigateTo('/login');
    }

    // log JWT on server side
    if (!jwtLoggedThisSession) {
        await fetch('/api/jwt-log', { method: 'GET', credentials: 'include' });
        jwtLoggedThisSession = true;
    }

    // load the correct fragment
    //console.log("Loading HTML fragment:", m.html);
    const resp = await fetch(m.html, m.protected ? { credentials: 'include' } : undefined);
    if (!resp.ok) {
        console.error(`Failed to load ${m.html}:`, resp.statusText);
        if (m.protected) navigateTo('/login');
        return;
    }

    // inject HTML
    const appDiv = document.querySelector("#app");
    if (!appDiv) return console.error("No #app element found to inject HTML!");
    appDiv.innerHTML = await resp.text();

    // --- page specific js ---
    if (location.pathname === "/") {
        // load canvases on home page
        await loadCanvases();
    }

    // id is given, which happens when the pattern /canvas/:id is matched.
    const newCanvasId = m.params?.id;

    if (newCanvasId) {
        // check whether the canvas exists
        const existsResp = await fetch(`/api/canvas/${newCanvasId}`, { method: 'GET', credentials: 'include' });
        if (existsResp.status !== 200) {
            console.error(`Canvas ${newCanvasId} does not exist`);
            alert("This canvas does not exist. You will now be redirected.");
            // redirect the user to the homepage
            window.location.href = "/";
            return;
        }

        // ensure modules are loaded before WS messages arrive
        await preloadDrawer();

        connectWebSocket(newCanvasId);
    }


    if (location.pathname === "/profile") {
        // Load html elements
        const user_id = document.getElementById('currentUserId') as HTMLElement | null;
        const email = document.getElementById('currentEmail') as HTMLElement | null;
        const display_name = document.getElementById('currentDisplayName') as HTMLElement | null;

        // Fetch user data from API
        const userResp = await fetch('/api/profile', {
            method: 'GET',
            credentials: 'include'
        });

        if (userResp.status !== 200) {
            console.error("Failed to fetch user profile:", userResp.statusText);
            return;
        }

        const userData = await userResp.json();

        //console.log("User data:", userData);
        if (user_id) user_id.innerText = userData.user_id ?? "";
        if (email) email.innerText = userData.email ?? "";
        if (display_name) display_name.innerText = userData.display_name ?? "(not set)";

    }
};

// close ws connection on tab switch
window.addEventListener("beforeunload", () => disconnectWebSocket());
window.addEventListener("pagehide", () => disconnectWebSocket(), { capture: true });

window.addEventListener("popstate", async () => {
    // Leaving a canvas via browser back?
    const m = match(location.pathname);
    const nextId = m.params?.id ?? null;
    if (activeCanvasId && nextId !== activeCanvasId) {
        await disconnectWebSocket();
    }
    router();
});

const checkAuthAndToggleLogout = async () => {
    const logoutBtn = document.getElementById('logoutBtn') as HTMLButtonElement;
    try {
        const authResp = await fetch('/api/check', { method: 'GET', credentials: 'include' });
        if (authResp.status === 200) {
            // User is authenticated -> show logout
            logoutBtn.style.display = 'inline-block';
        } else {
            // No JWT -> hide logout
            logoutBtn.style.display = 'none';
        }
    } catch (err) {
        console.error("Auth check failed:", err);
        logoutBtn.style.display = 'none';
    }
};

document.addEventListener("DOMContentLoaded", async () => {
    await checkAuthAndToggleLogout();

    // make navigation links SPWA
    document.body.addEventListener("click", e => {
        const target = e.target as HTMLElement;
        if (target.matches("[data-link]")) {
            e.preventDefault();
            navigateTo((target as HTMLAnchorElement).getAttribute('href')!);
        }
    });

    // Logout handler
    document.getElementById('logoutBtn')?.addEventListener('click', async () => {
        const res = await fetch('/logout', { method: 'POST' });
        if (res.ok) {
            window.location.href = '/login';
        }
    });

    router();
});

// attach ONCE (e.g., in DOMContentLoaded)
document.body.addEventListener("click", async (e) => {
    const target = e.target as HTMLElement;

    // --- Create canvas button (#createCanvasBtn) ---
    const createBtn = target.closest<HTMLButtonElement>("#createCanvasBtn");
    if (createBtn) {
        e.preventDefault();
        if (createBtn.disabled) return;
        createBtn.disabled = true;
        try {
            const resp = await fetch("/api/canvas", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "include",
            });
            if (resp.ok) {
                await loadCanvases();
            } else {
                const txt = await resp.text().catch(() => "");
                alert(`Failed to create canvas: ${resp.status} ${txt}`);
            }
        } finally {
            createBtn.disabled = false;
        }
        return; // important: don't fall through to delete branch
    }

    // --- Delete canvas buttons (button.deleteCanvas[data-canvas-id]) ---
    const deleteBtn = target.closest<HTMLButtonElement>("button.deleteCanvas");
    if (deleteBtn) {
        e.preventDefault();
        e.stopPropagation(); // avoid any parent [data-link] navigation

        const id = deleteBtn.dataset.canvasId;
        if (!id) return;

        if (!confirm(`Delete canvas ${id}? This cannot be undone.`)) return;

        // Ensure this matches your server route (plural vs singular)
        const resp = await fetch(`/api/canvas/${encodeURIComponent(id)}`, {
            method: "DELETE",
            credentials: "include",
        });

        if (resp.ok) {
            await loadCanvases();
        } else {
            const text = await resp.text().catch(() => "");
            alert(`Failed to delete canvas: ${resp.status} ${text}`);
        }
        return;
    }

    // unsubscribe button
    const unsubscribeButton = target.closest<HTMLButtonElement>("button.unsubscribeCanvas");
    if (unsubscribeButton) {
        e.preventDefault();
        e.stopPropagation(); // avoid any parent [data-link] navigation

        const id = unsubscribeButton.dataset.canvasId;
        if (!id) return;

        if (!confirm(`Unsubscribe from canvas ${id}? You will lose all permissions for the canvas if you had any. You can re-subscribe the canvas later so long you have the canvas link.`)) return;

        const resp = await fetch(`/api/canvas/${encodeURIComponent(id)}`, {
            method: "POST",
            credentials: "include",
        });

        if (resp.ok) {
            await loadCanvases();
        } else {
            const text = await resp.text().catch(() => "");
            alert(`Failed to unsubscribe from canvas: ${resp.status} ${text}`);
        }
        return;
    }
});


// ----------------------START: Handle Canvases---------------------- 
type CanvasInfo = {
    id: string;
    perm: string;
    participants: Array<{ user_id: string; display_name?: string; perm: string }>;
};

async function loadCanvases() {
    const listContainer = document.getElementById('canvasList');
    if (!listContainer) {
        console.error("Canvas list container not found.");
        return;
    }
    try {
        const resp = await fetch('/api/canvas', { credentials: 'include' });
        if (!resp.ok) {
            listContainer.innerHTML = `<p>Failed to load canvases.</p>`;
            return;
        }

        const canvases: CanvasInfo[] = await resp.json();
        if (canvases.length === 0) {
            listContainer.innerHTML = `<p>No canvases yet. Create one!</p>`;
            return;
        }

        // Create list
        const ul = document.createElement('ul');
        canvases.forEach(c => {
            const li = document.createElement('li');
            li.innerHTML = `
                    <a href="/canvas/${c.id}" data-link>${c.id}</a> with permission: "${c.perm}"
                `;
            // Owners are able to delete the canvas
            if (c.perm === "O") {
                const deleteBtn = document.createElement("button");
                deleteBtn.innerText = "Delete";
                deleteBtn.classList.add("deleteCanvas");
                deleteBtn.setAttribute("data-canvas-id", c.id);
                li.appendChild(deleteBtn);
            } else {
                const unsubscribeButton = document.createElement("button");
                unsubscribeButton.innerText = "Unsubscribe";
                unsubscribeButton.classList.add("unsubscribeCanvas");
                unsubscribeButton.setAttribute("data-canvas-id", c.id);
                li.appendChild(unsubscribeButton);
            }
            ul.appendChild(li);
        });
        listContainer.innerHTML = "";
        listContainer.appendChild(ul);

    } catch (err) {
        console.error("Error loading canvases:", err);
        listContainer.innerHTML = `<p>Error loading canvases.</p>`;
    }
}
// ----------------------END: Handle Canvases---------------------- 

// ---------------- Helper functions ----------------
function match(pathname: string): Match {
    if (pathname === "/") return { html: "html/home.html", protected: true };
    if (pathname === "/login") return { html: "html/login.html" };
    if (pathname === "/register") return { html: "html/register.html" };
    if (pathname === "/profile") return { html: "html/profile.html", protected: true };

    const m = pathname.match(/^\/canvas\/([^/]+)$/);
    if (m) {
        //console.log("canvas path match!");
        return { html: "html/canvas.html", protected: true, params: { id: m[1] } };
    }

    // default
    return { html: "html/home.html", protected: true };
}

function sleep(ms: number) { return new Promise(r => setTimeout(r, ms)); }

// ================ Helpers for participant permission editing and rendering ======================
const PERM_ORDER = ["R", "W", "V", "M", "CO", "O"] as const;
type Perm = (typeof PERM_ORDER)[number];

let moderated = false;   // per-canvas flag
let writeEnabled = false;

// Track participants for the current canvas
const participantsState = new Map<string, { user_id: string; display_name?: string; perm: Perm }>();

const canWrite = (perm: Perm | "", moderated: boolean) =>
    moderated
        ? ["V", "M", "CO", "O"].includes(perm as any)   // moderated: W cannot draw
        : ["W", "V", "M", "CO", "O"].includes(perm as any); // normal: W and up can draw

async function setWriteEnabled(flag: boolean) {
    writeEnabled = flag;
    const { setDrawingEnabled } = await import(murl("js/drawer/index.js"));
    setDrawingEnabled(flag);
}

function cadEditParticipantPerm(actor: Perm | "", target: { user_id: string; perm: Perm }, selfUserId?: string) {
    if (!actor) return false;
    if (target.user_id === selfUserId) return false; // never edit yourself
    switch (actor) {
        case "O": return true; // can edit anyone (UI will allow selecting any role)
        case "CO": return ["R", "W", "V", "M"].includes(target.perm); // cannot touch CO/O
        case "M": return ["R", "W", "V"].includes(target.perm);     // only below M
        default: return false;
    }
}

function editableTargets(actor: Perm | ""): Perm[] {
    switch (actor) {
        case "O": return ["R", "W", "V", "M", "CO"];  // no changes of O possible. If the owner wants to delegate setModerator permissions, he can add a Co-Owner (CO)
        case "CO": return ["R", "W", "V", "M"];       // may NOT assign CO/O
        case "M": return ["R", "W", "V"];           // may NOT assign M/CO/O
        default: return [];
    }
}

function makeParticipantLi(
    p: { user_id: string; display_name?: string; perm: Perm },
    actorPerm: Perm | "",
    canvasId: string,
    socket: WebSocket | null,
    selfUserId?: string
) {
    const label = (p.display_name && p.display_name.trim()) ? p.display_name : p.user_id;

    const li = document.createElement("li");
    li.dataset.userId = p.user_id;

    const span = document.createElement("span");
    span.className = "participant-label";
    span.textContent = `${label} (${p.perm})`;
    li.appendChild(span);

    if (cadEditParticipantPerm(actorPerm, p, selfUserId)) {
        const select = document.createElement("select");
        select.className = "perm-select";
        select.dataset.userId = p.user_id;

        // allowed assignments for this viewer
        for (const perm of editableTargets(actorPerm)) {
            const opt = document.createElement("option");
            opt.value = perm;
            opt.textContent = perm;
            if (perm === p.perm) opt.selected = true;
            select.appendChild(opt);
        }

        select.onchange = () => {
            const newPerm = select.value as Perm;
            // optimistic label
            span.textContent = `${label} (${newPerm})`;
            socket?.send(JSON.stringify({
                type: "updatePermission",
                canvasId,
                participant: {
                    userId: p.user_id,
                    displayName: p.display_name,
                    perm: newPerm
                },
            }));
        };

        li.appendChild(document.createTextNode(" "));
        li.appendChild(select);
    }

    return li;
}

function renderParticipantsList(
    participants: Array<{ user_id: string; display_name?: string; perm: Perm }>,
    actorPerm: Perm | "",
    canvasId: string,
    socket: WebSocket | null,
    selfUserId?: string
) {
    const box = document.getElementById("participants");
    if (!box) return;

    const ul = document.createElement("ul");
    // optional: keep a stable order (by rank desc then name)
    participants.sort((a, b) => {
        const r = PERM_ORDER.indexOf(b.perm) - PERM_ORDER.indexOf(a.perm);
        if (r) return r;
        const la = (a.display_name || a.user_id).toLowerCase();
        const lb = (b.display_name || b.user_id).toLowerCase();
        return la.localeCompare(lb);
    });

    for (const p of participants) {
        ul.appendChild(makeParticipantLi(p, actorPerm, canvasId, socket, selfUserId));
    }

    box.innerHTML = "";
    box.appendChild(ul);
}

function upsertParticipant(
    p: { user_id: string; display_name?: string; perm: Perm },
    actorPerm: Perm | "",
    canvasId: string,
    socket: WebSocket | null,
    selfUserId?: string
) {
    const box = document.getElementById("participants");
    if (!box) return;
    const ul = box.querySelector("ul") || document.createElement("ul");
    const existing = [...ul.querySelectorAll("li")].find(li => li.dataset.userId === p.user_id);
    const li = makeParticipantLi(p, actorPerm, canvasId, socket, selfUserId);
    if (existing) ul.replaceChild(li, existing); else ul.appendChild(li);
    if (!box.contains(ul)) box.appendChild(ul);
}

function removeParticipant(user_id: string) {
    const box = document.getElementById("participants");
    const ul = box?.querySelector("ul");
    if (!ul) return;
    const li = [...ul.querySelectorAll("li")].find(li => li.dataset.userId === user_id);
    if (li) ul.removeChild(li);
}

async function connectWebSocket(canvasId: string) {
    // ws for current canvas is already setup
    if (socket && activeCanvasId === canvasId && socket.readyState === WebSocket.OPEN) return;

    // close if open
    if (socket) disconnectWebSocket();

    // update current canvas id
    activeCanvasId = canvasId;
    wsShouldReconnect = true;

    // create websocket connection:
    //console.log("Connecting WebSocket for canvasId:", canvasId);
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const url = `${proto}://${location.host}/channel`;
    socket = new WebSocket(url);

    // active user_id:
    let currentClientPerm: Perm | "" = "";

    // register for current canvas
    socket.onopen = () => {
        // nach Verbindungsaufbau der Canvas beitreten
        socket?.send(JSON.stringify({ type: "registerForCanvas", canvasId }));
    };

    // handle messages
    socket.onmessage = async (ev) => {
        let msg: any;
        try {
            msg = JSON.parse(ev.data);
            //console.log("WebSocket message received with message type:", msg.type);
        } catch {
            return;
        }

        if (msg.canvasId && activeCanvasId && msg.canvasId !== activeCanvasId) {
            return;
        }

        switch (msg.type) {
            case "registered": {
                clientId = msg.clientId;
                if (!clientId) return;

                shapesMod.setShapeIdPrefixFromClientId(clientId);

                // bound WS senders respect writeEnabled
                const sendAddShape = (shape: WireShape) => {
                    if (!writeEnabled) return;
                    if (socket?.readyState === WebSocket.OPEN) {
                        socket.send(JSON.stringify({ type: "addShape", canvasId, shape }));
                    }
                };
                const sendDeleteShape = (shapeId: number) => {
                    if (!writeEnabled) return;
                    if (socket?.readyState === WebSocket.OPEN) {
                        socket.send(JSON.stringify({ type: "deleteShape", canvasId, shapeId }));
                    }
                };

                const { init } = await import(murl("js/drawer/index.js"));
                init(canvasId, sendAddShape, sendDeleteShape);

                //wait on the drawer before continuing 

                currentClientPerm = (msg.clientPerm ?? msg.client_perm ?? "") as Perm | "";
                moderated = msg.moderated;
                selfUserId = msg.selfUserId ?? msg.self_user_id ?? selfUserId;

                setWriteEnabled(canWrite(currentClientPerm, moderated));
                attachModeratedToggleUI(canvasId, currentClientPerm, moderated, socket);

                participantsState.clear();
                for (const p of (msg.participants || [])) {
                    participantsState.set(p.user_id, p);
                }

                renderParticipantsList(msg.participants || [], currentClientPerm, canvasId, socket, msg.selfUserId ?? msg.self_user_id);
                return;
            }
            case "addShape": {
                drawerMod.applyRemoteAdd(msg.shape);
                return;
            }

            case "deleteShape": {
                drawerMod.applyRemoteDelete(msg.shapeId);
                return;
            }

            case "participantJoined": {
                const p = msg.participant as { user_id: string; display_name?: string; perm: Perm };
                participantsState.set(p.user_id, p);
                upsertParticipant(p, currentClientPerm, canvasId, socket, selfUserId);
                return;
            }

            case "participantLeft": {
                const p = msg.participant as { user_id: string };
                participantsState.delete(p.user_id);
                removeParticipant(p.user_id);
                return;
            }

            case "permissionUpdated": {
                const p = msg.participant as { user_id: string; display_name?: string; perm: Perm };
                participantsState.set(p.user_id, p);

                if (!selfUserId) await ensureSelfUserId();

                if (p.user_id === selfUserId) {
                    // 1) Update my own perm first
                    currentClientPerm = p.perm as Perm;
                    setWriteEnabled(canWrite(currentClientPerm, moderated));

                    // 2) Refresh moderated toggle ability
                    const cb = document.getElementById("moderatedToggle") as HTMLInputElement | null;
                    if (cb) {
                        const canToggleNow = ["M", "CO", "O"].includes(currentClientPerm as any);
                        cb.disabled = !canToggleNow;
                    }
                    attachModeratedToggleUI(canvasId, currentClientPerm, moderated, socket);

                    // 3) Re-render ALL participants using the new actor perm – this makes dropdowns appear
                    renderParticipantsList([...participantsState.values()], currentClientPerm, canvasId, socket, selfUserId);

                    // Optional: refresh token
                    fetch("/api/jwt-refresh", { credentials: "include" }).catch(() => { });
                } else {
                    // Only the target changed; just update that row (actor perm unchanged)
                    upsertParticipant(p, currentClientPerm, canvasId, socket, selfUserId);
                }
                return;
            }

            case "setModerated": {
                moderated = !!msg.moderated;
                setWriteEnabled(canWrite(currentClientPerm, moderated));
                // keep toggle in sync if it exists
                const cb = document.getElementById("moderatedToggle") as HTMLInputElement | null;
                if (cb) cb.checked = moderated;
                return;
            }

            case "needsJwtRefresh": {
                fetch("/api/jwt-refresh", { credentials: "include" }).catch(() => { });
                return;
            }

            case "canvasDeleted": {
                alert("This canvas was deleted by the owner. You will now be redirected.");
                window.location.href = "/";
                return;
            }
        }
    };

    socket.onclose = () => {
        // reconnect if on the same canvas page
        if (wsShouldReconnect && activeCanvasId === canvasId && location.pathname.includes(`/canvas/${canvasId}`)) {
            setTimeout(() => connectWebSocket(canvasId), 1500);
        }
    };

    // error handling
    socket.onerror = () => {
        console.error("WebSocket error observed:", socket);
    };
}

async function disconnectWebSocket() {
    if (!socket) return;
    try {
        wsShouldReconnect = false;

        if (activeCanvasId && socket.readyState === WebSocket.OPEN) {
            const payload = JSON.stringify({ type: "unregisterForCanvas", canvasId: activeCanvasId });
            socket.send(payload);

            // wait for the frame to leave the buffer
            const start = performance.now();
            while (socket.bufferedAmount > 0 && performance.now() - start < 150) {
                await sleep(10);
            }

            // small grace so the TCP packet gets out
            await sleep(20);
            try { socket.close(1000, "navigate away"); } catch { }
        } else {
            try { socket.close(1000, "navigate away"); } catch { }
        }
    } catch { }
    socket = null;
    activeCanvasId = null;
}

const navigateTo = async (url: string) => {
    // If we’re connected to a canvas and the target URL isn’t that canvas, disconnect
    if (activeCanvasId && !new RegExp(`^/canvas/${activeCanvasId}$`).test(url)) {
        await disconnectWebSocket();
    }
    history.pushState(null, "", url);
    router();
};

// moderated canvas toggle display
function attachModeratedToggleUI(
    canvasId: string,
    myPerm: Perm | "",
    moderated: boolean,
    socket: WebSocket | null
) {
    const canToggle = ["M", "CO", "O"].includes(myPerm as any);

    // Put the toggle above the canvas
    const canvasCol =
        document.getElementById("canvasCol") ??
        document.getElementById("drawArea")?.parentElement ??
        document.body;

    let wrap = document.getElementById("moderatedWrap");
    const drawArea = document.getElementById("drawArea");

    if (!wrap) {
        wrap = document.createElement("div");
        wrap.id = "moderatedWrap";
        wrap.style.margin = "8px 0";
        // ensure it's above the canvas
        if (drawArea) {
            canvasCol.insertBefore(wrap, drawArea);
        } else {
            canvasCol.prepend(wrap);
        }
    } else {
        // if it somehow moved, re-place it above the canvas
        if (drawArea && wrap.nextElementSibling !== drawArea) {
            canvasCol.insertBefore(wrap, drawArea);
        }
    }

    // Build/refresh content
    wrap.innerHTML = "";
    const label = document.createElement("label");
    label.style.display = "inline-flex";
    label.style.gap = "6px";
    label.style.alignItems = "center";

    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.id = "moderatedToggle";
    cb.checked = moderated;
    cb.disabled = !canToggle;

    const txt = document.createElement("span");
    txt.textContent = "Moderated mode (only V and above can draw)";

    label.appendChild(cb);
    label.appendChild(txt);
    wrap.appendChild(label);

    // Always attach handler; gate by disabled + socket state
    cb.onchange = () => {
        if (cb.disabled) return;
        if (socket?.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: "setModerated", canvasId, moderated: cb.checked }));
        }
    };
}

async function ensureSelfUserId(): Promise<string | undefined> {
    if (selfUserId) return selfUserId;
    try {
        const r = await fetch("/api/profile", { credentials: "include" });
        if (r.ok) {
            const j = await r.json();
            selfUserId = j.user_id ?? j.userId ?? selfUserId;
        }
    } catch { /* ignore */ }
    return selfUserId;
}

export async function preloadDrawer(): Promise<void> {
  if (!preloadDrawerPromise) {
    preloadDrawerPromise = (async () => {
      const [shapes, drawer] = await Promise.all([
        import(murl("./js/drawer/shapes.js")),
        import(murl("./js/drawer/index.js")),
      ]);
      shapesMod = shapes;
      drawerMod = drawer;
    })();
  }
  await preloadDrawerPromise;
}