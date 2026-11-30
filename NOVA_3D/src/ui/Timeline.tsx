import React from 'react';
import type { Manager } from '../core/manager';
import { Btn } from './common';
import { isMorphProperty, parseTarget } from '../animation/anim';

export function Timeline({ m }: { m: Manager }): React.ReactElement {
  const data = m.anim;
  const clip = data.currentClip();
  const pxPerSec = 90;
  const width = Math.max(600, data.duration * pxPerSec);

  const trackRef = React.useRef<HTMLDivElement>(null);
  const draggingKey = React.useRef<{ ch: string; prop: string; idx: number } | null>(null);

  const timeFromEvent = (e: React.PointerEvent): number => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect) return 0;
    const t = ((e.clientX - rect.left) / rect.width) * data.duration;
    return Math.max(0, Math.min(data.duration, t));
  };

  const onTrackDown = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).dataset.key) return;
    data.setTime(timeFromEvent(e));
  };

  const onKeyDown = (e: React.PointerEvent, chId: string, prop: string, idx: number) => {
    e.stopPropagation();
    draggingKey.current = { ch: chId, prop, idx };
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    data.setTime(timeFromEvent(e));
  };

  const onKeyMove = (e: React.PointerEvent) => {
    const d = draggingKey.current;
    if (!d) return;
    data.moveKey(d.ch, d.prop, d.idx, timeFromEvent(e));
  };

  const onKeyUp = () => { draggingKey.current = null; };

  const onKeyContext = (e: React.MouseEvent, chId: string, prop: string, idx: number) => {
    e.preventDefault();
    m.anim.deleteKey(chId, prop, idx);
  };

  return (
    <div className="n-timeline">
      <div className="n-timeline-controls">
        <Btn onClick={() => m.anim.play()} primary title="Lire l'animation">▶</Btn>
        <Btn onClick={() => m.anim.pause()} title="Mettre en pause">⏸</Btn>
        <Btn onClick={() => m.anim.stop()} title="Recommencer">⏹</Btn>
        <span className="n-timeline-time">{data.time.toFixed(2)}s / {data.duration.toFixed(2)}s</span>
        <label className="n-timeline-duration" title="Durée totale de l'animation">
          Durée
          <input
            type="number" min={0.2} step={0.1} value={data.duration}
            onChange={(e) => m.anim.setDuration(parseFloat(e.target.value) || 3)}
          />
          s
        </label>
        <Btn onClick={() => m.anim.addKeyOnSelection()} title="Enregistre la pose actuelle de l'os ou de l'objet sélectionné">＋ Clé</Btn>
        <Btn onClick={() => m.anim.addKeysOnAllBones()} title="Enregistre la pose de tous les os">＋ Pose complète</Btn>
        <Btn onClick={() => m.anim.deleteKeysAtTime()} title="Supprime les clés à l'instant actuel">－ Clés</Btn>
      </div>
      {!clip || clip.channels.length === 0 ? (
        <div className="n-timeline-empty">
          Aucune animation. Déplacez un os puis cliquez sur <b>＋ Clé</b>, ou utilisez une animation prédéfinie.
        </div>
      ) : (
        <div className="n-timeline-scroll">
          <div
            className="n-timeline-track"
            ref={trackRef}
            style={{ width }}
            onPointerDown={onTrackDown}
          >
            <div className="n-timeline-ruler">
              {Array.from({ length: Math.floor(data.duration * 2) + 1 }).map((_, i) => (
                <div key={i} className="n-tick" style={{ left: (i * 0.5 / data.duration) * 100 + '%' }}>
                  {(i * 0.5).toFixed(1)}
                </div>
              ))}
            </div>
            {clip.channels.map((ch) => {
              const target = parseTarget(ch.boneId);
              let label = ch.boneId;
              if (target.kind === 'bone') label = m.rig.boneLabelOf(target.id);
              else {
                const obj = m.objects.find((o) => o.id === target.id);
                label = obj ? obj.name : ch.boneId;
              }
              const propName = isMorphProperty(ch.property)
                ? `expression ${ch.property.slice(6)}`
                : ch.property === 'rotation' ? 'rotation' : 'position';
              return (
                <div key={`${ch.boneId}-${ch.property}`} className="n-timeline-row" title={`${label} — ${propName}. Clic droit sur une clé pour la supprimer.`}>
                  <span className="n-row-label">{label} · {propName}</span>
                  <div className="n-row-lane">
                    {ch.keys.map((k, i) => (
                      <div
                        key={i}
                        data-key="1"
                        className="n-key"
                        style={{ left: `${(k.t / data.duration) * 100}%` }}
                        onPointerDown={(e) => onKeyDown(e, ch.boneId, ch.property, i)}
                        onPointerMove={onKeyMove}
                        onPointerUp={onKeyUp}
                        onContextMenu={(e) => onKeyContext(e, ch.boneId, ch.property, i)}
                        title={`${k.t.toFixed(2)}s — glisser pour déplacer, clic droit pour supprimer`}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
            <div
              className="n-playhead"
              style={{ left: `${(data.time / Math.max(data.duration, 0.001)) * 100}%` }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
