'use client';

import dynamic from 'next/dynamic';
import { Component, useCallback, useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { STAGES } from '../render/geometry/assets.ts';
import { deviceQuality } from '../render/quality.ts';
import type { Insets } from '../render/view.ts';
import { viewport } from '../render/viewport.ts';
import type { BuildMessage, BuildRequest } from '../render/worker.ts';
import { startClock } from '../state/clock.ts';
import { decodeSetup } from '../state/share.ts';
import { useLab, type Panel, type Selection } from '../state/store.ts';
import { frameSelection, layout, revealSelection } from './camera.ts';
import { Button, PanelHeader } from './controls.tsx';
import { DisplayPanel } from './DisplayPanel.tsx';
import { Dock } from './Dock.tsx';
import { ExperimentPanel, SetupToggle } from './Experiment.tsx';
import { Finder } from './Finder.tsx';
import { CircuitMark } from './Instrument.tsx';
import { Identity, Menu } from './Header.tsx';
import { Inspector } from './Inspector.tsx';
import { KeyPanel } from './KeyPanel.tsx';
import { ModelPanel } from './ModelPanel.tsx';
import { SceneLabels } from './SceneLabels.tsx';
import { SimulationPanel } from './SimulationPanel.tsx';
import { TabBar } from './TabBar.tsx';
import { useKeyboard } from './keyboard.ts';
import { COMPACT, NARROW, STILL, useMedia } from './media.ts';

const World = dynamic(() => import('../render/World.tsx'), { ssr: false });

/**
 * `unsupported` and `broken` mean there will be no 3D view: the browser lacks
 * what it needs, or it failed to start. `lost` means the driver took the context away.
 */
type SceneState = 'drawing' | 'visible' | 'unsupported' | 'lost' | 'broken';

const never = (): (() => void) => () => {};

export function Lab() {
  const compact = useMedia(COMPACT);
  const narrow = useMedia(NARROW);
  const still = useMedia(STILL);
  // Known only in the browser, and fixed for the life of the page.
  const device = useSyncExternalStore(never, deviceQuality, () => null);
  const quality = device?.quality;
  const [progress, setScene] = useState<SceneState>('drawing');
  const scene: SceneState = device && !device.supported ? 'unsupported' : progress;
  const [attempt, setAttempt] = useState(0);
  const [finding, setFinding] = useState(false);
  const status = useLab((s) => s.status);
  const seed = useLab((s) => s.circuitSeed);
  const panel = useLab((s) => s.panel);
  // Two side panels would leave no room for the scene on a small window.
  const setup = useLab((s) => s.setup) && !(narrow && !compact && panel !== 'none');

  // One-time start-up: read the link and start the clock.
  useEffect(() => {
    useLab.setState((s) => decodeSetup(new URLSearchParams(location.search), s));
    if (matchMedia(COMPACT).matches) useLab.getState().setSetup(false);
    (window as unknown as { neurograph: unknown }).neurograph = { store: useLab, viewport };
    return startClock();
  }, []);

  // Grow the circuit off the main thread.
  useEffect(() => {
    if (!quality) return;
    const worker = new Worker(new URL('../render/worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data }: MessageEvent<BuildMessage>) => {
      if ('stage' in data) useLab.setState({ stage: data.stage });
      else {
        useLab.getState().receive(data.assets);
        worker.terminate();
      }
    };
    worker.onerror = (e) => useLab.getState().fail(e.message || 'The circuit could not be built.');
    const request: BuildRequest = { seed, detail: quality.detail };
    worker.postMessage(request);
    return () => worker.terminate();
  }, [seed, quality]);

  // Start the experiment once there is something to look at.
  const begin = useCallback(() => {
    document.body.dataset.ready = 'true';
    if (!still) useLab.getState().run();
  }, [still]);
  const noScene = scene === 'unsupported' || scene === 'broken';
  useEffect(() => {
    if (status === 'ready' && noScene) begin();
  }, [status, noScene, begin]);

  useKeyboard(() => setFinding(true));
  const { insets, dock, left, right } = useInsets(compact, panel, setup);
  useFollowSelection(insets);
  const sheet = compact ? (panel !== 'none' ? 'side' : setup ? 'setup' : 'none') : 'none';

  return (
    <main className="lab" data-compact={compact || undefined} data-side={panel !== 'none' || undefined} data-setup={setup || undefined} data-sheet={sheet}>
      {quality && !noScene && scene !== 'lost' && (
        <Boundary key={attempt} onError={() => setScene('broken')}>
          <div className="stage" data-visible={scene === 'visible' || undefined} role="group" aria-label="3D view of the circuit. Drag to orbit, scroll to zoom, click a cell to inspect it.">
            <World
              insets={insets}
              quality={quality}
              still={still}
              onReady={() => {
                setScene('visible');
                begin();
              }}
              onLost={() => setScene('lost')}
            />
          </div>
        </Boundary>
      )}
      <div className="scrim scrim-top" aria-hidden="true" />
      <div className="scrim scrim-left" aria-hidden="true" />
      <div className="scrim scrim-right" aria-hidden="true" />
      <div className="scrim scrim-bottom" aria-hidden="true" />
      {scene === 'visible' && <SceneLabels />}

      <SceneMessage
        state={scene}
        onRetry={() => {
          setAttempt((n) => n + 1);
          setScene('drawing');
        }}
      />

      <Identity />
      <Menu onFind={() => setFinding(true)} />

      <section className="setup" ref={left} aria-label="Experiment" hidden={compact && sheet !== 'setup'}>
        {!compact && <SetupToggle open={setup} />}
        {setup && (
          <div className="scroller">
            <ExperimentPanel tabs={compact} />
          </div>
        )}
      </section>

      <aside className="side" id="side-panel" ref={right} hidden={panel === 'none'} aria-label={TITLES[panel]}>
        <div className="scroller" key={panel}>
          <Side panel={panel} compact={compact} />
        </div>
      </aside>

      <Notice />
      <div className="bottom" ref={dock}>
        <Dock compact={compact} />
        {compact && <TabBar sheet={sheet} />}
      </div>
      {finding && status === 'ready' && <Finder onClose={() => setFinding(false)} />}
      <Curtain hidden={status === 'ready' && scene !== 'drawing'} />
    </main>
  );
}

const TITLES: Record<Panel, string> = { none: '', inspect: 'Inspector', simulation: 'Simulation', display: 'View', key: 'What the light means', model: 'The model' };

function Side({ panel, compact }: { panel: Panel; compact: boolean }) {
  if (panel === 'none') return null;
  if (panel === 'inspect') return <Inspector />;
  return (
    <>
      <PanelHeader title={TITLES[panel]} onClose={() => useLab.getState().setPanel('none')} />
      {panel === 'simulation' && <SimulationPanel />}
      {panel === 'display' && <DisplayPanel compact={compact} />}
      {panel === 'key' && <KeyPanel />}
      {panel === 'model' && <ModelPanel />}
    </>
  );
}

/** Measures what the interface covers, so the scene can be centred in the rest. */
function useInsets(compact: boolean, panel: Panel, setup: boolean) {
  const [insets, setInsets] = useState<Insets>({ top: 72, right: 0, bottom: 210, left: 0 });
  const dock = useRef<HTMLDivElement>(null);
  const left = useRef<HTMLElement>(null);
  const right = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    const measure = (): void => {
      const bottom = dock.current?.offsetHeight ?? 0;
      const l = setup ? (left.current?.getBoundingClientRect() ?? null) : null;
      const r = panel !== 'none' ? (right.current?.getBoundingClientRect() ?? null) : null;
      const open = l ?? r;
      // Sheets rise from the bottom, or sit at the side on a phone held sideways.
      const beside = open !== null && open.width < innerWidth * 0.7;
      const sheet = open && !beside ? open.height : 0;
      const next: Insets = compact
        ? { top: innerHeight <= 520 ? 12 : sheet ? 66 : 92, right: beside ? open.width : 0, bottom: bottom + sheet, left: 0 }
        : { top: 72, right: r ? innerWidth - r.left + 8 : 0, bottom, left: l ? l.right + 8 : 0 };
      setInsets((now) => (now.top === next.top && now.right === next.right && now.bottom === next.bottom && now.left === next.left ? now : next));
    };
    measure();
    const seen = new ResizeObserver(measure);
    for (const el of [dock.current, left.current, right.current]) if (el) seen.observe(el);
    addEventListener('resize', measure);
    return () => {
      seen.disconnect();
      removeEventListener('resize', measure);
    };
  }, [compact, panel, setup]);
  useLayoutEffect(() => {
    layout.insets = insets;
    layout.compact = compact;
  }, [insets, compact]);
  return { insets, dock, left, right };
}

