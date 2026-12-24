'use client';

import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { POPULATIONS } from '../sim/cells.ts';
import { useLab, type Selection } from '../state/store.ts';
import { frameSelection } from './camera.ts';
import { Icon } from './controls.tsx';

interface Entry {
  label: string;
  detail: string;
  sign: 1 | -1;
  /** Lower-case text the query is matched against */
  text: string;
  selection: Selection;
}

const SHOWN = 9;

/** Search cells and populations by identifier, layer or type. */
export function Finder({ onClose }: { onClose: () => void }) {
  const circuit = useLab((s) => s.assets?.circuit);
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const list = useId();
  const input = useRef<HTMLInputElement>(null);

  const entries = useMemo<Entry[]>(() => {
    if (!circuit) return [];
    const pops: Entry[] = POPULATIONS.map((p, pop) => ({
      label: `${p.name} cells`,
      detail: `${p.count} cells`,
      sign: p.sign,
      text: `${p.name} ${p.short} ${p.key} ${p.sign > 0 ? 'excitatory' : 'inhibitory'} population layer ${p.layer.slice(1)}`.toLowerCase(),
      selection: { kind: 'population', pop },
    }));
    const cells: Entry[] = circuit.cells.map((c) => {
      const p = POPULATIONS[c.pop];
      return { label: c.label, detail: p.name, sign: c.sign, text: `${c.label} ${p.name} ${p.short}`.toLowerCase(), selection: { kind: 'cell', id: c.id } };
    });
    return [...pops, ...cells];
  }, [circuit]);

  const found = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    const hits = entries.filter((e) => words.every((w) => e.text.includes(w)));
    // An identifier typed from its start should come first.
    const q = query.trim().toLowerCase();
    if (q) hits.sort((a, b) => Number(b.label.toLowerCase().startsWith(q)) - Number(a.label.toLowerCase().startsWith(q)));
    return hits;
  }, [entries, query]);
  const shown = found.slice(0, SHOWN);
  const at = Math.min(active, Math.max(0, shown.length - 1));

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    input.current?.focus();
    return () => before?.focus?.();
  }, []);

  const choose = (e: Entry | undefined): void => {
    if (!e) return;
    useLab.getState().select(e.selection);
    frameSelection();
    onClose();
  };

  const keys = (e: KeyboardEvent): void => {
    if (e.key === 'ArrowDown') setActive(Math.min(at + 1, shown.length - 1));
    else if (e.key === 'ArrowUp') setActive(Math.max(at - 1, 0));
    else if (e.key === 'Enter') choose(shown[at]);
    else if (e.key === 'Escape') onClose();
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  return (
    <div className="finder-layer" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="finder" role="dialog" aria-modal="true" aria-label="Find a cell or population">
        <div className="finder-field">
          <Icon name="search" />
          <input
            ref={input}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls={list}
            aria-activedescendant={shown.length ? `${list}-${at}` : undefined}
            aria-label="Cell identifier, layer or type"
            placeholder="L5E-09, basket, layer 4"
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setActive(0);
            }}
            onKeyDown={keys}
          />
        </div>
        <ul id={list} role="listbox" aria-label="Matches">
          {shown.map((e, i) => (
            <li key={e.label} id={`${list}-${i}`} role="option" aria-selected={i === at} onPointerMove={() => setActive(i)} onClick={() => choose(e)}>
              <i className={`dot ${e.sign > 0 ? 'excitatory' : 'inhibitory'}`} aria-hidden="true" />
              <span>{e.label}</span>
              <span className="detail">{e.detail}</span>
            </li>
          ))}
        </ul>
        <p className="finder-foot" role="status">
          {found.length === 0 ? 'No cell matches. Identifiers look like L4E-07.' : found.length > SHOWN ? `${found.length} matches, showing ${SHOWN}` : `${found.length} ${found.length === 1 ? 'match' : 'matches'}`}
        </p>
      </div>
    </div>
  );
}
