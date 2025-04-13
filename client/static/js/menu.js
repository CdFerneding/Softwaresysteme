class MenuItem {
    constructor(label, onClick) {
        this.label = label;
        this.onClick = onClick;
    }

    render(menuInstance) {
        const item = document.createElement('div');
        item.className = 'popup-menu-item';
        item.textContent = this.label;
        item.addEventListener('click', (e) => {
            e.stopPropagation();
            if (this.onClick) this.onClick(menuInstance);
        });
        return item;
    }
}

class MenuSeparator {
    render() {
        const sep = document.createElement('div');
        sep.className = 'popup-menu-separator';
        return sep;
    }
}

class PopupMenu {
    constructor() {
        this.items = [];
        this.dom = document.createElement('div');
        this.dom.className = 'popup-menu';
        this.dom.style.display = 'none';
        this.dom.addEventListener('click', e => e.stopPropagation());
        document.body.appendChild(this.dom);
        this._clickOutsideHandler = this._handleOutsideClick.bind(this);
    }

    addItem(item) {
        this.items.push(item);
        this._render();
    }

    addItems(...items) {
        this.items.push(...items);
        this._render();
    }

    addItemAt(item, index) {
        this.items.splice(index, 0, item);
        this._render();
    }

    removeItem(item) {
        this.items = this.items.filter(i => i !== item);
        this._render();
    }

    _render() {
        this.dom.innerHTML = '';
        this.items.forEach(item => {
            this.dom.appendChild(item.render(this));
        });
    }

    show(x, y) {
        this.dom.style.left = `${x}px`;
        this.dom.style.top = `${y}px`;
        this.dom.style.display = 'block';
        setTimeout(() => {
            document.addEventListener('click', this._clickOutsideHandler);
        }, 0);
    }

    hide() {
        this.dom.style.display = 'none';
        document.removeEventListener('click', this._clickOutsideHandler);
    }

    _handleOutsideClick(e) {
        if (!this.dom.contains(e.target)) {
            this.hide();
            e.preventDefault();
            e.stopPropagation();
        }
    }
}

export default {
    createMenu() {
        return new PopupMenu();
    },
    createItem(label, onClick) {
        return new MenuItem(label, onClick);
    },
    createSeparator() {
        return new MenuSeparator();
    }
};

// function setupContextMenu(menuApi) {
//     const menu = menuApi.createMenu();
//     const mItem1 = menuApi.createItem("I 1", (m) => {
//         console.log("I 1");
//         m.hide();
//     });
//     const mItem2 = menuApi.createItem("I 2", () => {
//         console.log("I 2");
//     });
//     const mT1 = menuApi.createSeparator();
//     const mItem3 = menuApi.createItem("I 3", (m) => {
//         m.hide();
//     });

//     menu.addItems(mItem1, mItem2);
//     menu.addItem(mT1);
//     menu.addItem(mItem3);

//     return menu;
// }

// const menu = setupContextMenu(menuApi);

// document.getElementById("btn1").addEventListener("click", (e) => {
//     menu.show(e.pageX, e.pageY);
// });

// document.getElementById("btn2").addEventListener("click", (e) => {
//     const dynamicItem = menuApi.createItem("II 5", (m) => {
//         console.log("wow");
//         m.hide();
//     });
//     menu.addItemAt(dynamicItem, 2);
//     menu.show(e.pageX, e.pageY);
//     // Optional: nach dem Schließen entfernen
//     setTimeout(() => menu.removeItem(dynamicItem), 0);
// });