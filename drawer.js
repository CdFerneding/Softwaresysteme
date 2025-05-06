const canvasWidth = 1024, canvasHeight = 768;
const HANDLE_SIZE = 6;
const HANDLE_COLOR = 'blue'; // as a variable, the color will be easy to recode
const colorMap = {
    transparent: "transparent",
    red: "#ff0000",
    green: "#00ff00",
    yellow: "#ffff00",
    blue: "#0000ff",
    black: "#000000"
};
class Point2D {
    constructor(x, y) {
        this.x = x;
        this.y = y;
    }
}
class AbstractShape {
    constructor() {
        this._fillColor = "transparent";
        this._strokeColor = "black";
        this.id = AbstractShape.counter++;
        this.fillColor = "transparent";
        this._strokeColor = "black";
    }
    // extension to use colors for shapes
    get fillColor() {
        return this._fillColor;
    }
    set fillColor(color) {
        this._fillColor = color;
    }
    get strokeColor() {
        return this._strokeColor;
    }
    set strokeColor(color) {
        this._strokeColor = color;
    }
}
AbstractShape.counter = 0;
class AbstractFactory {
    constructor(shapeManager) {
        this.shapeManager = shapeManager;
    }
    handleMouseDown(x, y) {
        this.from = new Point2D(x, y);
    }
    handleMouseUp(x, y) {
        // remove the temp line, if there was one
        if (this.tmpShape) {
            this.shapeManager.removeShapeWithId(this.tmpShape.id, false);
        }
        this.shapeManager.addShape(this.createShape(this.from, new Point2D(x, y)));
        this.from = undefined;
    }
    handleMouseMove(x, y) {
        // show temp circle only, if the start point is defined;
        if (!this.from) {
            return;
        }
        if (!this.tmpTo || (this.tmpTo.x !== x || this.tmpTo.y !== y)) {
            this.tmpTo = new Point2D(x, y);
            if (this.tmpShape) {
                // remove the old temp line, if there was one
                this.shapeManager.removeShapeWithId(this.tmpShape.id, false);
            }
            // adds a new temp line
            this.tmpShape = this.createShape(this.from, new Point2D(x, y));
            this.shapeManager.addShape(this.tmpShape);
        }
    }
}
class Line extends AbstractShape {
    constructor(from, to) {
        super();
        this.from = from;
        this.to = to;
    }
    draw(ctx, selected) {
        ctx.beginPath();
        ctx.moveTo(this.from.x, this.from.y);
        ctx.lineTo(this.to.x, this.to.y);
        // color logic
        ctx.fill();
        ctx.strokeStyle = this.strokeColor;
        ctx.stroke();
        if (selected) {
            drawHandles(ctx, this.getHandles());
        }
    }
    getHandles() {
        return [
            { x: this.from.x, y: this.from.y },
            { x: this.to.x, y: this.to.y },
        ];
    }
    contains(x, y) {
        const distToSegment = Line.pointToSegmentDistance(this.from, this.to, new Point2D(x, y));
        const tolerance = 5; // pixels
        return distToSegment <= tolerance;
    }
    static pointToSegmentDistance(p1, p2, p) {
        const A = p.x - p1.x;
        const B = p.y - p1.y;
        const C = p2.x - p1.x;
        const D = p2.y - p1.y;
        const dot = A * C + B * D;
        const len_sq = C * C + D * D;
        let param = -1;
        if (len_sq !== 0) // in case of 0 length line
            param = dot / len_sq;
        let xx, yy;
        if (param < 0) {
            xx = p1.x;
            yy = p1.y;
        }
        else if (param > 1) {
            xx = p2.x;
            yy = p2.y;
        }
        else {
            xx = p1.x + param * C;
            yy = p1.y + param * D;
        }
        const dx = p.x - xx;
        const dy = p.y - yy;
        return Math.sqrt(dx * dx + dy * dy);
    }
}
class LineFactory extends AbstractFactory {
    constructor(shapeManager) {
        super(shapeManager);
        this.label = "Linie";
    }
    createShape(from, to) {
        return new Line(from, to);
    }
}
class Circle extends AbstractShape {
    constructor(center, radius) {
        super();
        this.center = center;
        this.radius = radius;
    }
    draw(ctx, selected) {
        ctx.beginPath();
        ctx.arc(this.center.x, this.center.y, this.radius, 0, 2 * Math.PI);
        // color logic
        ctx.fillStyle = this.fillColor;
        ctx.strokeStyle = this.strokeColor;
        ctx.fill();
        ctx.stroke();
        if (selected) {
            drawHandles(ctx, this.getHandles());
        }
    }
    getHandles() {
        return [
            { x: this.center.x, y: this.center.y },
            { x: this.center.x + this.radius, y: this.center.y },
        ];
    }
    contains(x, y) {
        const dx = x - this.center.x;
        const dy = y - this.center.y;
        return dx * dx + dy * dy <= this.radius * this.radius;
    }
}
class CircleFactory extends AbstractFactory {
    constructor(shapeManager) {
        super(shapeManager);
        this.label = "Kreis";
    }
    createShape(from, to) {
        return new Circle(from, CircleFactory.computeRadius(from, to.x, to.y));
    }
    static computeRadius(from, x, y) {
        const xDiff = (from.x - x), yDiff = (from.y - y);
        return Math.sqrt(xDiff * xDiff + yDiff * yDiff);
    }
}
class Rectangle extends AbstractShape {
    constructor(from, to) {
        super();
        this.from = from;
        this.to = to;
    }
    draw(ctx, selected) {
        ctx.beginPath();
        // replaced "strokeRect" func with "rect"
        ctx.rect(this.from.x, this.from.y, this.to.x - this.from.x, this.to.y - this.from.y);
        // color logic
        ctx.fillStyle = this.fillColor;
        ctx.strokeStyle = this.strokeColor;
        ctx.fill();
        ctx.stroke();
        if (selected) {
            drawHandles(ctx, this.getHandles());
        }
    }
    getHandles() {
        return [
            { x: this.from.x, y: this.from.y },
            { x: this.to.x, y: this.to.y }
        ];
    }
    contains(x, y) {
        const x1 = Math.min(this.from.x, this.to.x);
        const x2 = Math.max(this.from.x, this.to.x);
        const y1 = Math.min(this.from.y, this.to.y);
        const y2 = Math.max(this.from.y, this.to.y);
        return x >= x1 && x <= x2 && y >= y1 && y <= y2;
    }
}
class RectangleFactory extends AbstractFactory {
    constructor(shapeManager) {
        super(shapeManager);
        this.label = "Rechteck";
    }
    createShape(from, to) {
        return new Rectangle(from, to);
    }
}
class Triangle extends AbstractShape {
    constructor(p1, p2, p3) {
        super();
        this.p1 = p1;
        this.p2 = p2;
        this.p3 = p3;
    }
    draw(ctx, selected) {
        ctx.beginPath();
        ctx.moveTo(this.p1.x, this.p1.y);
        ctx.lineTo(this.p2.x, this.p2.y);
        ctx.lineTo(this.p3.x, this.p3.y);
        ctx.lineTo(this.p1.x, this.p1.y);
        // color logic
        ctx.fillStyle = this.fillColor;
        ctx.strokeStyle = this.strokeColor;
        ctx.fill();
        ctx.stroke();
        if (selected) {
            drawHandles(ctx, this.getHandles());
        }
    }
    getHandles() {
        return [
            { x: this.p1.x, y: this.p1.y },
            { x: this.p2.x, y: this.p2.y },
            { x: this.p3.x, y: this.p3.y }
        ];
    }
    contains(x, y) {
        const { p1, p2, p3 } = this;
        const area = (p1.x - p3.x) * (p2.y - p3.y) - (p2.x - p3.x) * (p1.y - p3.y);
        const s = ((p1.x - x) * (p2.y - p1.y) - (p2.x - p1.x) * (p1.y - y)) / area;
        const t = ((p3.x - p1.x) * (p1.y - y) - (p1.x - x) * (p3.y - p1.y)) / area;
        const u = 1 - s - t;
        return s >= 0 && t >= 0 && u >= 0 && s <= 1 && t <= 1 && u <= 1;
    }
}
class TriangleFactory {
    constructor(shapeManager) {
        this.shapeManager = shapeManager;
        this.label = "Dreieck";
    }
    handleMouseDown(x, y) {
        if (this.tmpShape) {
            this.shapeManager.removeShapeWithId(this.tmpShape.id, false);
            this.shapeManager.addShape(new Triangle(this.from, this.tmpTo, new Point2D(x, y)));
            this.from = undefined;
            this.tmpTo = undefined;
            this.tmpLine = undefined;
            this.thirdPoint = undefined;
            this.tmpShape = undefined;
        }
        else {
            this.from = new Point2D(x, y);
        }
    }
    handleMouseUp(x, y) {
        // remove the temp line, if there was one
        if (this.tmpLine) {
            this.shapeManager.removeShapeWithId(this.tmpLine.id, false);
            this.tmpLine = undefined;
            this.tmpTo = new Point2D(x, y);
            this.thirdPoint = new Point2D(x, y);
            this.tmpShape = new Triangle(this.from, this.tmpTo, this.thirdPoint);
            this.shapeManager.addShape(this.tmpShape);
        }
    }
    handleMouseMove(x, y) {
        // show temp circle only, if the start point is defined;
        if (!this.from) {
            return;
        }
        if (this.tmpShape) { // second point already defined, update temp triangle
            if (!this.thirdPoint || (this.thirdPoint.x !== x || this.thirdPoint.y !== y)) {
                this.thirdPoint = new Point2D(x, y);
                if (this.tmpShape) {
                    // remove the old temp line, if there was one
                    this.shapeManager.removeShapeWithId(this.tmpShape.id, false);
                }
                // adds a new temp triangle
                this.tmpShape = new Triangle(this.from, this.tmpTo, this.thirdPoint);
                this.shapeManager.addShape(this.tmpShape);
            }
        }
        else { // no second point fixed, update tmp line
            if (!this.tmpTo || (this.tmpTo.x !== x || this.tmpTo.y !== y)) {
                this.tmpTo = new Point2D(x, y);
                if (this.tmpLine) {
                    // remove the old temp line, if there was one
                    this.shapeManager.removeShapeWithId(this.tmpLine.id, false);
                }
                // adds a new temp line
                this.tmpLine = new Line(this.from, this.tmpTo);
                this.shapeManager.addShape(this.tmpLine);
            }
        }
    }
}
class SelectionFactory {
    constructor(shapeManager) {
        this.shapeManager = shapeManager;
        this.label = "Auswahl";
        this.overlappingShapes = [];
        this.overlapIndex = 0;
    }
    handleMouseDown(x, y, altKey = false, ctrlKey = false) {
        const hits = this.shapeManager.getAllShapes().filter(s => s.contains(x, y));
        if (hits.length === 0) {
            this.overlappingShapes = [];
            this.overlapIndex = 0;
            this.shapeManager.clearSelection();
        }
        else {
            if (altKey) {
                // Iterate through overlapping shapes
                if (JSON.stringify(this.overlappingShapes) !== JSON.stringify(hits)) {
                    this.overlappingShapes = hits;
                    this.overlapIndex = 0;
                }
                else {
                    this.overlapIndex = (this.overlapIndex + 1) % hits.length;
                }
                const current = this.overlappingShapes[this.overlapIndex];
                this.shapeManager.setSelectedShape(current);
            }
            else if (ctrlKey) {
                // Add to existing selection
                hits.forEach(shape => this.shapeManager.addToSelection(shape));
            }
            else {
                // Default: select the top-most shape
                this.shapeManager.setSelectedShape(hits[0]);
                this.overlappingShapes = hits;
                this.overlapIndex = 0;
            }
        }
        this.shapeManager.draw();
    }
    handleMouseUp(x, y) {
        // do nothing
    }
    handleMouseMove(x, y) {
        // do nothing
    }
}
class Shapes {
}
class ToolArea {
    constructor(shapesSelector, menue) {
        this.menue = menue;
        this.selectedShape = undefined;
        this.domElms = [];
        this.shapesSelector = [];
        this.shapesSelector = shapesSelector;
        this.render();
    }
    render() {
        this.domElms = [];
        this.menue.innerHTML = ""; // clear old entries
        this.shapesSelector.forEach(sl => {
            const domSelElement = document.createElement("li");
            domSelElement.innerText = sl.label;
            this.menue.appendChild(domSelElement);
            this.domElms.push(domSelElement);
            domSelElement.addEventListener("click", () => {
                this.selectFactory(sl, domSelElement);
            });
        });
    }
    selectFactory(sl, domElm) {
        for (let j = 0; j < this.domElms.length; j++) {
            this.domElms[j].classList.remove("marked");
        }
        this.selectedShape = sl;
        domElm.classList.add("marked");
    }
    addTool(factory) {
        this.shapesSelector.push(factory);
        this.render(); // re-render including new tool
    }
    getSelectedShape() {
        return this.selectedShape;
    }
}
class Canvas {
    constructor(canvasDomElement, toolarea) {
        this.shapes = {};
        // vars for selection
        // private selectedShapeId: number = null; // artefact from before implementing ctrl key logic
        this.selectedShapeIds = new Set();
        this.shapeOrder = []; // Z-Order
        this.ctx = canvasDomElement.getContext("2d");
        canvasDomElement.addEventListener("mousemove", createMouseHandler("handleMouseMove"));
        canvasDomElement.addEventListener("mousedown", createMouseHandler("handleMouseDown"));
        canvasDomElement.addEventListener("mouseup", createMouseHandler("handleMouseUp"));
        function createMouseHandler(methodName) {
            return function (e) {
                e = e || window.event;
                if ('object' === typeof e) {
                    const btnCode = e.button, x = e.pageX - this.offsetLeft, y = e.pageY - this.offsetTop, ss = toolarea.getSelectedShape();
                    // if left mouse button is pressed,
                    // and if a tool is selected, do something
                    if (e.button === 0 && ss) {
                        const m = ss[methodName];
                        // This in the shapeFactory should be the factory itself.
                        m.call(ss, x, y, e.altKey, e.ctrlKey);
                    }
                }
            };
        }
        // event listener for contex menu (initial: delete selection)
        canvasDomElement.addEventListener("contextmenu", (e) => {
            e.preventDefault();
            const x = e.pageX;
            const y = e.pageY;
            if (this.selectedShapeIds.size > 0) {
                this.showContextMenu(x, y);
            }
        });
    }
    draw() {
        // TODO: it there a better way to reset the canvas?
        this.ctx.beginPath();
        this.ctx.fillStyle = 'lightgrey';
        this.ctx.fillRect(0, 0, canvasWidth, canvasHeight);
        this.ctx.stroke();
        // draw shapes in order, instead of random shape set (by id)
        this.ctx.fillStyle = 'black';
        for (const id of this.shapeOrder) {
            const shape = this.shapes[id];
            if (!shape)
                continue; // for security, as I forgot to implement the new shapeOrder everywhere at one point
            // make use of the selectedShapeIds to make the multiple selection logic work 
            const isSelected = this.selectedShapeIds.has(id);
            shape.draw(this.ctx, isSelected);
        }
        return this;
    }
    addShape(shape, redraw = true) {
        this.shapes[shape.id] = shape;
        this.shapeOrder.push(shape.id);
        return redraw ? this.draw() : this;
    }
    removeShape(shape, redraw = true) {
        delete this.shapes[shape.id];
        this.shapeOrder = this.shapeOrder.filter(id => id !== shape.id);
        return redraw ? this.draw() : this;
    }
    removeShapeWithId(id, redraw = true) {
        delete this.shapes[id];
        this.shapeOrder = this.shapeOrder.filter(_id => _id !== id);
        return redraw ? this.draw() : this;
    }
    getAllShapes() {
        return Object.values(this.shapes);
    }
    clearSelection() {
        this.selectedShapeIds.clear();
    }
    getSelectedShapes() {
        return Array.from(this.selectedShapeIds).map(id => this.shapes[id]);
    }
    setSelectedShape(shape) {
        this.selectedShapeIds.clear();
        this.selectedShapeIds.add(shape.id);
    }
    addToSelection(shape) {
        this.selectedShapeIds.add(shape.id);
    }
    // delete selection implementation with context menu
    showContextMenu(x, y) {
        const menu = document.getElementById("contextMenu");
        menu.style.left = `${x}px`;
        menu.style.top = `${y}px`;
        menu.style.display = "block";
        const fillSelect = document.getElementById("fillColorSelect");
        const strokeSelect = document.getElementById("strokeColorSelect");
        fillSelect.value = "";
        strokeSelect.value = "";
        // could be extended to show the current color of the selected shape (could get weird, when many are selected).
    }
    hideContextMenu() {
        const menu = document.getElementById("contextMenu");
        menu.style.display = "none";
    }
    deleteSelectedShapes() {
        this.selectedShapeIds.forEach(id => {
            delete this.shapes[id];
            this.shapeOrder = this.shapeOrder.filter(_id => _id !== id); // <--- hier ergänzen!
        });
        this.clearSelection();
        this.draw();
    }
    // add coloring
    setFillColorForSelection(color) {
        for (let id of this.selectedShapeIds) {
            const shape = this.shapes[id];
            if (shape instanceof AbstractShape) {
                shape.fillColor = color;
            }
        }
        this.draw();
    }
    setStrokeColorForSelection(color) {
        for (let id of this.selectedShapeIds) {
            const shape = this.shapes[id];
            if (shape instanceof AbstractShape) {
                shape.strokeColor = color;
            }
        }
        this.draw();
    }
    // Z-Order
    moveSelectionToFront() {
        const idsToMove = Array.from(this.selectedShapeIds);
        this.shapeOrder = this.shapeOrder.filter(id => !this.selectedShapeIds.has(id));
        this.shapeOrder.push(...idsToMove);
        this.draw();
    }
    moveSelectionToBack() {
        const idsToMove = Array.from(this.selectedShapeIds);
        this.shapeOrder = this.shapeOrder.filter(id => !this.selectedShapeIds.has(id));
        this.shapeOrder.unshift(...idsToMove);
        this.draw();
    }
}
function init() {
    const canvasDomElm = document.getElementById("drawArea");
    const menu = document.getElementsByClassName("tools");
    // Problem here: Factories needs a way to create new Shapes, so they
    // have to call a method of the canvas.
    // The canvas on the other side wants to call the event methods
    // on the toolbar, because the toolbar knows what tool is currently
    // selected.
    // Anyway, we do not want the two to have references on each other
    let canvas;
    const sm = {
        addShape(s, rd) {
            return canvas.addShape(s, rd);
        },
        removeShape(s, rd) {
            return canvas.removeShape(s, rd);
        },
        removeShapeWithId(id, rd) {
            return canvas.removeShapeWithId(id, rd);
        },
        getAllShapes() {
            return canvas.getAllShapes();
        },
        clearSelection() {
            return canvas.clearSelection();
        },
        setSelectedShape(s) {
            return canvas.setSelectedShape(s);
        },
        addToSelection(s) {
            return canvas.addToSelection(s);
        },
    };
    const shapesSelector = [
        new LineFactory(sm),
        new CircleFactory(sm),
        new RectangleFactory(sm),
        new TriangleFactory(sm)
    ];
    const toolArea = new ToolArea(shapesSelector, menu[0]);
    canvas = new Canvas(canvasDomElm, toolArea);
    canvas.draw();
    // new SelectionFactory(canvas) SelectionFactory can only be added after the Canvas was created!
    // Therefore adding a dynamic function addTool to ToolArea
    toolArea.addTool(new SelectionFactory(canvas));
    // context menu listener
    const deleteBtn = document.getElementById("deleteSelected");
    const fillSelect = document.getElementById("fillColorSelect");
    const strokeSelect = document.getElementById("strokeColorSelect");
    const bringToFrontBtn = document.getElementById("bringToFront");
    const sendToBackBtn = document.getElementById("sendToBack");
    deleteBtn.addEventListener("click", () => {
        canvas.deleteSelectedShapes();
        canvas.hideContextMenu();
    });
    fillSelect.addEventListener("change", () => {
        const color = colorMap[fillSelect.value];
        canvas.setFillColorForSelection(color);
        canvas.hideContextMenu();
    });
    strokeSelect.addEventListener("change", () => {
        const color = colorMap[strokeSelect.value];
        canvas.setStrokeColorForSelection(color);
        canvas.hideContextMenu();
    });
    document.addEventListener("click", (e) => {
        // verstecke nur, wenn NICHT ins Kontextmenü geklickt wurde
        const contextMenu = document.getElementById("contextMenu");
        if (!contextMenu.contains(e.target)) {
            canvas.hideContextMenu();
        }
    });
    bringToFrontBtn.addEventListener("click", () => {
        canvas.moveSelectionToFront();
        canvas.hideContextMenu();
    });
    sendToBackBtn.addEventListener("click", () => {
        canvas.moveSelectionToBack();
        canvas.hideContextMenu();
    });
}
// helper function
function drawHandles(ctx, points) {
    ctx.fillStyle = HANDLE_COLOR;
    for (const p of points) {
        ctx.fillRect(p.x - HANDLE_SIZE / 2, p.y - HANDLE_SIZE / 2, HANDLE_SIZE, HANDLE_SIZE);
    }
}
//# sourceMappingURL=drawer.js.map