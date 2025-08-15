import { HANDLE_COLOR, HANDLE_SIZE } from "./consts.js";
import { Point2D } from "./geometry.js";
import type { Shape } from "./types.js";

// ===== ID namespace derived from clientId (string -> numeric) =====
let SHAPE_NS = 0;         // upper bits
let LOCAL_COUNTER = 0;    // lower bits
const LOCAL_BITS = 20;    // 1,048,576 ids per client
const LOCAL_MASK = (1 << LOCAL_BITS) - 1;

/**
 * Use the first 8 hex chars of clientId as a 32-bit namespace.
 * If clientId isn't hex, we fall back to base36 digits, else 0.
 */
export function setShapeIdPrefixFromClientId(clientId: string) {
    // Try hex first (common for hashes)
    let ns = Number.parseInt(clientId.slice(0, 8), 16);
    if (!Number.isFinite(ns)) {
        // Try base36 (handles [0-9a-z])
        ns = Number.parseInt(clientId.slice(0, 7), 36);
    }
    if (!Number.isFinite(ns)) ns = 0;
    SHAPE_NS = (ns >>> 0) << LOCAL_BITS;
    // Optional: reset sequence when entering a canvas
    // LOCAL_COUNTER = 0;
}

function nextShapeId(): number {
    const id = (SHAPE_NS | (LOCAL_COUNTER & LOCAL_MASK)) >>> 0;
    LOCAL_COUNTER = (LOCAL_COUNTER + 1) >>> 0;
    return id;
}

export function drawHandles(ctx: CanvasRenderingContext2D, pts: { x: number; y: number }[]) {
    ctx.fillStyle = HANDLE_COLOR;
    for (const p of pts) {
        ctx.fillRect(p.x - HANDLE_SIZE / 2, p.y - HANDLE_SIZE / 2, HANDLE_SIZE, HANDLE_SIZE);
    }
}

export class AbstractShape {
    readonly id: number;

    private _fillColor = "transparent";
    private _strokeColor = "black";

    constructor(id?: number) {
        this.id = typeof id === "number" ? id : nextShapeId();
    }
    get fillColor() { return this._fillColor; }
    set fillColor(c: string) { this._fillColor = c; }
    get strokeColor() { return this._strokeColor; }
    set strokeColor(c: string) { this._strokeColor = c; }
    clone(): this { throw new Error("clone() not implemented"); }
}

export class Line extends AbstractShape implements Shape {
    constructor(readonly from: Point2D, readonly to: Point2D, id?: number) { super(id); }
    clone(): this {
        const copy = new Line(new Point2D(this.from.x, this.from.y), new Point2D(this.to.x, this.to.y), this.id);
        copy.fillColor = this.fillColor; copy.strokeColor = this.strokeColor; return copy as this;
    }
    draw(ctx: CanvasRenderingContext2D, selected: boolean) {
        ctx.beginPath();
        ctx.moveTo(this.from.x, this.from.y);
        ctx.lineTo(this.to.x, this.to.y);
        ctx.strokeStyle = this.strokeColor;
        ctx.fill(); ctx.stroke();
        if (selected) drawHandles(ctx, this.getHandles());
    }
    getHandles() { return [{ x: this.from.x, y: this.from.y }, { x: this.to.x, y: this.to.y }]; }
    contains(x: number, y: number): boolean {
        const d = Line.pointToSegmentDistance(this.from, this.to, new Point2D(x, y));
        return d <= 5;
    }
    private static pointToSegmentDistance(p1: Point2D, p2: Point2D, p: Point2D) {
        const A = p.x - p1.x, B = p.y - p1.y, C = p2.x - p1.x, D = p2.y - p1.y;
        const dot = A * C + B * D, len_sq = C * C + D * D;
        let param = len_sq !== 0 ? dot / len_sq : -1;
        let xx, yy;
        if (param < 0) { xx = p1.x; yy = p1.y; }
        else if (param > 1) { xx = p2.x; yy = p2.y; }
        else { xx = p1.x + param * C; yy = p1.y + param * D; }
        const dx = p.x - xx, dy = p.y - yy;
        return Math.sqrt(dx * dx + dy * dy);
    }
}

