import type { Point2D } from "./geometry.js";

export type CanvasEvent =
    | { type: "add"; shape: Shape }
    | { type: "remove"; shapeId: number }
    | { type: "select"; shapeIds: number[] }
    | { type: "clearSelection" }
    | { type: "fillColor"; shapeIds: number[]; color: string }
    | { type: "strokeColor"; shapeIds: number[]; color: string }
    | { type: "zOrder"; shapeIds: number[]; direction: "front" | "back" }
    | {
        type: "move";
        shapes: Shape[];
        origins: Point2D[];
        destinations: Point2D[];
        strokeColors: string[];
        fillColors: string[];
    };

export interface ShapeFactory {
    label: string;
    handleMouseDown(x: number, y: number, altKey?: boolean, ctrlKey?: boolean): void;
    handleMouseUp(x: number, y: number): void;
    handleMouseMove(x: number, y: number): void;
}

export interface Shape {
    readonly id: number;
    fillColor: string;
    strokeColor: string;
    draw(ctx: CanvasRenderingContext2D, selected: boolean): void;
    contains(x: number, y: number): boolean;
    clone(): this;
}

export interface ShapeManager {
    addShape(shape: Shape, redraw?: boolean, opts?: { source?: "local" | "remote" | "replay" }): this;
    removeShape(shape: Shape, redraw?: boolean, opts?: { source?: "local" | "remote" | "replay" }): this;
    removeShapeWithId(id: number, redraw?: boolean, opts?: { source?: "local" | "remote" | "replay" }): this;
    getAllShapes(): Shape[];
    clearSelection(): void;
    setSelectedShape(shape: Shape): void;
    addToSelection(shape: Shape): void;
}
