type Route = {
    path: string;
    html: string;
    protected?: boolean;
};

const routes: Route[] = [
    { path: "/", html: "static/html/canvas.html", protected: true },
    { path: "/login", html: "static/html/login.html" },
    { path: "/register", html: "static/html/register.html" }
];

const navigateTo = (url: string) => {
    history.pushState(null, "", url);
    router();
};

const router = async () => {
    console.log("Router triggered for:", location.pathname);
    // Determine route, default to home
    const match = routes.find(route => route.path === location.pathname) || routes[0];

    // If route is protected, validate JWT first
    if (match.protected) {
        const authResp = await fetch('/api/check', {
            method: 'GET',
            credentials: 'include'
        });
        if (authResp.status !== 200) {
            return navigateTo('/login');
        }
    }

    // Fetch the HTML fragment
    const response = await fetch(match.html, match.protected
        ? { credentials: 'include' }
        : undefined
    );

    if (!response.ok) {
        console.error(`Failed to load ${match.html}:`, response.statusText);
        if (match.protected) navigateTo('/login');
        return;
    }

    const html = await response.text();
    const appDiv = document.querySelector("#app");
    if (appDiv) {
        appDiv.innerHTML = html;
    }

    if (location.pathname === "/") {
        const { init } = await import("./drawer.js");
        init();
    }
};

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