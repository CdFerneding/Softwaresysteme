import AbstractView from "./AbstractView.js";

export default class extends AbstractView {
    constructor() {
        super();
        this.setTitle("Index");
    }

    async getHtml() {
        return `
            <h2>Das ist die Index Seite und ein netter Text.</h2>
            <p><a href="/hallo" class="nav__link" data-link>Hallo Seite</a></p>
        `;
    }
}