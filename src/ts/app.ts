// track jwt server side log (task 5.3) test
let jwtLoggedThisSession = false;

type Route = {
    path: string;
    html: string;
    protected?: boolean;
};

const routes: Route[] = [
    { path: "/", html: "static/html/canvas.html", protected: true },
    { path: "/login", html: "static/html/login.html" },
    { path: "/register", html: "static/html/register.html" },
    { path: "/profile", html: "static/html/profile.html", protected: true },
];

const navigateTo = (url: string) => {
    history.pushState(null, "", url);
    router();
};

const router = async () => {
    console.log("Router triggered for:", location.pathname);
    // Determine route, default to home
    const match = routes.find(route => route.path === location.pathname) || routes[0];

    // If route is protected, validate JWT first. Redirect to login if not authenticated
    if (match.protected) {
        const authResp = await fetch('/api/check', {
            method: 'GET',
            credentials: 'include'
        });
        if (authResp.status !== 200) {
            return navigateTo('/login');
        }
    }

    // log JWT on server side lel
    if (!jwtLoggedThisSession) {
        await fetch('/api/jwt-log', { method: 'GET', credentials: 'include' });
        jwtLoggedThisSession = true;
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

        console.log("User data:", userData);
        if (user_id) user_id.innerText = userData.user_id ?? "";
        if (email) email.innerText = userData.email ?? "";
        if (display_name) display_name.innerText = userData.display_name ?? "(not set)";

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