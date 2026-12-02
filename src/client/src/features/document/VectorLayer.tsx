import { useLayoutEffect, useRef, type PointerEvent } from "react";
import Konva from "konva/lib/Core";
import { Line } from "konva/lib/shapes/Line";
import { Text } from "konva/lib/shapes/Text";
import { Rect } from "konva/lib/shapes/Rect";
import { Ellipse } from "konva/lib/shapes/Ellipse";
import type { Point, Stroke } from "./learningTypes";
import styles from "./workbench.module.css";

export type Tool = "select" | "pen" | "highlight" | "text" | "erase";
export type DisplayStroke = { stroke: Stroke; mine: boolean };

type Scene = {
  layer: Konva.Layer;
  preview: Konva.Layer;
  width: number;
  height: number;
};

export function VectorLayer({
  width,
  height,
  tool,
  strokes,
  remoteStroke,
  commit,
  erase,
  openText,
  preview,
}: {
  width: number;
  height: number;
  tool: Tool;
  strokes: DisplayStroke[];
  remoteStroke?: { tool: "pen" | "highlight"; points: Point[] };
  commit: (points: Point[], kind: "pen" | "highlight") => void;
  erase: (stroke: Stroke) => void;
  openText: (point: Point) => void;
  preview?: (points: Point[], kind: "pen" | "highlight") => void;
}) {
  const surface = useRef<HTMLDivElement>(null);
  const scene = useRef<Scene>(undefined);
  const gesture = useRef<{
    id: number;
    points: Point[];
    line: Line;
    kind: "pen" | "highlight";
    lastPreview: number;
  }>(undefined);
  const remote = useRef<Line>(undefined);

  useLayoutEffect(() => {
    if (!surface.current) return;
    const stage = new Konva.Stage({
      container: surface.current,
      width,
      height,
      listening: false,
    });
    const layer = new Konva.Layer({ listening: false });
    const transient = new Konva.Layer({ listening: false });
    const density = Math.min(1, Math.sqrt(2_000_000 / (width * height)));
    layer.getCanvas().setPixelRatio(density);
    transient.getCanvas().setPixelRatio(density);
    stage.add(layer, transient);
    scene.current = { layer, preview: transient, width, height };
    return () => {
      gesture.current = undefined;
      remote.current = undefined;
      scene.current = undefined;
      stage.destroy();
    };
  }, [width, height]);

  useLayoutEffect(() => {
    if (!scene.current) return;
    const { layer } = scene.current;
    layer.destroyChildren();
    for (const entry of strokes) renderStroke(scene.current, entry.stroke);
    layer.batchDraw();
  }, [strokes, width, height]);

  useLayoutEffect(() => {
    const layer = scene.current?.preview;
    if (!layer) return;
    remote.current?.destroy();
    remote.current = undefined;
    if (remoteStroke?.points.length) {
      remote.current = new Line({
        ...lineOptions(remoteStroke.tool, width),
        points: remoteStroke.points.flatMap(({ x, y }) => [
          x * width,
          y * height,
        ]),
      });
      layer.add(remote.current);
    }
    layer.batchDraw();
  }, [remoteStroke, width, height]);

  function coordinate(event: PointerEvent<HTMLDivElement>): Point {
    const bounds = event.currentTarget.getBoundingClientRect();
    const unit = (value: number) =>
      Math.round(Math.max(0, Math.min(1, value)) * 10000) / 10000;
    return {
      x: unit((event.clientX - bounds.left) / bounds.width),
      y: unit((event.clientY - bounds.top) / bounds.height),
    };
  }

  function start(event: PointerEvent<HTMLDivElement>) {
    if (
      event.button !== 0 ||
      gesture.current ||
      !scene.current ||
      tool === "select"
    )
      return;
    const point = coordinate(event);
    if (tool === "text") {
      openText(point);
      return;
    }
    if (tool === "erase") {
      const hit = [...strokes]
        .reverse()
        .find((entry) => entry.mine && hitStroke(entry.stroke, point));
      if (hit) erase(hit.stroke);
      return;
    }
    event.currentTarget.setPointerCapture(event.pointerId);
    const { preview: layer } = scene.current;
    const line = new Line(lineOptions(tool, width));
    line.points([
      point.x * width,
      point.y * height,
      point.x * width + 0.01,
      point.y * height,
    ]);
    layer.add(line);
    gesture.current = {
      id: event.pointerId,
      points: [point],
      line,
      kind: tool,
      lastPreview: 0,
    };
  }

  function move(event: PointerEvent<HTMLDivElement>) {
    const active = gesture.current;
    if (!active || active.id !== event.pointerId || active.points.length >= 350)
      return;
    const point = coordinate(event);
    const previous = active.points.at(-1)!;
    if (Math.hypot(point.x - previous.x, point.y - previous.y) < 0.001) return;
    active.points.push(point);
    active.line.points(
      active.points.flatMap(({ x, y }) => [x * width, y * height]),
    );
    if (preview && performance.now() - active.lastPreview >= 50) {
      active.lastPreview = performance.now();
      preview(active.points.slice(-80), active.kind);
    }
  }

  function finish(event: PointerEvent<HTMLDivElement>, canceled = false) {
    const active = gesture.current;
    if (!active || active.id !== event.pointerId) return;
    gesture.current = undefined;
    active.line.destroy();
    active.line.getLayer()?.batchDraw();
    preview?.([], active.kind);
    if (!canceled) commit(active.points, active.kind);
  }

  return (
    <div
      ref={surface}
      className={styles.vectors}
      data-tool={tool}
      data-peer-preview={!!remoteStroke?.points.length}
      aria-label="Nét vẽ trên trang"
      onPointerDown={start}
      onPointerMove={move}
      onPointerUp={(event) => finish(event)}
      onPointerCancel={(event) => finish(event, true)}
      onLostPointerCapture={(event) => finish(event, true)}
    />
  );
}

