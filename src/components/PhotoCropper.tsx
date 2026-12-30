"use client";

import { useEffect, useRef, useState } from "react";
import { Film, ZoomIn } from "lucide-react";

type Size = { w: number; h: number };

/** Turns a photo, screenshot or video into a square cover: drag to move, slide to zoom, and for a video pick the moment. */
export default function PhotoCropper({ file, onDone, onCancel }: { file: Blob; onDone: (photo: Blob) => void; onCancel: () => void }) {
  const isVideo = file.type.startsWith("video/");
  const box = useRef<HTMLDivElement>(null);
  const media = useRef<HTMLImageElement & HTMLVideoElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [size, setSize] = useState<Size | null>(null);
  const [side, setSide] = useState(320);
  const [zoom, setZoom] = useState(1);
  const [center, setCenter] = useState({ x: 0.5, y: 0.5 });
  const [length, setLength] = useState(0);
  const [moment, setMoment] = useState(0);
  const [bad, setBad] = useState(false);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);

  useEffect(() => {
    const u = URL.createObjectURL(file);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [file]);

  useEffect(() => {
    const measure = () => box.current && setSide(box.current.clientWidth);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  // The square always stays filled.
  const scale = size ? (side / Math.min(size.w, size.h)) * zoom : 1;
  const clamp = (x: number, y: number) => {
    if (!size) return { x, y };
    const hx = side / scale / 2 / size.w;
    const hy = side / scale / 2 / size.h;
    return { x: Math.min(1 - hx, Math.max(hx, x)), y: Math.min(1 - hy, Math.max(hy, y)) };
  };
  const at = clamp(center.x, center.y);

  function use() {
    const el = media.current;
    if (!el || !size) return;
    const part = side / scale;
    const out = Math.max(1, Math.round(Math.min(1200, part)));
    const canvas = document.createElement("canvas");
    canvas.width = out;
    canvas.height = out;
    const ctx = canvas.getContext("2d");
    if (!ctx) return setBad(true);
    try {
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, out, out);
      ctx.drawImage(el, at.x * size.w - part / 2, at.y * size.h - part / 2, part, part, 0, 0, out, out);
      canvas.toBlob((b) => (b ? onDone(b) : setBad(true)), "image/jpeg", 0.86);
    } catch {
      setBad(true);
    }
  }

  const style: React.CSSProperties = size
    ? { position: "absolute", maxWidth: "none", width: size.w * scale, height: size.h * scale, left: side / 2 - at.x * size.w * scale, top: side / 2 - at.y * size.h * scale }
    : { position: "absolute", opacity: 0 };

  return (
    <div role="dialog" aria-modal="true" aria-label="Choose the cover" className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-bg" style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}>
      <div className="mx-auto flex w-full max-w-[460px] flex-1 flex-col gap-4 px-5 pb-5">
        <header className="flex items-center justify-between pt-3.5">
          <button type="button" onClick={onCancel} className="btn-ghost h-11 px-3.5 text-[15px]">
            Cancel
          </button>
          <h1 className="d m-0 text-[19px] font-extrabold">Cover photo</h1>
          <span className="w-[76px]" />
        </header>
        <div
          ref={box}
          className="relative aspect-square w-full cursor-move touch-none select-none overflow-hidden rounded-[22px] bg-soft"
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d || d.id !== e.pointerId || !size) return;
            setCenter(clamp(at.x - (e.clientX - d.x) / (size.w * scale), at.y - (e.clientY - d.y) / (size.h * scale)));
            drag.current = { id: d.id, x: e.clientX, y: e.clientY };
          }}
          onPointerUp={() => (drag.current = null)}
          onPointerCancel={() => (drag.current = null)}
        >
          {url && isVideo && (
            <video
              ref={media}
              src={url}
              muted
              playsInline
              preload="auto"
              style={style}
              onLoadedMetadata={(e) => {
                const v = e.currentTarget;
                setSize({ w: v.videoWidth, h: v.videoHeight });
                setLength(Number.isFinite(v.duration) ? v.duration : 0);
                // iPhones only draw a frame once the video has started.
                v.play()
                  .then(() => v.pause())
                  .catch(() => undefined);
              }}
              onError={() => setBad(true)}
            />
          )}
          {url && !isVideo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img ref={media} src={url} alt="" draggable={false} style={style} onLoad={(e) => setSize({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })} onError={() => setBad(true)} />
          )}
        </div>
        {bad ? (
          <p role="alert" className="m-0 rounded-2xl bg-warn-tint px-4 py-3 text-sm font-semibold text-warn-ink">
            That file couldn’t be opened. Try a screenshot instead.
          </p>
        ) : (
          <>
            {isVideo && length > 0 && (
              <label className="flex items-center gap-3">
                <Film size={20} className="flex-none text-primary" aria-hidden />
                <span className="sr-only">Moment in the video</span>
                <input
                  type="range"
                  min={0}
                  max={length}
                  step={0.05}
                  value={moment}
                  onChange={(e) => {
                    const t = Number(e.target.value);
                    setMoment(t);
                    if (media.current) media.current.currentTime = t;
                  }}
                  className="h-11 w-full accent-primary"
                />
              </label>
            )}
            <label className="flex items-center gap-3">
              <ZoomIn size={20} className="flex-none text-primary" aria-hidden />
              <span className="sr-only">Zoom</span>
              <input type="range" min={1} max={4} step={0.01} value={zoom} onChange={(e) => setZoom(Number(e.target.value))} className="h-11 w-full accent-primary" />
            </label>
            <p className="m-0 text-center text-sm text-muted">{isVideo ? "Slide to the best moment, then drag to center the dish." : "Drag to center the dish. Zoom in to leave out words or buttons."}</p>
          </>
        )}
        <button type="button" onClick={use} disabled={!size || bad} className="btn-primary mt-auto h-[54px] w-full rounded-[18px] text-base disabled:opacity-50">
          Use this photo
        </button>
      </div>
    </div>
  );
}
