import { expect, describe, it } from 'vitest';
import report from '../../research/pilot/results/report.json';
import ledger from '../../research/audits/ng-allen/events/ledger.json';
import { evidenceRows, evidenceScale, lossParts, METRICS, type EvidenceMetric } from '../../src/ui/evidence-model.ts';

describe('frozen evidence console',()=>{
  it('shows the exact original estimates and donor intervals, without reweighting',()=>{
    for(const metric of Object.keys(METRICS) as EvidenceMetric[]){
      const aggregate=evidenceRows(report.primary,metric,null);
      for(const row of aggregate){
        expect(row.value).toBe(report.primary.summaries[row.key][metric].mean);
        expect(row.interval).toEqual(report.primary.summaries[row.key][metric].ci);
      }
      for(const donor of report.primary.donors){
        for(const row of evidenceRows(report.primary,metric,donor.donor)){
          expect(row.value).toBe(donor.arms[row.key][metric]);
          expect(row.interval).toBeNull();
        }
      }
      expect(evidenceScale(aggregate.flatMap(r=>[r.value,...(r.interval??[])]),metric)).toBeGreaterThan(0);
    }
    expect(evidenceRows(report.primary,'loss',-1)).toEqual([]);
  });
  it('preserves the scoring formula, original failed verdict and exact audit counts',()=>{
    expect(report.primary.superiority).toBe(false);
    expect(report.primary.commands+report.secondary.commands).toBe(76);
    for(const row of lossParts(report.primary)){
      expect(row.voltage+row.weightedCount).toBeCloseTo(row.combined,12);
    }
    expect(ledger.primary.perDonor.reduce((sum,row)=>sum+row.recorded,0)).toBe(919);
    expect(ledger.primary.perDonor.reduce((sum,row)=>sum+row.lif,0)).toBe(54);
    expect(ledger.primary.matched5ms).toBe(15);
    expect(ledger.primary.perDonor.map(row=>row.donor).sort()).toEqual(report.primary.donors.map(row=>row.donor).sort());
    expect(ledger.verified.recordedReextraction).toBe(false);
  });
});
