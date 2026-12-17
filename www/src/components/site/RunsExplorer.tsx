import { useState } from 'react';
import { SegmentedControl, SegmentedControlItem } from '@ui-sdk/react/segmented-control';
import { RunList, type RunRow } from './RunList';

interface Props {
  runs: RunRow[];
  entries: { id: string; label: string }[];
}

/** Starts on the failed runs, which is also what a browser without JavaScript shows. */
export default function RunsExplorer({ runs, entries }: Props) {
  const [entry, setEntry] = useState('all');
  const [result, setResult] = useState('failed');
  const shown = runs.filter((r) => (entry === 'all' || r.entry === entry) && (result === 'all' || !r.pass));

  return (
    <div className="explorer">
      <div className="explorer-filters">
        <div>
          <span className="label" id="filter-result">Result</span>
          <SegmentedControl value={result} onValueChange={(v) => v && setResult(v)} className="eu-seg" aria-labelledby="filter-result">
            <SegmentedControlItem value="failed" className="eu-seg-item">Failed</SegmentedControlItem>
            <SegmentedControlItem value="all" className="eu-seg-item">All</SegmentedControlItem>
          </SegmentedControl>
        </div>
        <div>
          <span className="label" id="filter-entry">Model</span>
          <SegmentedControl value={entry} onValueChange={(v) => v && setEntry(v)} className="eu-seg" aria-labelledby="filter-entry">
            <SegmentedControlItem value="all" className="eu-seg-item">All</SegmentedControlItem>
            {entries.map((e) => (
              <SegmentedControlItem key={e.id} value={e.id} className="eu-seg-item">{e.label}</SegmentedControlItem>
            ))}
          </SegmentedControl>
        </div>
      </div>
      <p className="small" role="status">Showing {shown.length} of {runs.length} runs.</p>
      {shown.length ? <RunList runs={shown} /> : <p>No failed runs for this model.</p>}
    </div>
  );
}
