import { ToolArea } from "./tool_area.js";
import { EventLog } from "./ui.js";
import { Canvas } from "./canvas.js";
import { LineFactory } from "./factories/line_factory.js";
import { CircleFactory } from "./factories/circle_factory.js";
import { RectangleFactory } from "./factories/rectangle_factory.js";
import { TriangleFactory } from "./factories/triangle_factory.js";
import { SelectionFactory } from "./factories/selection_factory.js";
import type { ShapeManager } from "./types.js";
import { shapeFromWire, WireShape } from "./wire.js";
import { colorMap } from "./consts.js";

let currentToolArea: ToolArea | null = null;
let currentCanvas: Canvas | null = null;
let pendingWriteFlag: boolean | null = null; // if toggle called before init

export function getCurrentCanvas() {
    return currentCanvas;
}

export function init(
    canvasId: string,
    sendAddShape: (shape: WireShape) => void,
    sendDeleteShape: (id: number) => void
) {
    const timelineContainer = document.getElementById("eventStream");
    if (!timelineContainer) throw new Error("Timeline container not found");

    const canvasDomElm = document.getElementById("drawArea") as HTMLCanvasElement | null;
    if (!canvasDomElm) throw new Error("Canvas element #drawArea not found");

    const menu = document.getElementsByClassName("tools");
    if (!menu[0]) throw new Error("Tools element not found");

    let canvas: Canvas;
    const sm: ShapeManager = {
        addShape(s, rd) { return canvas.addShape(s, rd, {source: "local"}); },
        removeShape(s, rd) { return canvas.removeShape(s, rd, {source: "local"}); },
        removeShapeWithId(id, rd) { return canvas.removeShapeWithId(id, rd, {source: "local"}); },
        getAllShapes() { return canvas.getAllShapes(); },
        clearSelection() { return canvas.clearSelection(); },
        setSelectedShape(s) { return canvas.setSelectedShape(s); },
        addToSelection(s) { return canvas.addToSelection(s); },
    };

    const shapesSelector = [
        new LineFactory(sm),
        new CircleFactory(sm),
        new RectangleFactory(sm),
        new TriangleFactory(sm),
    ];

    const toolArea = new ToolArea(shapesSelector, menu[0]);
    const eventLog = new EventLog(sendAddShape, sendDeleteShape); // logs & WS
    canvas = new Canvas(canvasDomElm, toolArea, eventLog, timelineContainer);
    canvas.draw();

    // add Selection after Canvas exists
    toolArea.addTool(new SelectionFactory(canvas));

    // expose live refs
    currentToolArea = toolArea;
    currentCanvas = canvas;

    // apply any pending toggle that came before init
    if (pendingWriteFlag !== null) {
        setDrawingEnabled(pendingWriteFlag);
        pendingWriteFlag = null;
    }
    // context menu listener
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

export function setDrawingEnabled(enabled: boolean) {
    if (currentToolArea) currentToolArea.setDrawingEnabled(enabled);
    if (currentCanvas) {
        currentCanvas.setLocalDrawingEnabled(enabled);
    } else if (!currentToolArea) {
        // if init hasn't happened yet, remember to apply later
        pendingWriteFlag = enabled;
    }
}

export function applyRemoteAdd(w: WireShape) {
    if (!currentCanvas) return;
    const already = currentCanvas.getAllShapes().some(s => s.id === w.id);
    if (already) currentCanvas.removeShapeWithId(w.id, true, { source: "remote" });
    const s = shapeFromWire(w);
    currentCanvas.addShape(s, true, { source: "remote" });
    currentCanvas.eventLog?.log({ type: "add", shape: s.clone() }, { broadcast: false });
    currentCanvas.renderEventUI?.();
}

export function applyRemoteDelete(shapeId: number) {
    if (!currentCanvas) return;
    currentCanvas.removeShapeWithId(shapeId, true, { source: "remote" });
    currentCanvas.eventLog?.log({ type: "remove", shapeId }, { broadcast: false });
    currentCanvas.renderEventUI?.();
}
