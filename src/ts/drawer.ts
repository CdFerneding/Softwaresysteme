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

type CanvasEvent =
    | { type: "add"; shape: Shape }
    | { type: "remove"; shapeId: number }
    | { type: "select"; shapeIds: number[] }
    | { type: "clearSelection" }
    | { type: "fillColor"; shapeIds: number[]; color: string }
    | { type: "strokeColor"; shapeIds: number[]; color: string }
    | { type: "zOrder"; shapeIds: number[]; direction: "front" | "back" }
    | { type: "move"; shapes: Shape[]; origins: Point2D[]; destinations: Point2D[]; strokeColors: string[]; fillColors: string[] };

interface ShapeFactory {
    label: string;
    handleMouseDown(x: number, y: number): void;
    handleMouseUp(x: number, y: number): void;
    handleMouseMove(x: number, y: number): void;
}
interface Shape {
    readonly id: number;
    fillColor: string;
    strokeColor: string;
    draw(ctx: CanvasRenderingContext2D, selected: boolean): void;
    contains(x: number, y: number): boolean;
    clone(): this;
}
class Point2D {
    constructor(readonly x: number, readonly y: number) { }
}
class AbstractShape {
    private static counter: number = 0;
    readonly id: number;

    private _fillColor: string = "transparent";
    private _strokeColor: string = "black";

    constructor(id?: number) {
        // fix "events don't remember cloned shapes" problem
        // by using a static counter for the id, if no id is given
        if (typeof id === "number") {
            this.id = id;
        } else {
            this.id = AbstractShape.counter++;
        }
        this.fillColor = "transparent";
        this._strokeColor = "black";
    }

    // extension to use colors for shapes
    get fillColor(): string {
        return this._fillColor;
    }

    set fillColor(color: string) {
        this._fillColor = color;
    }

    get strokeColor(): string {
        return this._strokeColor;
    }

    set strokeColor(color: string) {
        this._strokeColor = color;
    }

    clone(): this {
        // placeholder
        throw new Error("clone() not implemented");
    }
}
abstract class AbstractFactory<T extends Shape> {
    private from?: Point2D;
    private tmpTo?: Point2D;
    private tmpShape?: T;

    constructor(readonly shapeManager: ShapeManager) { }

    abstract createShape(from: Point2D, to: Point2D): T;

    handleMouseDown(x: number, y: number) {
        this.from = new Point2D(x, y);
    }

    handleMouseUp(x: number, y: number) {
        // remove the temp line, if there was one
        if (this.tmpShape) {
            this.shapeManager.removeShapeWithId(this.tmpShape.id, false);
        }
        if (this.from) {
            this.shapeManager.addShape(this.createShape(this.from, new Point2D(x, y)), false);
        }
        this.from = undefined;

    }

