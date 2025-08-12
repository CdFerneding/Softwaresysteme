// track jwt server side log (task 5.3) test
let jwtLoggedThisSession = false;

// web socket vars
let socket: WebSocket | null = null;
let clientId: string | null = null;
let activeCanvasId: string | null = null;
let wsShouldReconnect = false;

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
        const { init } = await import("./drawer/index.js");
        init(newCanvasId);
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

    // other delegated actions can go here...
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
    if (pathname === "/") return { html: "/static/html/home.html", protected: true };
    if (pathname === "/login") return { html: "/static/html/login.html" };
    if (pathname === "/register") return { html: "/static/html/register.html" };
    if (pathname === "/profile") return { html: "/static/html/profile.html", protected: true };

    const m = pathname.match(/^\/canvas\/([^/]+)$/);
    if (m) {
        //console.log("canvas path match!");
        return { html: "/static/html/canvas.html", protected: true, params: { id: m[1] } };
    }

    // default
    return { html: "/static/html/home.html", protected: true };
}

function sleep(ms: number) { return new Promise(r => setTimeout(r, ms)); }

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

    // register for current canvas
    socket.onopen = () => {
        // nach Verbindungsaufbau der Canvas beitreten
        socket?.send(JSON.stringify({ type: "registerForCanvas", canvasId }));
    };

    // handle messages
    socket.onmessage = (ev) => {
        try {
            const msg = JSON.parse(ev.data);
            //console.log("WebSocket message received with message type:", msg.type);

            if (msg.type === "registered" && msg.canvasId === canvasId) {
                // 1) keep your clientId for shape ids
                clientId = msg.clientId;

                // 2) draw participants
                const box = document.getElementById("participants");
                if (box) {
                    const ul = document.createElement("ul");
                    for (const p of msg.participants || []) {
                        const label = (p.display_name && p.display_name.trim()) ? p.display_name : p.user_id;
                        const li = document.createElement("li");
                        li.dataset.userId = p.user_id;
                        li.textContent = `${label} (${p.perm})`;
                        // O is allowed to edit perm of all other users, M is allowed to edit the permissions below M. Permissions are R -> W -> V -> M -> O
                        // TODO
                        ul.appendChild(li);
                    }
                    box.innerHTML = "";
                    box.appendChild(ul);
                }

                // 3) replay past events (addShape/deleteShape)
                for (const e of msg.events || []) {
                    if (e.type === "addShape") {
                        // call your local Canvas add function with e.shape
                    } else if (e.type === "deleteShape") {
                        // call your local Canvas delete with e.shapeId
                    }
                }
            }

            if (msg.type === "addShape" && msg.canvasId === canvasId) {
                // add to canvas
            }

            if (msg.type === "deleteShape" && msg.canvasId === canvasId) {
                // remove from canvas
            }

            if (msg.type === "participantJoined" && msg.canvasId === canvasId) {
                const p = msg.participant;
                const label = (p.display_name && p.display_name.trim()) ? p.display_name : p.user_id;

                const box = document.getElementById("participants");
                if (box) {
                    const ul = box.querySelector("ul") || document.createElement("ul");
                    // avoid duplicates if the user reconnects
                    const existing = [...ul.querySelectorAll("li")].find(li => li.dataset.userId === p.user_id);
                    if (!existing) {
                        const li = document.createElement("li");
                        li.dataset.userId = p.user_id;
                        li.textContent = `${label} (${p.perm})`;
                        ul.appendChild(li);
                        if (!box.contains(ul)) box.appendChild(ul);
                    }
                }
            }

            if (msg.type === "participantLeft" && msg.canvasId === canvasId) {
                const p = msg.participant;
                const box = document.getElementById("participants");
                if (box) {
                    const ul = box.querySelector("ul");
                    if (ul) {
                        const li = [...ul.querySelectorAll("li")].find(li => li.dataset.userId === p.user_id);
                        if (li) {
                            ul.removeChild(li);
                        }
                    }
                }
            }

            if (msg.type === "needsJwtRefresh") {
                fetch("/api/jwt-refresh", { credentials: "include" }).catch(() => { });
            }

            if (msg.type === "canvasDeleted" && msg.canvasId === canvasId) {
                alert("This canvas was deleted by the owner.");
                window.location.href = "/"; // or disable UI + show a tombstone
            }

        } catch {
            // ignore non-JSON messages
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
