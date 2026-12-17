import { Tabs, TabsList, TabsPanel, TabsTab } from '@ui-sdk/react/tabs';

export interface ModelTab {
  id: string;
  label: string;
  columns: string[];
  note?: string;
}

export interface ModelRow {
  label: string;
  model: string;
  reference: boolean;
  /** tab id to one formatted cell per column */
  cells: Record<string, string[]>;
}

/** The per-model numbers, split over EVA-UI tabs so no table has to scroll sideways. */
export default function ModelTabs({ tabs, rows }: { tabs: ModelTab[]; rows: ModelRow[] }) {
  return (
    <Tabs defaultValue={tabs[0].id} className="eu-tabs model-tabs">
      <TabsList className="eu-tablist" aria-label="Numbers by model">
        {tabs.map((t, i) => (
          <TabsTab key={t.id} value={t.id} className="eu-tab">
            <span aria-hidden="true">{String(i + 1).padStart(2, '0')} </span>
            {t.label}
          </TabsTab>
        ))}
      </TabsList>
      {tabs.map((t) => (
        <TabsPanel key={t.id} value={t.id} className="eu-tabpanel">
          <table className="eu-table">
            <thead>
              <tr>
                <th scope="col">Model</th>
                {t.columns.map((c) => <th key={c} scope="col" className="r">{c}</th>)}
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.model}>
                  <th scope="row">
                    {r.label}
                    <span className="small num">{r.model}{r.reference && ' (reference)'}</span>
                  </th>
                  {r.cells[t.id].map((c, i) => <td key={i} className="r">{c}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
          {t.note && <p className="small">{t.note}</p>}
        </TabsPanel>
      ))}
    </Tabs>
  );
}
