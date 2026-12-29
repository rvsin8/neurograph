'use client';

import { FIELD_TAU } from '../render/encode.ts';
import { CONDUCTION_VELOCITY, DYNAMICS, SYNAPSE, SYNAPTIC_LATENCY } from '../sim/cells.ts';

const RS = DYNAMICS.RS;

/** The brightness scale of a cell body, sampled from the function the shader uses. */
function VoltageScale() {
  const from = -70;
  const to = RS.vpeak;
  const at = (v: number): number => ((v - from) / (to - from)) * 100;
  const glow = (v: number): number => {
    const below = Math.min(1, Math.max(0, (v - RS.vr) / (RS.vt - RS.vr)));
    const above = Math.min(1, Math.max(0, (v - RS.vt) / (RS.vpeak - RS.vt)));
    return 0.075 * below * below + 1.5 * above;
  };
  const tone = (x: number): number => (x * (x * 2.51 + 0.03)) / (x * (x * 2.43 + 0.59) + 0.14);
  const srgb = (x: number): number => Math.round(255 * Math.min(1, x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055));
  const stops = Array.from({ length: 22 }, (_, i) => {
    const v = from + ((to - from) * i) / 21;
    // Lit tissue plus emission, tone mapped the way the scene is.
    const g = glow(v) * 1.25;
    const c = [0.088 + g, 0.118 + 0.31 * g, 0.146 + 0.044 * g].map((x) => srgb(tone(x)));
    return `rgb(${c.join(' ')}) ${at(v).toFixed(1)}%`;
  });
  return (
    <div className="voltage-scale" role="img" aria-label="Brightness of a cell body from rest at minus 60 millivolts to the peak of a spike at 35 millivolts">
      <span style={{ background: `linear-gradient(to right, ${stops.join(', ')})` }} />
      <ol>
        <li style={{ left: `${at(RS.vr)}%` }}>
          −60 mV
          <br />
          rest
        </li>
        <li style={{ left: `${at(RS.vt)}%` }}>
          −40
          <br />
          threshold
        </li>
        <li style={{ left: '100%' }}>
          +35
          <br />
          spike
        </li>
      </ol>
    </div>
  );
}

export function KeyPanel() {
  return (
    <div className="key">
      <p>Everything that glows is a number from the simulation. Tissue at rest is lit from outside and carries no data.</p>
      <h3>Reading the spikes</h3>
      <p>The arrows skip between recorded spike times. E and I count excitatory and inhibitory spikes across the whole circuit in the last 5 ms, including the current step. Several cells can fire at once.</p>
      <h3>Colour</h3>
      <ul className="legend legend-stack">
        <li>
          <i className="dot excitatory" />
          Excitatory cell, its axon and its contacts
        </li>
        <li>
          <i className="dot inhibitory" />
          Inhibitory cell, its axon and its contacts
        </li>
        <li>
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <circle cx="8" cy="8" r="6.2" fill="none" stroke="#ece8df" strokeWidth="1.2" />
          </svg>
          Current is being injected into this cell
        </li>
        <li>
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <circle cx="8" cy="8" r="6.6" fill="none" stroke="#ece8df" strokeWidth="1.6" strokeDasharray="5.2 5.17" strokeDashoffset="2.6" />
          </svg>
          The cell you selected
        </li>
        <li>
          <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
            <path d="M1 12C5 12 5 4 9 5s3 6 6 2" fill="none" stroke="#ffad57" strokeWidth="1.4" />
          </svg>
          Axons that link it to its partners, at rest
        </li>
      </ul>
      <h3>Cell bodies: membrane potential</h3>
      <VoltageScale />
      <p>A spike is over in about a millisecond. The halo at its source fades over 5 ms of simulated time. It stops when you pause.</p>
      <h3>Dendrites: the same potential</h3>
      <p>Each cell is one electrical compartment, so a dendrite glows with its cell body. Nothing travels along it in this model.</p>
      <h3>Axons: spikes in transit</h3>
      <svg className="key-figure" viewBox="0 0 280 34" aria-hidden="true">
        <defs>
          <linearGradient id="pulse">
            <stop offset="0" stopColor="#ffad57" stopOpacity="0" />
            <stop offset=".94" stopColor="#ffd9a0" />
            <stop offset="1" stopColor="#ffd9a0" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d="M2 17H278" stroke="#8d9896" strokeWidth="1" opacity=".7" />
        <path d="M74 17h64" stroke="url(#pulse)" strokeWidth="3.4" />
        {[176, 219, 262].map((x) => (
          <circle key={x} cx={x} cy="17" r="3" fill="#a39c90" />
        ))}
        <circle cx="48" cy="17" r="4.6" fill="#ffad57" />
      </svg>
      <p>A moving light is one spike, travelling at {CONDUCTION_VELOCITY / 1000} m/s along the axon as drawn.</p>
      <h3>Contacts: synaptic conductance</h3>
      <p>
        A contact lights when the model delivers the input to the target cell, {SYNAPTIC_LATENCY} ms after the spike reaches it. It fades as the conductance decays, over {SYNAPSE.tauE} ms for excitatory and {SYNAPSE.tauI} ms for inhibitory synapses. A weakened contact is smaller and dimmer.
      </p>
      <h3>Haze: local firing rate</h3>
      <p>The soft light around active groups is the density of recent spikes, smoothed over {FIELD_TAU} ms and 46 µm.</p>
      <h3>Drawn for orientation only</h3>
      <p>Spines, varicosities and surface texture are anatomical detail. They are not simulated and never light up on their own.</p>
    </div>
  );
}
