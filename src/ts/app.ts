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
    params?: Record<string,string> 
};

// ---------------- Router logic ----------------

const router = async () => {
    console.log("Router triggered for:", location.pathname);
    
    // Determine route, default to home
    const m = match(location.pathname);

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
    console.log("Loading HTML fragment:", m.html);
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

        const btn = document.getElementById("createCanvasBtn");
        if (btn) {
            btn.addEventListener("click", async () => {
                const resp = await fetch("/api/canvases", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    credentials: "include",
                });
                if (resp.ok) {
                    loadCanvases();
                } else {
                    alert("Failed to create canvas.");
                }
            }, { once: true }); // avoid duplicate handlers on re-navigation
        }
    }

    // id is given, which happens when the pattern /canvas/:id is matched.
    // --- Canvas-Seite ---
    const newCanvasId = m.params?.id;

    if (newCanvasId) {
        // start WS für diese Canvas
        connectWebSocket(newCanvasId);

        // page-spezifisches JS
        const { init } = await import("./drawer/index.js");
        init(newCanvasId);
    } else {
        // wir sind NICHT auf einer Canvas-Seite -> WS schließen, wenn offen
        disconnectWebSocket();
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

// close ws connection on tab switch ("nice to have")
window.addEventListener("beforeunload", () => disconnectWebSocket());

window.addEventListener("popstate", router);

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

// ----------------------START: Handle Canvases---------------------- 
interface CanvasInfo {
    id: string;
    perm: string;
}

async function loadCanvases() {
    const listContainer = document.getElementById('canvasList');
    if (!listContainer) {
        console.error("Canvas list container not found.");
        return;
    }
    try {
        const resp = await fetch('/api/canvases', { credentials: 'include' });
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
    console.log("canvas path match!");
    return { html: "/static/html/canvas.html", protected: true, params: { id: m[1] } };
  }

  // default
  return { html: "/static/html/home.html", protected: true };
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
    console.log("Connecting WebSocket for canvasId:", canvasId);
    const url = `ws://${location.host}/channel`;
    socket = new WebSocket(url);

    // register for current canvas
    socket.onopen = () => {
        // nach Verbindungsaufbau der Canvas beitreten
        socket?.send(JSON.stringify({ type: "registerForCanvas", canvasId }));
    };

    // handle messages
    socket.onmessage = (ev) => {
        // handle events...
        // const msg = JSON.parse(ev.data);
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

function disconnectWebSocket() {
    if (!socket) return;
    try {
        // leave notice
        if (activeCanvasId && socket.readyState === WebSocket.OPEN) {
            socket.send(JSON.stringify({ type: "unregisterForCanvas", canvasId: activeCanvasId }));
        }
        wsShouldReconnect = false;           // don't reconnect automatically
        socket.close(1000, "navigate away");
    } catch { }
    socket = null;
    activeCanvasId = null;
}

const navigateTo = (url: string) => {
    history.pushState(null, "", url);
    router();
};