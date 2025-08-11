import { ToolArea } from "./tool_area.js";
import { EventLog } from "./ui.js";
import { Canvas } from "./canvas.js";
import { LineFactory } from "./factories/line_factory.js";
import { CircleFactory } from "./factories/circle_factory.js";
import { RectangleFactory } from "./factories/rectangle_factory.js";
import { TriangleFactory } from "./factories/triangle_factory.js";
import { SelectionFactory } from "./factories/selection_factory.js";
import type { ShapeManager } from "./types.js";

export function init(canvasId?: string) {
  const timelineContainer = document.getElementById("eventStream");
  if (!timelineContainer) throw new Error("Timeline container not found");

  const canvasDomElm = document.getElementById("drawArea") as HTMLCanvasElement | null;
  if (!canvasDomElm) throw new Error("Canvas element #drawArea not found");

  const menu = document.getElementsByClassName("tools");
  if (!menu[0]) throw new Error("Tools element not found");

  let canvas: Canvas;
  const sm: ShapeManager = {
    addShape(s, rd) { return canvas.addShape(s, rd); },
    removeShape(s, rd) { return canvas.removeShape(s, rd); },
    removeShapeWithId(id, rd) { return canvas.removeShapeWithId(id, rd); },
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
  const eventLog = new EventLog();
  canvas = new Canvas(canvasDomElm, toolArea, eventLog, timelineContainer);
  canvas.draw();

  // add Selection tool after Canvas exists
  toolArea.addTool(new SelectionFactory(canvas));

  // Context menu wiring (same listeners you had)
  const deleteBtn = document.getElementById("deleteSelected");
  const fillSelect = document.getElementById("fillColorSelect") as HTMLSelectElement | null;
  const strokeSelect = document.getElementById("strokeColorSelect") as HTMLSelectElement | null;
  const bringToFrontBtn = document.getElementById("bringToFront");
  const sendToBackBtn = document.getElementById("sendToBack");

  if (!deleteBtn || !fillSelect || !strokeSelect || !bringToFrontBtn || !sendToBackBtn) {
    throw new Error("Missing context menu elements");
  }

  deleteBtn.addEventListener("click", () => { canvas.deleteSelectedShapes(); canvas.hideContextMenu(); });
  fillSelect.addEventListener("change", () => { canvas.setFillColorForSelection(fillSelect.value); canvas.hideContextMenu(); });
  strokeSelect.addEventListener("change", () => { canvas.setStrokeColorForSelection(strokeSelect.value); canvas.hideContextMenu(); });

  document.addEventListener("click", (e) => {
    const contextMenu = document.getElementById("contextMenu");
    if (contextMenu && !contextMenu.contains(e.target as Node)) canvas.hideContextMenu();
  });

  bringToFrontBtn.addEventListener("click", () => { canvas.moveSelectionToFront(); canvas.hideContextMenu(); });
  sendToBackBtn.addEventListener("click", () => { canvas.moveSelectionToBack(); canvas.hideContextMenu(); });
}