export class Circle extends AbstractShape implements Shape {
    constructor(readonly center: Point2D, readonly radius: number, id?: number) { super(id); }
    clone(): this {
        const c = new Circle(new Point2D(this.center.x, this.center.y), this.radius, this.id);
        c.fillColor = this.fillColor; c.strokeColor = this.strokeColor; return c as this;
    }
    draw(ctx: CanvasRenderingContext2D, selected: boolean) {
        ctx.beginPath();
        ctx.arc(this.center.x, this.center.y, this.radius, 0, 2 * Math.PI);
        ctx.fillStyle = this.fillColor; ctx.strokeStyle = this.strokeColor;
        ctx.fill(); ctx.stroke();
        if (selected) drawHandles(ctx, this.getHandles());
    }
    getHandles() { return [{ x: this.center.x, y: this.center.y }, { x: this.center.x + this.radius, y: this.center.y }]; }
    contains(x: number, y: number) { const dx = x - this.center.x, dy = y - this.center.y; return dx * dx + dy * dy <= this.radius * this.radius; }
}

export class Rectangle extends AbstractShape implements Shape {
    constructor(readonly from: Point2D, readonly to: Point2D, id?: number) { super(id); }
    clone(): this {
        const r = new Rectangle(new Point2D(this.from.x, this.from.y), new Point2D(this.to.x, this.to.y), this.id);
        r.fillColor = this.fillColor; r.strokeColor = this.strokeColor; return r as this;
    }
    draw(ctx: CanvasRenderingContext2D, selected: boolean) {
        ctx.beginPath();
        ctx.rect(this.from.x, this.from.y, this.to.x - this.from.x, this.to.y - this.from.y);
        ctx.fillStyle = this.fillColor; ctx.strokeStyle = this.strokeColor;
        ctx.fill(); ctx.stroke();
        if (selected) drawHandles(ctx, this.getHandles());
    }
    getHandles() { return [{ x: this.from.x, y: this.from.y }, { x: this.to.x, y: this.to.y }]; }
    contains(x: number, y: number) {
        const x1 = Math.min(this.from.x, this.to.x), x2 = Math.max(this.from.x, this.to.x);
        const y1 = Math.min(this.from.y, this.to.y), y2 = Math.max(this.from.y, this.to.y);
        return x >= x1 && x <= x2 && y >= y1 && y <= y2;
    }
}

export class Triangle extends AbstractShape implements Shape {
    constructor(readonly p1: Point2D, readonly p2: Point2D, readonly p3: Point2D, id?: number) { super(id); }
    clone(): this {
        const t = new Triangle(new Point2D(this.p1.x, this.p1.y), new Point2D(this.p2.x, this.p2.y), new Point2D(this.p3.x, this.p3.y), this.id);
        t.fillColor = this.fillColor; t.strokeColor = this.strokeColor; return t as this;
    }
    draw(ctx: CanvasRenderingContext2D, selected: boolean) {
        ctx.beginPath();
        ctx.moveTo(this.p1.x, this.p1.y); ctx.lineTo(this.p2.x, this.p2.y); ctx.lineTo(this.p3.x, this.p3.y); ctx.closePath();
        ctx.fillStyle = this.fillColor; ctx.strokeStyle = this.strokeColor; ctx.fill(); ctx.stroke();
        if (selected) drawHandles(ctx, this.getHandles());
    }
    getHandles() { return [{ x: this.p1.x, y: this.p1.y }, { x: this.p2.x, y: this.p2.y }, { x: this.p3.x, y: this.p3.y }]; }
    contains(x: number, y: number) {
        const { p1, p2, p3 } = this;
        const area = (p1.x - p3.x) * (p2.y - p3.y) - (p2.x - p3.x) * (p1.y - p3.y);
        const s = ((p1.x - x) * (p2.y - p1.y) - (p2.x - p1.x) * (p1.y - y)) / area;
        const t = ((p3.x - p1.x) * (p1.y - y) - (p1.x - x) * (p3.y - p1.y)) / area;
        const u = 1 - s - t; return s >= 0 && t >= 0 && u >= 0 && s <= 1 && t <= 1 && u <= 1;
    }
}
