import { ControlIcon } from "../classroom/ControlIcon";
import styles from "./reader.module.css";

export function DocumentZoom({
  zoom,
  setZoom,
  text,
}: {
  zoom: number;
  setZoom: (zoom: number) => void;
  text: {
    zoomOut: string;
    zoomIn: string;
    zoom: string;
    fit: string;
    fitWidth: string;
  };
}) {
  const zoomSteps = [0.5, 1, 0, 1.5, 2];
  const zoomStep = zoomSteps.indexOf(zoom);

  return (
    <div className={styles.navigation}>
      <button
        type="button"
        aria-label={text.zoomOut}
        title={text.zoomOut}
        disabled={zoomStep < 1}
        onClick={() => setZoom(zoomSteps[zoomStep - 1])}
      >
        <ControlIcon name="minus" />
      </button>
      <select
        aria-label={text.zoom}
        value={zoom}
        onChange={(event) => setZoom(Number(event.target.value))}
      >
        <option value={0.5}>50%</option>
        <option value={1}>{text.fit}</option>
        <option value={0}>{text.fitWidth}</option>
        <option value={1.5}>150%</option>
        <option value={2}>200%</option>
      </select>
      <button
        type="button"
        aria-label={text.zoomIn}
        title={text.zoomIn}
        disabled={zoomStep === zoomSteps.length - 1}
        onClick={() => setZoom(zoomSteps[zoomStep + 1])}
      >
        <ControlIcon name="plus" />
      </button>
    </div>
  );
}
