import { Line, Rectangle, Circle, Triangle } from "./shapes.js";
import { Point2D } from "./geometry.js";
import type { Shape } from "./types.js";

export type WireShape =
    | { type: "line"; id: number; from: { x: number; y: number }; to: { x: number; y: number }; strokeColor?: string; fillColor?: string }
    | { type: "rect"; id: number; from: { x: number; y: number }; to: { x: number; y: number }; strokeColor?: string; fillColor?: string }
    | { type: "circle"; id: number; center: { x: number; y: number }; radius: number; strokeColor?: string; fillColor?: string }
    | { type: "triangle"; id: number; p1: { x: number; y: number }; p2: { x: number; y: number }; p3: { x: number; y: number }; strokeColor?: string; fillColor?: string };

export function shapeToWire(s: Shape): WireShape {
    if (s instanceof Line) {
        return { type: "line", id: s.id, from: { ...s.from }, to: { ...s.to }, strokeColor: (s as any).strokeColor, fillColor: (s as any).fillColor };
    }
    if (s instanceof Rectangle) {
        return { type: "rect", id: s.id, from: { ...s.from }, to: { ...s.to }, strokeColor: (s as any).strokeColor, fillColor: (s as any).fillColor };
    }
    if (s instanceof Circle) {
        return { type: "circle", id: s.id, center: { ...s.center }, radius: s.radius, strokeColor: (s as any).strokeColor, fillColor: (s as any).fillColor };
    }
    if (s instanceof Triangle) {
        return { type: "triangle", id: s.id, p1: { ...s.p1 }, p2: { ...s.p2 }, p3: { ...s.p3 }, strokeColor: (s as any).strokeColor, fillColor: (s as any).fillColor };
    }
    throw new Error("Unknown shape type");
}

export function shapeFromWire(w: WireShape): Shape {
    switch (w.type) {
        case "line": {
            const s = new Line(new Point2D(w.from.x, w.from.y), new Point2D(w.to.x, w.to.y), w.id);
            (s as any).strokeColor = w.strokeColor ?? (s as any).strokeColor;
            (s as any).fillColor = w.fillColor ?? (s as any).fillColor;
            return s;
        }
        case "rect": {
            const s = new Rectangle(new Point2D(w.from.x, w.from.y), new Point2D(w.to.x, w.to.y), w.id);
            (s as any).strokeColor = w.strokeColor ?? (s as any).strokeColor;
            (s as any).fillColor = w.fillColor ?? (s as any).fillColor;
            return s;
        }
        case "circle": {
            const s = new Circle(new Point2D(w.center.x, w.center.y), w.radius, w.id);
            (s as any).strokeColor = w.strokeColor ?? (s as any).strokeColor;
            (s as any).fillColor = w.fillColor ?? (s as any).fillColor;
            return s;
        }
        case "triangle": {
            const s = new Triangle(
                new Point2D(w.p1.x, w.p1.y),
                new Point2D(w.p2.x, w.p2.y),
                new Point2D(w.p3.x, w.p3.y),
                w.id
            );
            (s as any).strokeColor = w.strokeColor ?? (s as any).strokeColor;
            (s as any).fillColor = w.fillColor ?? (s as any).fillColor;
            return s;
        }
    }
}