    handleMouseMove(x: number, y: number) {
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
class Line extends AbstractShape implements Shape {
    constructor(readonly from: Point2D, readonly to: Point2D, id?: number) {
        super(id);
    }

    clone(): this {
        const copy = new Line(
            new Point2D(this.from.x, this.from.y),
            new Point2D(this.to.x, this.to.y),
            this.id
        );
        copy.fillColor = this.fillColor;
        copy.strokeColor = this.strokeColor;
        return copy as this;
    }

    draw(ctx: CanvasRenderingContext2D, selected: boolean) {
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
    getHandles(): { x: number; y: number }[] {
        return [
            { x: this.from.x, y: this.from.y },
            { x: this.to.x, y: this.to.y },
        ];
    }
    contains(x: number, y: number): boolean {
        const distToSegment = Line.pointToSegmentDistance(this.from, this.to, new Point2D(x, y));
        const tolerance = 5; // pixels
        return distToSegment <= tolerance;
    }

    private static pointToSegmentDistance(p1: Point2D, p2: Point2D, p: Point2D): number {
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
        } else if (param > 1) {
            xx = p2.x;
            yy = p2.y;
        } else {
            xx = p1.x + param * C;
            yy = p1.y + param * D;
        }

        const dx = p.x - xx;
        const dy = p.y - yy;
        return Math.sqrt(dx * dx + dy * dy);
    }
}
class LineFactory extends AbstractFactory<Line> implements ShapeFactory {

    public label: string = "Linie";

    constructor(shapeManager: ShapeManager) {
        super(shapeManager);
    }

    createShape(from: Point2D, to: Point2D): Line {
        return new Line(from, to);
    }

}
class Circle extends AbstractShape implements Shape {
    constructor(readonly center: Point2D, readonly radius: number, id?: number) {
        super(id);
    }

    clone(): this {
        const copy = new Circle(
            new Point2D(this.center.x, this.center.y),
            this.radius,
            this.id
        );
        copy.fillColor = this.fillColor;
        copy.strokeColor = this.strokeColor;
        return copy as this;
    }

    draw(ctx: CanvasRenderingContext2D, selected: boolean) {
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

    getHandles(): { x: number; y: number }[] {
        return [
            { x: this.center.x, y: this.center.y },
            { x: this.center.x + this.radius, y: this.center.y },
        ];
    }
    contains(x: number, y: number): boolean {
        const dx = x - this.center.x;
        const dy = y - this.center.y;
        return dx * dx + dy * dy <= this.radius * this.radius;
    }
}
class CircleFactory extends AbstractFactory<Circle> implements ShapeFactory {
    public label: string = "Kreis";

    constructor(shapeManager: ShapeManager) {
        super(shapeManager);
    }

    createShape(from: Point2D, to: Point2D): Circle {
        return new Circle(from, CircleFactory.computeRadius(from, to.x, to.y));
    }

    private static computeRadius(from: Point2D, x: number, y: number): number {
        const xDiff = (from.x - x),
            yDiff = (from.y - y);
        return Math.sqrt(xDiff * xDiff + yDiff * yDiff);
    }
}
class Rectangle extends AbstractShape implements Shape {
    constructor(readonly from: Point2D, readonly to: Point2D, id?: number) {
        super(id);
    }

    clone(): this {
        const copy = new Rectangle(
            new Point2D(this.from.x, this.from.y),
            new Point2D(this.to.x, this.to.y),
            this.id
        );
        copy.fillColor = this.fillColor;
        copy.strokeColor = this.strokeColor;
        return copy as this;
    }

    draw(ctx: CanvasRenderingContext2D, selected: boolean) {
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

    getHandles(): { x: number; y: number }[] {
        return [
            { x: this.from.x, y: this.from.y },
            { x: this.to.x, y: this.to.y }
        ];
    }
    contains(x: number, y: number): boolean {
        const x1 = Math.min(this.from.x, this.to.x);
        const x2 = Math.max(this.from.x, this.to.x);
        const y1 = Math.min(this.from.y, this.to.y);
        const y2 = Math.max(this.from.y, this.to.y);
        return x >= x1 && x <= x2 && y >= y1 && y <= y2;
    }
}
class RectangleFactory extends AbstractFactory<Rectangle> implements ShapeFactory {
    public label: string = "Rechteck";
    constructor(shapeManager: ShapeManager) {
        super(shapeManager);
    }

    createShape(from: Point2D, to: Point2D): Rectangle {
        return new Rectangle(from, to);
    }
}
class Triangle extends AbstractShape implements Shape {

    constructor(readonly p1: Point2D, readonly p2: Point2D, readonly p3: Point2D, id?: number) {
        super(id);
    }

    clone(): this {
        const copy = new Triangle(
            new Point2D(this.p1.x, this.p1.y),
            new Point2D(this.p2.x, this.p2.y),
            new Point2D(this.p3.x, this.p3.y),
            this.id
        );
        copy.fillColor = this.fillColor;
        copy.strokeColor = this.strokeColor;
        return copy as this;
    }

    draw(ctx: CanvasRenderingContext2D, selected: boolean) {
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
    getHandles(): { x: number; y: number }[] {
        return [
            { x: this.p1.x, y: this.p1.y },
            { x: this.p2.x, y: this.p2.y },
            { x: this.p3.x, y: this.p3.y }
        ];
    }
    contains(x: number, y: number): boolean {
        const { p1, p2, p3 } = this;
        const area = (p1.x - p3.x) * (p2.y - p3.y) - (p2.x - p3.x) * (p1.y - p3.y);

        const s = ((p1.x - x) * (p2.y - p1.y) - (p2.x - p1.x) * (p1.y - y)) / area;
        const t = ((p3.x - p1.x) * (p1.y - y) - (p1.x - x) * (p3.y - p1.y)) / area;

        const u = 1 - s - t;
        return s >= 0 && t >= 0 && u >= 0 && s <= 1 && t <= 1 && u <= 1;
    }
}
class TriangleFactory implements ShapeFactory {
    public label: string = "Dreieck";

    private from?: Point2D;
    private tmpTo?: Point2D;
    private tmpLine?: Line;
    private thirdPoint?: Point2D;
    private tmpShape?: Triangle;

    constructor(readonly shapeManager: ShapeManager) { }

    handleMouseDown(x: number, y: number) {
        if (this.tmpShape) {
            this.shapeManager.removeShapeWithId(this.tmpShape.id, false);
            if (this.from && this.tmpTo) {
                this.shapeManager.addShape(
                    new Triangle(this.from, this.tmpTo, new Point2D(x, y)), false);
            }
            this.from = undefined;
            this.tmpTo = undefined;
            this.tmpLine = undefined;
            this.thirdPoint = undefined;
            this.tmpShape = undefined;
        } else {
            this.from = new Point2D(x, y);
        }
    }

    handleMouseUp(x: number, y: number) {
        // remove the temp line, if there was one
        if (this.tmpLine) {
            this.shapeManager.removeShapeWithId(this.tmpLine.id, false);
            this.tmpLine = undefined;
            this.tmpTo = new Point2D(x, y);
            this.thirdPoint = new Point2D(x, y);
            if (this.from && this.tmpTo && this.thirdPoint) {
                this.tmpShape = new Triangle(this.from, this.tmpTo, this.thirdPoint);
                this.shapeManager.addShape(this.tmpShape);
            }
        }
    }

    handleMouseMove(x: number, y: number) {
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
                // adds a new temp triangle, only if from and tmpTo are defined
                if (this.from && this.tmpTo && this.thirdPoint) {
                    this.tmpShape = new Triangle(this.from, this.tmpTo, this.thirdPoint);
                    this.shapeManager.addShape(this.tmpShape);
                }
            }
        } else { // no second point fixed, update tmp line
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
class SelectionFactory implements ShapeFactory {
    public label: string = "Auswahl";

    private overlappingShapes: Shape[] = [];
    private overlapIndex: number = 0

    constructor(private shapeManager: Canvas) { }
    handleMouseDown(x: number, y: number, altKey: boolean = false, ctrlKey: boolean = false) {
        const hits = this.shapeManager.getAllShapes().filter(s => s.contains(x, y));

        if (hits.length === 0) {
            this.overlappingShapes = [];
            this.overlapIndex = 0;
            this.shapeManager.clearSelection();
        } else {
            if (altKey) {
                // Iterate through overlapping shapes
                if (JSON.stringify(this.overlappingShapes) !== JSON.stringify(hits)) {
                    this.overlappingShapes = hits;
                    this.overlapIndex = 0;
                } else {
                    this.overlapIndex = (this.overlapIndex + 1) % hits.length;
                }
                const current = this.overlappingShapes[this.overlapIndex];
                this.shapeManager.setSelectedShape(current);
            } else if (ctrlKey) {
                // Add to existing selection
                hits.forEach(shape => this.shapeManager.addToSelection(shape));
            } else {
                // Default: select the top-most shape
                this.shapeManager.setSelectedShape(hits[0]);
                this.overlappingShapes = hits;
                this.overlapIndex = 0;
            }
        }

        this.shapeManager.draw();
    }

    handleMouseUp(x: number, y: number) {
        // do nothing
    }
    handleMouseMove(x: number, y: number) {
        // do nothing
    }
}
class Shapes {
}

class ToolArea {
    private selectedShape?: ShapeFactory;
    private domElms: HTMLElement[] = [];
    private shapesSelector: ShapeFactory[] = [];

    constructor(shapesSelector: ShapeFactory[], private menue: Element) {
        this.shapesSelector = shapesSelector;
        this.render();
    }

    private render() {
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

    private selectFactory(sl: ShapeFactory, domElm: HTMLElement) {
        for (let j = 0; j < this.domElms.length; j++) {
            this.domElms[j].classList.remove("marked");
        }
        this.selectedShape = sl;
        domElm.classList.add("marked");
    }

    addTool(factory: ShapeFactory): void {
        this.shapesSelector.push(factory);
        this.render(); // re-render including new tool
    }

    getSelectedShape(): ShapeFactory {
        if (!this.selectedShape) {
            throw new Error("No shape factory is currently selected.");
        }
        return this.selectedShape;
    }
}

interface ShapeManager {
    addShape(shape: Shape, redraw?: boolean): this;
    removeShape(shape: Shape, redraw?: boolean): this;
    removeShapeWithId(id: number, redraw?: boolean): this;
    getAllShapes(): Shape[];
    clearSelection(): void;
    setSelectedShape(shape: Shape): void;
    addToSelection(shape: Shape): void;
}
class Canvas implements ShapeManager {
    private ctx: CanvasRenderingContext2D;
    private shapes: { [p: number]: Shape } = {};

    // vars for selection
    // private selectedShapeId: number = null; // artefact from before implementing ctrl key logic
    private selectedShapeIds: Set<number> = new Set();
    private shapeOrder: number[] = [];  // Z-Order

    // param for redrawing events while not logging them again
    public isReplaying: boolean = false;

    // drag&drop variables
    private dragStart: Point2D | null = null; // start position of the drag
    private dragShape: Shape | null = null; // shape that is currently being dragged
    private draggedShapes: { shape: Shape, origin: Point2D }[] | null = null;
    private isDragging: boolean = false; // flag to indicate if dragging is in progress
    private dragOrigin: Point2D | null = null;

    constructor(
        canvasDomElement: HTMLCanvasElement,
        toolarea: ToolArea,
        private eventLog?: EventLog, // Event Sourcing
        private timelineContainer?: HTMLElement
    ) {
        const ctx = canvasDomElement.getContext("2d");
        if (!ctx) {
            throw new Error("Failed to get 2D context from canvas element.");
        }
        this.ctx = ctx;
        canvasDomElement.addEventListener("mousemove",
            createMouseHandler("handleMouseMove"));
        canvasDomElement.addEventListener("mousedown",
            createMouseHandler("handleMouseDown"));
        canvasDomElement.addEventListener("mouseup",
            createMouseHandler("handleMouseUp"));

        function createMouseHandler(methodName: string) {
            return function (this: HTMLCanvasElement, e: MouseEvent) {
                e = e || window.event;

                if ('object' === typeof e) {
                    const btnCode = e.button,
                        x = e.pageX - this.offsetLeft,
                        y = e.pageY - this.offsetTop,
                        ss = toolarea.getSelectedShape();
                    // if left mouse button is pressed,
                    // and if a tool is selected, do something
                    if (e.button === 0 && ss) {
                        const m = (ss as any)[methodName] as Function;
                        // This in the shapeFactory should be the factory itself.
                        m.call(ss, x, y, e.altKey, e.ctrlKey);
                    }
                }
            }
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

        // event listener for drag
        canvasDomElement.addEventListener("mousedown", (e) => {
            const x = e.pageX - canvasDomElement.offsetLeft;
            const y = e.pageY - canvasDomElement.offsetTop;
            if (toolarea.getSelectedShape() instanceof SelectionFactory) {
                const selectedShapes = this.getSelectedShapes();
                if (selectedShapes.length > 0 && selectedShapes.some(s => s.contains(x, y))) {
                    this.isDragging = true;
                    this.dragStart = new Point2D(x, y);
                    this.dragOrigin = new Point2D(x, y);
                    this.dragShape = selectedShapes[0]; // for single-shape logic, but not needed for multi
                    // Store origins for all selected shapes
                    this.draggedShapes = selectedShapes.map(shape => ({
                        shape,
                        origin: this.getShapeOrigin(shape)
                    }));
                }
            }
        });

        // event listener for visual drag
        canvasDomElement.addEventListener("mousemove", (e) => {
            if (this.isDragging && this.draggedShapes && this.dragStart) {
                const x = e.pageX - canvasDomElement.offsetLeft;
                const y = e.pageY - canvasDomElement.offsetTop;
                const dx = x - this.dragStart.x;
                const dy = y - this.dragStart.y;

                // For each shape, remove and add a new one at the new position (preserving id)
                this.draggedShapes = this.draggedShapes.map(({ shape, origin }) => {
                    // Always get the latest shape instance by id
                    const currentShape = this.shapes[shape.id];
                    this.removeShape(currentShape, true);

                    let newShape: Shape | undefined = undefined;
                    if (currentShape instanceof Line) {
                        newShape = new Line(
                            new Point2D(currentShape.from.x + dx, currentShape.from.y + dy),
                            new Point2D(currentShape.to.x + dx, currentShape.to.y + dy),
                            currentShape.id
                        );
                    } else if (currentShape instanceof Rectangle) {
                        newShape = new Rectangle(
                            new Point2D(currentShape.from.x + dx, currentShape.from.y + dy),
                            new Point2D(currentShape.to.x + dx, currentShape.to.y + dy),
                            currentShape.id
                        );
                    } else if (currentShape instanceof Circle) {
                        newShape = new Circle(
                            new Point2D(currentShape.center.x + dx, currentShape.center.y + dy),
                            currentShape.radius,
                            currentShape.id
                        );
                    } else if (currentShape instanceof Triangle) {
                        newShape = new Triangle(
                            new Point2D(currentShape.p1.x + dx, currentShape.p1.y + dy),
                            new Point2D(currentShape.p2.x + dx, currentShape.p2.y + dy),
                            new Point2D(currentShape.p3.x + dx, currentShape.p3.y + dy),
                            currentShape.id
                        );
                    }
                    if (newShape && newShape instanceof AbstractShape && currentShape instanceof AbstractShape) {
                        newShape.fillColor = currentShape.fillColor;
                        newShape.strokeColor = currentShape.strokeColor;
                    }
                    if (newShape) {
                        this.addShape(newShape, true);

                        // Return the new reference for the next move
                        return { shape: newShape, origin };
                    } else {
                        // fallback: return the original shape if something went wrong
                        return { shape: currentShape, origin };
                    }
                });

                this.dragStart = new Point2D(x, y);
            }
        });

        // event listener for drpo
        canvasDomElement.addEventListener("mouseup", (e) => {
            if (this.isDragging && this.draggedShapes && this.dragOrigin) {
                const x = e.pageX - canvasDomElement.offsetLeft;
                const y = e.pageY - canvasDomElement.offsetTop;
                const dx = x - this.dragOrigin.x;
                const dy = y - this.dragOrigin.y;

                if ((dx !== 0 || dy !== 0) && this.eventLog && !this.isReplaying) {
                    const shapes = this.draggedShapes.map(({ shape }) => shape.clone());
                    const origins = this.draggedShapes.map(({ origin }) => origin);
                    const destinations = origins.map(origin => new Point2D(origin.x + dx, origin.y + dy));
                    const strokeColors = shapes.map(shape => shape.strokeColor);
                    const fillColors = shapes.map(shape => shape.fillColor);
                    this.eventLog.log({
                        type: "move",
                        shapes,
                        origins,
                        destinations,
                        strokeColors,
                        fillColors
                    });
                    this.renderEventUI();
                }

                this.isDragging = false;
                this.dragStart = null;
                this.dragShape = null;
                this.dragOrigin = null;
                this.draggedShapes = null;
            }
        });

    }

    draw(): this {
        // TODO: it there a better way to reset the canvas?
        this.ctx.beginPath();
        this.ctx.fillStyle = 'lightgrey';
        this.ctx.fillRect(0, 0, canvasWidth, canvasHeight);
        this.ctx.stroke();

        // draw shapes in order, instead of random shape set (by id)
        this.ctx.fillStyle = 'black';
        for (const id of this.shapeOrder) {
            const shape = this.shapes[id];
            if (!shape) continue; // for security, as I forgot to implement the new shapeOrder everywhere at one point
            // make use of the selectedShapeIds to make the multiple selection logic work 
            const isSelected = this.selectedShapeIds.has(id);
            shape.draw(this.ctx, isSelected);
        }
        return this;
    }

    addShape(shape: Shape, redraw: boolean = true): this {
        this.shapes[shape.id] = shape;
        this.shapeOrder.push(shape.id);
        if (!redraw && this.eventLog && !this.isReplaying) {
            // if we do not redraw, we log the event
            this.eventLog.log({ type: "add", shape: shape.clone() });
            this.renderEventUI();
        }
        return redraw ? this.draw() : this;
    }

    removeShape(shape: Shape, redraw: boolean = true): this {
        delete this.shapes[shape.id];
        this.shapeOrder = this.shapeOrder.filter(id => id !== shape.id);
        if (!redraw && this.eventLog && !this.isReplaying) {
            this.eventLog.log({ type: "remove", shapeId: shape.id });
            this.renderEventUI();
        }
        return redraw ? this.draw() : this;
    }

    removeShapeWithId(id: number, redraw: boolean = true): this {
        delete this.shapes[id];
        this.shapeOrder = this.shapeOrder.filter(_id => _id !== id);
        // No logging because only for iterative drawing remove (? right :thinking:)
        return redraw ? this.draw() : this;
    }

    getAllShapes(): Shape[] {
        return Object.values(this.shapes);
    }

    clearSelection(): void {
        this.selectedShapeIds.clear();
        if (this.eventLog && !this.isReplaying) {
            this.eventLog.log({ type: "clearSelection" });
        }
        this.renderEventUI();
    }

    getSelectedShapes(): Shape[] {
        return Array.from(this.selectedShapeIds).map(id => this.shapes[id]);
    }

    setSelectedShape(shape: Shape): void {
        // Only log if the selection actually changes
        const wasSelected = this.selectedShapeIds.size === 1 && this.selectedShapeIds.has(shape.id);
        if (!wasSelected) {
            this.selectedShapeIds.clear();
            this.selectedShapeIds.add(shape.id);
            if (this.eventLog && !this.isReplaying) {
                this.eventLog.log({ type: "select", shapeIds: [shape.id] });
                this.renderEventUI();
            }
        }
    }

    addToSelection(shape: Shape): void {
        const before = Array.from(this.selectedShapeIds).sort().join(",");
        this.selectedShapeIds.add(shape.id);
        const after = Array.from(this.selectedShapeIds).sort().join(",");
        if (before !== after && this.eventLog && !this.isReplaying) {
            this.eventLog.log({ type: "select", shapeIds: Array.from(this.selectedShapeIds) });
            this.renderEventUI();
        }
    }

    // delete selection implementation with context menu
    showContextMenu(x: number, y: number): void {
        const menu = document.getElementById("contextMenu");
        if (menu) {
            menu.style.left = `${x}px`;
            menu.style.top = `${y}px`;
            menu.style.display = "block";
        }
        const fillSelect = document.getElementById("fillColorSelect") as HTMLSelectElement;
        const strokeSelect = document.getElementById("strokeColorSelect") as HTMLSelectElement;
        fillSelect.value = "";
        strokeSelect.value = "";
        // could be extended to show the current color of the selected shape (could get weird, when many are selected).
    }
    hideContextMenu(): void {
        const menu = document.getElementById("contextMenu");
        if (menu) {
            menu.style.display = "none";
        }
    }
    public deleteSelectedShapes(): void {
        this.selectedShapeIds.forEach(id => {
            delete this.shapes[id];
            this.shapeOrder = this.shapeOrder.filter(_id => _id !== id);
            if (this.eventLog && !this.isReplaying) {
                this.eventLog.log({ type: "remove", shapeId: id });
                this.renderEventUI();
            }
        });
        this.clearSelection();
        this.draw();
    }

    // add coloring
    setFillColorForSelection(color: string): void {
        const ids: number[] = [];
        for (let id of this.selectedShapeIds) {
            const shape = this.shapes[id];
            if (shape instanceof AbstractShape) {
                shape.fillColor = color;
                ids.push(id);
            }
        }
        if (ids.length > 0 && this.eventLog && !this.isReplaying) {
            this.eventLog.log({ type: "fillColor", shapeIds: ids, color });
            this.renderEventUI();
        }
        this.draw();
    }
    setStrokeColorForSelection(color: string): void {
        const ids: number[] = [];
        for (let id of this.selectedShapeIds) {
            const shape = this.shapes[id];
            if (shape instanceof AbstractShape) {
                shape.strokeColor = color;
                ids.push(id);
            }
        }
        if (ids.length > 0 && this.eventLog && !this.isReplaying) {
            this.eventLog.log({ type: "strokeColor", shapeIds: ids, color });
            this.renderEventUI();
        }
        this.draw();
    }

    // Z-Order
    moveSelectionToFront(): void {
        const idsToMove = Array.from(this.selectedShapeIds);
        this.shapeOrder = this.shapeOrder.filter(id => !this.selectedShapeIds.has(id));
        this.shapeOrder.push(...idsToMove);
        if (this.eventLog && idsToMove.length > 0 && !this.isReplaying) {
            this.eventLog.log({ type: "zOrder", shapeIds: idsToMove, direction: "front" });
            this.renderEventUI();
        }
        this.draw();
    }
    moveSelectionToBack(): void {
        const idsToMove = Array.from(this.selectedShapeIds);
        this.shapeOrder = this.shapeOrder.filter(id => !this.selectedShapeIds.has(id));
        this.shapeOrder.unshift(...idsToMove);
        if (this.eventLog && idsToMove.length > 0 && !this.isReplaying) {
            this.eventLog.log({ type: "zOrder", shapeIds: idsToMove, direction: "back" });
            this.renderEventUI();
        }
        this.draw();
    }

    // Method to reset/clear canvas 
    reset(): void {
        this.shapes = {};
        this.shapeOrder = [];
        this.selectedShapeIds.clear();
    }

    // rendering Events on the timeline
    private renderEventUI(): void {
        if (this.timelineContainer && this.eventLog) {
            renderEventStream(this.timelineContainer, this.eventLog, this);
        }
    }

    // Helper to get the "origin" of a shape (e.g. top-left for rectangle, center for circle, etc.)
    getShapeOrigin(shape: Shape): Point2D {
        if (shape instanceof Line) return shape.from;
        if (shape instanceof Rectangle) return shape.from;
        if (shape instanceof Circle) return shape.center;
        if (shape instanceof Triangle) return shape.p1;
        return new Point2D(0, 0);
    }
}

// Class for logging/saving executed events 
class EventLog {
    private events: CanvasEvent[] = [];

    log(event: CanvasEvent): void {
        this.events.push(event);
    }

    getEvents(): CanvasEvent[] {
        return this.events;
    }

    replayUntil(index: number, canvas: Canvas): void {
        canvas.isReplaying = true;
        canvas.reset(); // lösche Shapes + Auswahl
        for (let i = 0; i <= index; i++) {
            this.apply(canvas, this.events[i]);
        }
        canvas.draw();
        canvas.isReplaying = false;
    }

    private apply(canvas: Canvas, e: CanvasEvent): void {
        switch (e.type) {
            case "add":
                e.shape.fillColor = "transparent"; // default colors
                e.shape.strokeColor = "black";
                canvas.addShape(e.shape, false);
                break;
            case "remove": canvas.removeShapeWithId(e.shapeId, false); break;
            case "select":
                canvas.clearSelection();
                e.shapeIds.forEach(id => {
                    const shape = canvas.getAllShapes().find(s => s.id === id);
                    if (shape) {
                        canvas.addToSelection(shape);
                    }
                });
                break;
            case "clearSelection": canvas.clearSelection(); break;
            case "fillColor":
                for (const id of e.shapeIds) {
                    const shape = canvas.getAllShapes().find(s => s.id === id);
                    if (shape instanceof AbstractShape) {
                        shape.fillColor = e.color;
                    }
                }
                break;
            case "strokeColor":
                for (const id of e.shapeIds) {
                    const shape = canvas.getAllShapes().find(s => s.id === id);
                    if (shape instanceof AbstractShape) {
                        shape.strokeColor = e.color;
                    }
                }
                break;
            case "zOrder":
                if (e.direction === "front") canvas.moveSelectionToFront();
                else canvas.moveSelectionToBack();
                break;
            case "move":
                e.shapes.forEach((shape, i) => {
                    canvas.removeShapeWithId(shape.id, true);
                    shape.fillColor = e.fillColors[i];
                    shape.strokeColor = e.strokeColors[i];
                    canvas.addShape(shape, true);
                });
                break;
        }
    }
}

export function init(canvasId?: String) {
    const timelineContainer = document.getElementById("eventStream");
    if (!timelineContainer) throw new Error("Timeline container not found");
    const canvasDomElm = document.getElementById("drawArea") as HTMLCanvasElement;
    const menu = document.getElementsByClassName("tools");
    // Problem here: Factories needs a way to create new Shapes, so they
    // have to call a method of the canvas.
    // The canvas on the other side wants to call the event methods
    // on the toolbar, because the toolbar knows what tool is currently
    // selected.
    // Anyway, we do not want the two to have references on each other
    let canvas: Canvas;
    const sm: ShapeManager = {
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
    const shapesSelector: ShapeFactory[] = [
        new LineFactory(sm),
        new CircleFactory(sm),
        new RectangleFactory(sm),
        new TriangleFactory(sm)
    ];
    const toolArea = new ToolArea(shapesSelector, menu[0]);
    const eventLog = new EventLog();
    canvas = new Canvas(canvasDomElm, toolArea, eventLog, timelineContainer);
    canvas.draw();
    // new SelectionFactory can only be added after the Canvas was created!
    // Therefore adding a dynamic function addTool to ToolArea
    toolArea.addTool(new SelectionFactory(canvas));

    // context menu listener
    const deleteBtn = document.getElementById("deleteSelected");
    if (!deleteBtn) throw new Error("Delete button not found");
    const fillSelect = document.getElementById("fillColorSelect") as HTMLSelectElement;
    if (!fillSelect) throw new Error("Fill color select not found");
    const strokeSelect = document.getElementById("strokeColorSelect") as HTMLSelectElement;
    if (!strokeSelect) throw new Error("Stroke color select not found");
    const bringToFrontBtn = document.getElementById("bringToFront");
    if (!bringToFrontBtn) throw new Error("Bring to front button not found");
    const sendToBackBtn = document.getElementById("sendToBack");
    if (!sendToBackBtn) throw new Error("Send to back button not found");

    deleteBtn.addEventListener("click", () => {
        canvas.deleteSelectedShapes();
        canvas.hideContextMenu();
    });

    fillSelect.addEventListener("change", () => {
        const color = colorMap[fillSelect.value as keyof typeof colorMap];
        canvas.setFillColorForSelection(color);
        canvas.hideContextMenu();
    });

    strokeSelect.addEventListener("change", () => {
        const color = colorMap[strokeSelect.value as keyof typeof colorMap];
        canvas.setStrokeColorForSelection(color);
        canvas.hideContextMenu();
    });

    document.addEventListener("click", (e) => {
        // verstecke nur, wenn NICHT ins Kontextmenü geklickt wurde
        const contextMenu = document.getElementById("contextMenu");
        if (contextMenu && !contextMenu.contains(e.target as Node)) {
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
function drawHandles(ctx: CanvasRenderingContext2D, points: { x: number; y: number }[]) {
    ctx.fillStyle = HANDLE_COLOR;
    for (const p of points) {
        ctx.fillRect(p.x - HANDLE_SIZE / 2, p.y - HANDLE_SIZE / 2, HANDLE_SIZE, HANDLE_SIZE);
    }
}

function renderEventStream(container: HTMLElement, eventLog: EventLog, canvas: Canvas) {
    container.innerHTML = ""; // clear previous render

    const events = eventLog.getEvents();

    events.forEach((event, index) => {
        const div = document.createElement("div");
        div.className = "event-entry";
        div.style.border = "1px solid #ccc";
        div.style.margin = "4px";
        div.style.padding = "4px";
        div.style.cursor = "pointer";

        div.textContent = `${index}: ${event.type}`;

        div.addEventListener("click", () => {
            eventLog.replayUntil(index, canvas);
        });

        container.appendChild(div);
    });
}
