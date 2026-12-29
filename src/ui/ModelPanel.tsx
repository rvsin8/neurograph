'use client';

import engine from '../../research/results/network.json';
import { SLICE, SYNAPSE, SYNAPTIC_LATENCY } from '../sim/cells.ts';
import { DT } from '../sim/circuit/build.ts';
import { useLab } from '../state/store.ts';
import { Disclosure } from './controls.tsx';
import { num, thousands } from './format.ts';
import { Validation } from './Validation.tsx';
import { Inspector } from './heldout/Inspector.tsx';
import { Research } from './Research.tsx';
import { EvidenceConsole } from './EvidenceConsole.tsx';

export function ModelPanel() {
  const circuit = useLab((s) => s.assets?.circuit);
  return (
    <div className="model">
      <p>
        A block of model cortex {SLICE.width} µm wide, {SLICE.depth} µm deep and {SLICE.thickness} µm thick
        {circuit && (
          <>
            , with {circuit.cells.length} neurons, {thousands(circuit.connections.length)} connections and {thousands(circuit.synapses.count)} synaptic contacts
          </>
        )}
        . All of them are simulated.
      </p>
      <EvidenceConsole />
      <Inspector />
      <p><a href="./transfer.html" target="_blank" rel="noreferrer">Stimulus transfer · inspect the fresh donor study</a></p>
      <p><a href="./fidelity.html" target="_blank" rel="noreferrer">Earlier donor study · inspect 76 sweeps and the count limit</a></p>
      <h3>Neurons</h3>
      <p>Izhikevich’s 2007 model, with four cell types. The equations below describe regular spiking and intrinsically bursting cells. Fast-spiking cells have a cubic recovery target above −55 mV. Low-threshold cells have recovery-dependent cutoffs and resets.</p>
      <div className="equation" role="math" aria-label="C times dv dt equals k times v minus v r, times v minus v t, minus u, plus I. du dt equals a times b times v minus v r, minus u. When v reaches v peak, v becomes c and u increases by d.">
        <p>
          <i>C v</i>̇ = <i>k</i> (<i>v</i> − <i>v</i>
          <sub>r</sub>) (<i>v</i> − <i>v</i>
          <sub>t</sub>) − <i>u</i> + <i>I</i>
        </p>
        <p>
          <i>u</i>̇ = <i>a</i> [<i>b</i> (<i>v</i> − <i>v</i>
          <sub>r</sub>) − <i>u</i>]
        </p>
        <p>
          at <i>v</i> = <i>v</i>
          <sub>peak</sub>: set <i>v</i> to <i>c</i>, add <i>d</i> to <i>u</i>
        </p>
      </div>
      <h3>Synapses</h3>
      <div className="equation" role="math" aria-label="I equals g E times E E minus v, plus g I times E I minus v, plus injected current">
        <p>
          <i>I</i> = <i>g</i>
          <sub>E</sub> (<i>E</i>
          <sub>E</sub> − <i>v</i>) + <i>g</i>
          <sub>I</sub> (<i>E</i>
          <sub>I</sub> − <i>v</i>) + <i>I</i>
          <sub>inj</sub>
        </p>
      </div>
      <p>
        Conductances jump when a spike arrives and decay exponentially. Excitation reverses at {SYNAPSE.eE} mV and inhibition at −{Math.abs(SYNAPSE.eI)} mV. The delay of each contact is the length of axon that leads to it divided by conduction velocity, plus {SYNAPTIC_LATENCY} ms for release.
      </p>
      <h3>Control circuit</h3>
      <p>Two copies run side by side with identical background noise. Only one receives your changes. Until you make one, they match exactly, so any later difference was caused by it.</p>
      <Validation />
      <Research />
      <h3>What this cannot tell you</h3>
      <ul className="plain">
        <li>It is not a reconstruction. Shapes are grown by rule, and wiring follows design values inspired by cortical anatomy, not measured counts.</li>
        <li>With {circuit?.cells.length ?? 94} cells standing in for thousands, single connections are stronger than real ones.</li>
        <li>Each neuron is one compartment. Where a synapse sits changes its timing, not its effect on the cell body.</li>
        <li>Synapses do not learn, tire or facilitate, and only fast AMPA and GABA-A currents are included.</li>
        <li>Input from the rest of the brain is random background, not recorded activity.</li>
      </ul>
      <Disclosure title="Numerical method">
        <p>
          Events fall on a fixed {DT} ms grid, and each cell is integrated between them with a second-order scheme that takes smaller steps during a spike. Animation frames only decide how many steps to compute, so results do not depend on frame rate. Elementary functions are implemented in the project, to reduce variation across browsers.
        </p>
        <p>
          The engine was checked against Brian2, an established simulator. For disconnected cells with matched background events, at least {num(100 * Math.min(...Object.values(engine.unconnected).map((q) => q.matched)), 1)}% of spikes match within 1 ms. Four of seven fast-spiking current levels produced one extra spike in a second.
        </p>
      </Disclosure>
      <Disclosure title="Keyboard">
        <dl className="keys">
          {[
            ['Space', 'Play or pause'],
            ['.', `Advance one ${DT} ms step`],
            ['Left, right', 'Scrub by 1 ms'],
            ['R', 'Return to time zero'],
            ['/', 'Find a cell'],
            ['F', 'Move to the selection'],
            ['0', 'Show the whole slice'],
            ['Esc', 'Close panel or clear selection'],
          ].map(([k, what]) => (
            <div key={k}>
              <dt>
                <kbd>{k}</kbd>
              </dt>
              <dd>{what}</dd>
            </div>
          ))}
        </dl>
      </Disclosure>
    </div>
  );
}