export function lineStyle(kind: "pen" | "highlight") {
  return kind === "pen"
    ? { color: "#234399", width: 0.004, opacity: 1 }
    : { color: "#efae10", width: 0.021, opacity: 0.35 };
}

function lineOptions(kind: "pen" | "highlight", width: number) {
  const { color, width: ratio, opacity } = lineStyle(kind);
  return {
    stroke: color,
    strokeWidth: ratio * width,
    opacity,
    lineCap: "round",
    lineJoin: "round",
    perfectDrawEnabled: false,
  } as const;
}

function renderStroke({ width, height, layer }: Scene, stroke: Stroke) {
  const style = {
    stroke: stroke.style.color,
    opacity: stroke.style.opacity,
    strokeWidth: stroke.style.width * width,
    perfectDrawEnabled: false,
  };
  if ("points" in stroke) {
    const points = stroke.points.flatMap(({ x, y }) => [x * width, y * height]);
    if (points.length === 2) points.push(points[0] + 0.01, points[1]);
    layer.add(
      new Line({ ...style, points, lineCap: "round", lineJoin: "round" }),
    );
    return;
  }
  const box = {
    x: stroke.region.x * width,
    y: stroke.region.y * height,
    width: stroke.region.width * width,
    height: stroke.region.height * height,
  };
  switch (stroke.kind) {
    case "text":
      layer.add(
        new Text({
          ...box,
          fill: stroke.style.color,
          opacity: stroke.style.opacity,
          text: stroke.text,
          fontSize: Math.max(11, width * 0.025),
          fontFamily: "system-ui",
          wrap: "word",
        }),
      );
      break;
    case "rectangle":
      layer.add(new Rect({ ...style, ...box }));
      break;
    case "ellipse":
      layer.add(
        new Ellipse({
          ...style,
          x: box.x + box.width / 2,
          y: box.y + box.height / 2,
          radiusX: box.width / 2,
          radiusY: box.height / 2,
        }),
      );
      break;
    case "line":
      layer.add(
        new Line({
          ...style,
          points: [box.x, box.y, box.x + box.width, box.y + box.height],
        }),
      );
      break;
  }
}

function hitStroke(stroke: Stroke, point: Point) {
  if ("region" in stroke) {
    const { x, y, width, height } = stroke.region;
    return (
      point.x >= x &&
      point.y >= y &&
      point.x <= x + width &&
      point.y <= y + height
    );
  }
  return stroke.points.some((from, index) => {
    const to = stroke.points[index + 1] ?? from;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const length = dx * dx + dy * dy;
    const t = length
      ? Math.max(
          0,
          Math.min(
            1,
            ((point.x - from.x) * dx + (point.y - from.y) * dy) / length,
          ),
        )
      : 0;
    return (
      Math.hypot(point.x - from.x - t * dx, point.y - from.y - t * dy) <=
      stroke.style.width / 2 + 0.012
    );
  });
}
