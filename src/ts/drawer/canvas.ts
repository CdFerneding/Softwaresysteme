import { canvasWidth, canvasHeight } from "./consts.js";
import { Point2D } from "./geometry.js";
import { EventLog, renderEventStream } from "./ui.js";
import { Line, Rectangle, Circle, Triangle, AbstractShape } from "./shapes.js";
import { ToolArea } from "./tool_area.js";
import type { Shape, ShapeManager } from "./types.js";

export class Canvas implements ShapeManager {
    private ctx: CanvasRenderingContext2D;
    private shapes: Record<number, Shape> = {};
    private selectedShapeIds = new Set<number>();
    private shapeOrder: number[] = [];
    /** When true, we are applying history/remote events and must not re-log/broadcast. */
    public isReplaying = false;

    // Drag state
    private dragStart: Point2D | null = null;
    private dragShape: Shape | null = null;
    private draggedShapes: { shape: Shape; origin: Point2D }[] | null = null;
    private isDragging = false;
    private dragOrigin: Point2D | null = null;

    /** Single flag to allow/deny local user edits on this client. */
    private localInputEnabled = true;
    public setLocalDrawingEnabled(v: boolean) { this.localInputEnabled = v; }

    constructor(
        canvasDomElement: HTMLCanvasElement,
        toolarea: ToolArea,
        public eventLog?: EventLog,
        private timelineContainer?: HTMLElement
    ) {
        const ctx = canvasDomElement.getContext("2d");
        if (!ctx) throw new Error("Failed to get 2D context");
        this.ctx = ctx;

        canvasDomElement.addEventListener("mousemove", createMouseHandler("handleMouseMove", toolarea));
        canvasDomElement.addEventListener("mousedown", createMouseHandler("handleMouseDown", toolarea));
        canvasDomElement.addEventListener("mouseup", createMouseHandler("handleMouseUp", toolarea));

        // Pass mouse events to the currently selected tool/factory.
        function createMouseHandler(methodName: string, tool: ToolArea) {
            return function (this: HTMLCanvasElement, e: MouseEvent) {
                e = e || (window.event as MouseEvent);
                const x = e.pageX - this.offsetLeft, y = e.pageY - this.offsetTop;
                if (e.button === 0) {
                    const ss = tool.getSelectedShape();
                    const m = (ss as any)[methodName] as Function;
                    m.call(ss, x, y, e.altKey, e.ctrlKey);
                }
            };
        }

        // Context menu (right-click)
        canvasDomElement.addEventListener("contextmenu", (e) => {
            e.preventDefault();
            if (this.selectedShapeIds.size > 0) this.showContextMenu(e.pageX, e.pageY);
        });

        // Drag logic (mousedown / mousemove / mouseup)
        canvasDomElement.addEventListener("mousedown", (e) => {
            if (!this.localInputEnabled) return;
            const x = e.pageX - canvasDomElement.offsetLeft, y = e.pageY - canvasDomElement.offsetTop;
            if (toolarea.getSelectedShape().constructor.name === "SelectionFactory") {
                const selected = this.getSelectedShapes();
                if (selected.length > 0 && selected.some(s => s.contains(x, y))) {
                    this.isDragging = true;
                    this.dragStart = new Point2D(x, y);
                    this.dragOrigin = new Point2D(x, y);
                    this.dragShape = selected[0];
                    this.draggedShapes = selected.map(shape => ({ shape, origin: this.getShapeOrigin(shape) }));
                }
            }
        });

        canvasDomElement.addEventListener("mousemove", (e) => {
            if (!this.localInputEnabled) return;
            if (this.isDragging && this.draggedShapes && this.dragStart) {
                const x = e.pageX - canvasDomElement.offsetLeft, y = e.pageY - canvasDomElement.offsetTop;
                const dx = x - this.dragStart.x, dy = y - this.dragStart.y;

                this.draggedShapes = this.draggedShapes.map(({ shape, origin }) => {
                    const current = this.shapes[shape.id];
                    this.removeShape(current, true, { source: "local" });

                    let next: Shape | undefined;
                    if (current instanceof Line) {
                        next = new Line(
                            new Point2D(current.from.x + dx, current.from.y + dy),
                            new Point2D(current.to.x + dx, current.to.y + dy),
                            current.id
                        );
                    } else if (current instanceof Rectangle) {
                        next = new Rectangle(
                            new Point2D(current.from.x + dx, current.from.y + dy),
                            new Point2D(current.to.x + dx, current.to.y + dy),
                            current.id
                        );
                    } else if (current instanceof Circle) {
                        next = new Circle(
                            new Point2D(current.center.x + dx, current.center.y + dy),
                            current.radius,
                            current.id
                        );
                    } else if (current instanceof Triangle) {
                        next = new Triangle(
                            new Point2D(current.p1.x + dx, current.p1.y + dy),
                            new Point2D(current.p2.x + dx, current.p2.y + dy),
                            new Point2D(current.p3.x + dx, current.p3.y + dy),
                            current.id
                        );
                    }

                    if (next && next instanceof AbstractShape && current instanceof AbstractShape) {
                        next.fillColor = current.fillColor;
                        next.strokeColor = current.strokeColor;
                    }
                    if (next) { this.addShape(next, true, { source: "local" }); return { shape: next, origin }; }
                    return { shape: current, origin };
                });

                this.dragStart = new Point2D(x, y);
            }
        });

        canvasDomElement.addEventListener("mouseup", (e) => {
            if (!this.localInputEnabled) return;
            if (this.isDragging && this.draggedShapes && this.dragOrigin) {
                const x = e.pageX - canvasDomElement.offsetLeft, y = e.pageY - canvasDomElement.offsetTop;
                const dx = x - this.dragOrigin.x, dy = y - this.dragOrigin.y;

                if ((dx !== 0 || dy !== 0) && this.eventLog && !this.isReplaying) {
                    const shapes = this.draggedShapes.map(({ shape }) => shape.clone());
                    const origins = this.draggedShapes.map(({ origin }) => origin);
                    const destinations = origins.map(o => new Point2D(o.x + dx, o.y + dy));
                    const strokeColors = shapes.map((s: any) => s.strokeColor);
                    const fillColors = shapes.map((s: any) => s.fillColor);
                    this.eventLog.log({ type: "move", shapes, origins, destinations, strokeColors, fillColors });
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
        this.ctx.beginPath();
        this.ctx.fillStyle = "lightgrey";
        this.ctx.fillRect(0, 0, canvasWidth, canvasHeight);
        this.ctx.stroke();

        for (const id of this.shapeOrder) {
            const shape = this.shapes[id];
            if (!shape) continue;
            const isSelected = this.selectedShapeIds.has(id);
            shape.draw(this.ctx, isSelected);
        }
        return this;
    }

    addShape(
        shape: Shape,
        redraw = true,
        opts: { source?: "local" | "remote" | "replay" } = {}
    ): this {
        const source = opts.source ?? "local";
        // Block only local edits when disabled
        if (source === "local" && !this.localInputEnabled) return this;

        if (shape.id === null || shape.id === undefined) return this;

        this.shapes[shape.id] = shape;
        if (!this.shapeOrder.includes(shape.id)) this.shapeOrder.push(shape.id);

        // Log/broadcast only for local committed actions (see factories using redraw=false)
        if (!redraw && this.eventLog && !this.isReplaying && source === "local") {
            this.eventLog.log({ type: "add", shape: shape.clone() });
            this.renderEventUI();
        }
        return redraw ? this.draw() : this;
    }

    removeShape(
        shape: Shape,
        redraw = true,
        opts: { source?: "local" | "remote" | "replay" } = {}
    ): this {
        const source = opts.source ?? "local";
        if (source === "local" && !this.localInputEnabled) return this;

        delete this.shapes[shape.id];
        this.shapeOrder = this.shapeOrder.filter(id => id !== shape.id);

        if (!redraw && this.eventLog && !this.isReplaying && source === "local") {
            this.eventLog.log({ type: "remove", shapeId: shape.id });
            this.renderEventUI();
        }
        return redraw ? this.draw() : this;
    }

    removeShapeWithId(
        id: number,
        redraw = true,
        opts: { source?: "local" | "remote" | "replay" } = {}
    ): this {
        const source = opts.source ?? "local";
        if (source === "local" && !this.localInputEnabled) return this;

        delete this.shapes[id];
        this.shapeOrder = this.shapeOrder.filter(_id => _id !== id);
        return redraw ? this.draw() : this;
    }

    getAllShapes(): Shape[] { return Object.values(this.shapes); }

    clearSelection() {
        if (!this.localInputEnabled) return;
        this.selectedShapeIds.clear();
        if (this.eventLog && !this.isReplaying) {
            this.eventLog.log({ type: "clearSelection" });
            this.renderEventUI();
        }
    }

    getSelectedShapes() { return Array.from(this.selectedShapeIds).map(id => this.shapes[id]); }

    setSelectedShape(shape: Shape) {
        if (!this.localInputEnabled) return;
        const same = this.selectedShapeIds.size === 1 && this.selectedShapeIds.has(shape.id);
        if (!same) {
            this.selectedShapeIds.clear();
            this.selectedShapeIds.add(shape.id);
            if (this.eventLog && !this.isReplaying) {
                this.eventLog.log({ type: "select", shapeIds: [shape.id] });
                this.renderEventUI();
            }
        }
    }

    addToSelection(shape: Shape) {
        if (!this.localInputEnabled) return;
        const before = Array.from(this.selectedShapeIds).sort().join(",");
        this.selectedShapeIds.add(shape.id);
        const after = Array.from(this.selectedShapeIds).sort().join(",");
        if (before !== after && this.eventLog && !this.isReplaying) {
            this.eventLog.log({ type: "select", shapeIds: Array.from(this.selectedShapeIds) });
            this.renderEventUI();
        }
    }

    showContextMenu(x: number, y: number) {
        if (!this.localInputEnabled) return;
        const menu = document.getElementById("contextMenu");
        if (menu) {
            menu.style.left = `${x}px`;
            menu.style.top = `${y}px`;
            menu.style.display = "block";
        }
        const fill = document.getElementById("fillColorSelect") as HTMLSelectElement | null;
        const stroke = document.getElementById("strokeColorSelect") as HTMLSelectElement | null;
        if (fill) fill.value = "";
        if (stroke) stroke.value = "";
    }
    hideContextMenu() {
        const m = document.getElementById("contextMenu");
        if (m) m.style.display = "none";
    }

    deleteSelectedShapes() {
        if (!this.localInputEnabled) return;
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

    setFillColorForSelection(color: string) {
        if (!this.localInputEnabled) return;
        const ids: number[] = [];
        for (const id of this.selectedShapeIds) {
            const s: any = this.shapes[id];
            if (s instanceof AbstractShape) { s.fillColor = color; ids.push(id); }
        }
        if (ids.length && this.eventLog && !this.isReplaying) {
            this.eventLog.log({ type: "fillColor", shapeIds: ids, color });
            this.renderEventUI();
        }
        this.draw();
    }

    setStrokeColorForSelection(color: string) {
        if (!this.localInputEnabled) return;
        const ids: number[] = [];
        for (const id of this.selectedShapeIds) {
            const s: any = this.shapes[id];
            if (s instanceof AbstractShape) { s.strokeColor = color; ids.push(id); }
        }
        if (ids.length && this.eventLog && !this.isReplaying) {
            this.eventLog.log({ type: "strokeColor", shapeIds: ids, color });
            this.renderEventUI();
        }
        this.draw();
    }

    moveSelectionToFront() {
        if (!this.localInputEnabled) return;
        const ids = [...this.selectedShapeIds];
        this.shapeOrder = this.shapeOrder.filter(id => !this.selectedShapeIds.has(id));
        this.shapeOrder.push(...ids);
        if (this.eventLog && ids.length && !this.isReplaying) {
            this.eventLog.log({ type: "zOrder", shapeIds: ids, direction: "front" });
            this.renderEventUI();
        }
        this.draw();
    }

    moveSelectionToBack() {
        if (!this.localInputEnabled) return;
        const ids = [...this.selectedShapeIds];
        this.shapeOrder = this.shapeOrder.filter(id => !this.selectedShapeIds.has(id));
        this.shapeOrder.unshift(...ids);
        if (this.eventLog && ids.length && !this.isReplaying) {
            this.eventLog.log({ type: "zOrder", shapeIds: ids, direction: "back" });
            this.renderEventUI();
        }
        this.draw();
    }

    reset() {
        this.shapes = {};
        this.shapeOrder = [];
        this.selectedShapeIds.clear();
    }

    public renderEventUI() {
        if (this.timelineContainer && this.eventLog) {
            renderEventStream(this.timelineContainer, this.eventLog, this);
        }
    }

    getShapeOrigin(shape: Shape): Point2D {
        if (shape instanceof Line) return shape.from;
        if (shape instanceof Rectangle) return shape.from;
        if (shape instanceof Circle) return shape.center;
        if (shape instanceof Triangle) return shape.p1;
        return new Point2D(0, 0);
    }
}