/** Once the inspector has opened, make sure it does not hide what it describes. */
function useFollowSelection(insets: Insets): void {
  const selection = useLab((s) => s.selection);
  const asked = useRef<{ for: Selection | null; at: number }>({ for: null, at: 0 });
  useEffect(() => {
    const a = asked.current;
    if (a.for !== selection) asked.current = { for: selection, at: performance.now() };
    // The panel takes a moment to be measured. Later layout changes are the
    // viewer's own business and must not move the camera.
    if (!selection || performance.now() - asked.current.at > 400) return;
    if (layout.frame) frameSelection();
    else revealSelection();
    const settled = setTimeout(() => {
      layout.frame = false;
    }, 400);
    return () => clearTimeout(settled);
  }, [selection, insets]);
}

function Notice() {
  const notice = useLab((s) => s.notice);
  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => useLab.getState().setNotice(null), 7000);
    return () => clearTimeout(t);
  }, [notice]);
  return (
    <p className="notice" role="status" data-shown={notice !== null || undefined}>
      {notice}
    </p>
  );
}

function SceneMessage({ state, onRetry }: { state: SceneState; onRetry: () => void }) {
  if (state !== 'unsupported' && state !== 'lost' && state !== 'broken') return null;
  return (
    <div className="scene-message" role="alert">
      <p>
        {state === 'lost'
          ? 'The graphics driver dropped the 3D view. The simulation and its recording are intact.'
          : 'This browser cannot draw the 3D view, which needs WebGL 2 with half-float rendering. The simulation, plots and experiments below still work.'}
      </p>
      {state !== 'unsupported' && <Button onClick={onRetry}>Reload the 3D view</Button>}
    </div>
  );
}

/** Covers the scene until its first frame is drawn. */
function Curtain({ hidden }: { hidden: boolean }) {
  const status = useLab((s) => s.status);
  const stage = useLab((s) => s.stage);
  const error = useLab((s) => s.error);
  return (
    <div className="curtain" data-hidden={hidden || undefined} aria-hidden={hidden}>
      {status === 'failed' ? (
        <div role="alert">
          <p>The circuit could not be built.</p>
          <p className="note">{error}</p>
          <Button onClick={() => location.reload()}>Try again</Button>
        </div>
      ) : (
        <div role="status">
          <CircuitMark />
          <p>{status === 'ready' ? 'Lighting the scene' : STAGES[stage]}</p>
          <span className="curtain-bar" style={{ transform: `scaleX(${status === 'ready' ? 1 : (stage + 1) / (STAGES.length + 1)})` }} />
        </div>
      )}
    </div>
  );
}

class Boundary extends Component<{ children: ReactNode; onError: () => void }, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }
  override componentDidCatch(): void {
    this.props.onError();
  }
  override render(): ReactNode {
    return this.state.failed ? null : this.props.children;
  }
}
