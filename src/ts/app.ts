type Route = {
    path: string;
    html: string;
};

const routes: Route[] = [
    { path: "/", html: "static/html/master.html" },
    { path: "/home", html: "static/html/master.html" },
    { path: "/login", html: "static/html/login.html" },
    { path: "/register", html: "static/html/register.html" },
    { path: "/canvas", html: "static/html/canvas.html" }
];

const navigateTo = (url: string) => {
    history.pushState(null, "", url);
    router();
};

const router = async () => {
    console.log("Router triggered for:", location.pathname);
    const match = routes.find(route => route.path === location.pathname) || routes[0]; // in case of no match, use home dir
    console.log(match.path, match.html);
    const response = await fetch(match.html);
    const html = await response.text();
    const appDiv = document.querySelector("#app");
    if (appDiv) {
        appDiv.innerHTML = html;
    }
};

window.addEventListener("popstate", router);

document.addEventListener("DOMContentLoaded", () => {
    document.body.addEventListener("click", e => {
        const target = e.target as HTMLElement;
        console.log("Clicked element:", target);
        if (target.matches("[data-link]")) {
            console.log("Link clicked:", target);
            e.preventDefault();
            navigateTo((target as HTMLAnchorElement).href);
        }
    });
    router();
});