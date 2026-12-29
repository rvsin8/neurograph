'use client';

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { POPULATIONS } from '../sim/cells.ts';
import { useLab, type Selection } from '../state/store.ts';
import { layout } from './camera.ts';
import { Icon, IconButton } from './controls.tsx';

interface Entry {
  label: string;
  detail: string;
  sign: 1 | -1;
  text: string;
  selection: Selection;
}

function keywords(pop: number) {
  const p = POPULATIONS[pop];
  return `${p.name} ${p.short} ${p.key} ${p.sign > 0 ? 'excitatory' : 'inhibitory'} layer ${p.layer.slice(1)}`.toLowerCase();
}

/** Search the full circuit. Focus stays on the edit field during arrow navigation. */
export function Finder({ onClose }: { onClose: () => void }) {
  const circuit = useLab((s) => s.assets?.circuit);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const list = useId();
  const input = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const results = useRef<HTMLUListElement>(null);

  const entries = useMemo<Entry[]>(() => {
    if (!circuit) return [];
    const pops: Entry[] = POPULATIONS.map((p, pop) => ({
      label: `${p.name} cells`,
      detail: `${p.count} cells`,
      sign: p.sign,
      text: keywords(pop) + ' population',
      selection: { kind: 'population', pop },
    }));
    const cells: Entry[] = circuit.cells.map((c) => ({
      label: c.label,
      detail: POPULATIONS[c.pop].name,
      sign: c.sign,
      text: `${c.label.toLowerCase()} ${keywords(c.pop)}`,
      selection: { kind: 'cell', id: c.id },
    }));
    return [...pops, ...cells];
  }, [circuit]);

  const found = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries;
    // Keep layer numbers attached, so e.g. L4PV-05 cannot match “layer 5”.
    const words = q.replace(/\blayer\s+(?=\d)/g, 'l').split(/\s+/);
    return entries.filter((e) => words.every((w) => e.text.includes(w)))
      .sort((a, b) => Number(b.label.toLowerCase().startsWith(q)) - Number(a.label.toLowerCase().startsWith(q)));
  }, [entries, query]);
  const at = Math.min(active, Math.max(0, found.length - 1));

  useEffect(() => {
    const modal = dialog.current!;
    const before = document.activeElement as HTMLElement | null;
    const viewport = window.visualViewport;
    const measure = () => {
      if (!viewport) return;
      modal.style.setProperty('--finder-height', `${viewport.height}px`);
      modal.style.setProperty('--finder-top', `${viewport.offsetTop}px`);
    };
    measure();
    viewport?.addEventListener('resize', measure);
    viewport?.addEventListener('scroll', measure);
    modal.showModal();
    input.current?.focus({ preventScroll: true });
    return () => {
      viewport?.removeEventListener('resize', measure);
      viewport?.removeEventListener('scroll', measure);
      modal.close();
      before?.focus?.({ preventScroll: true });
    };
  }, []);

  function search(value: string) {
    setQuery(value);
    setActive(0);
    results.current?.scrollTo(0, 0);
  }

  function choose(entry: Entry | undefined) {
    if (!entry) return;
    layout.frame = true;
    useLab.getState().select(entry.selection);
    onClose();
  }

  function keys(e: KeyboardEvent) {
    if (e.nativeEvent.isComposing) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      choose(found[at]);
    } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      const next = Math.max(0, Math.min(at + (e.key === 'ArrowDown' ? 1 : -1), found.length - 1));
      setActive(next);
      results.current?.children[next]?.scrollIntoView({ block: 'nearest' });
    }
  }

  return (
    <dialog ref={dialog} className="cell-finder" aria-label="Find a cell or population"
      onCancel={onClose} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="cf-body">
        <header>
          <h2>Find a cell or population</h2>
          <IconButton label="Close cell finder" onClick={onClose}><Icon name="close" /></IconButton>
        </header>
        <div className="cf-search">
          <Icon name="search" />
          <input
            ref={input}
            type="text"
            role="combobox"
            aria-autocomplete="list"
            aria-expanded="true"
            aria-controls={list}
            aria-activedescendant={found.length ? `${list}-${at}` : undefined}
            aria-label="Cell identifier, layer or type"
            placeholder="Try L5E-09, basket or layer 4"
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            enterKeyHint="go"
            value={query}
            onChange={e => search(e.target.value)}
            onKeyDown={keys}
          />
          {query && <button type="button" onClick={() => { search(''); input.current?.focus(); }}>Clear</button>}
        </div>
        <ul ref={results} id={list} role="listbox" aria-label="Matches">
          {found.map((e, i) => (
            <li key={e.label} id={`${list}-${i}`} role="option" aria-selected={i === at}
              onPointerMove={event => { if (event.pointerType === 'mouse') setActive(i); }}
              onClick={() => choose(e)}>
              <span className="cf-sign" data-sign={e.sign} aria-hidden="true">{e.sign > 0 ? '+' : '−'}</span>
              <span>{e.label}<span className="visually-hidden">{e.sign > 0 ? ', excitatory' : ', inhibitory'}</span></span>
              <span className="cf-detail">{e.detail}</span>
            </li>
          ))}
        </ul>
        {!found.length && <p className="cf-empty">No cell matches. Try a shorter name or an identifier such as L4E-07.</p>}
        <footer>
          <span role="status">{found.length} {found.length === 1 ? 'match' : 'matches'}</span>
          <span className="cf-hints"><kbd>↑</kbd><kbd>↓</kbd> Move <kbd>Enter</kbd> Inspect <kbd>Esc</kbd> Close</span>
          <span className="cf-touch">Tap a match to inspect</span>
        </footer>
      </div>
    </dialog>
  );
}
