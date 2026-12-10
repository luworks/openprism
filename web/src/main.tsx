import { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import logo from '../../assets/openprism.png';
import { TailnetChord } from './TailnetChord';
import { fromDatabase, getHealth, getNetwork } from './data';
import { featuredNode } from './example';
import { buildModel } from './tailnetModel';
import { useDemoQuery } from './useDemoQuery';
import { ActivityView, DemoError, UsageView } from './views';
import './theme.css';

const tabs = {
  network: { label: 'Network', title: 'See how your network connects.', description: 'Explore direct and relayed paths between devices.' },
  activity: { label: 'Activity', title: 'Follow activity across devices.', description: 'Find agent sessions, browser visits, and network events in one timeline.' },
  usage: { label: 'Agent usage', title: 'Understand your agent usage.', description: 'Compare request volume, daily tokens, and cache hits across devices.' },
} as const;

type Tab = keyof typeof tabs;
const getTab = (): Tab => {
  const hash = window.location.hash;
  return hash === '#activity' ? 'activity' : hash === '#usage' ? 'usage' : 'network';
};

function NetworkView() {
  const [selection, setSelection] = useState<string | null>(featuredNode);
  const { data, error, retry } = useDemoQuery(getNetwork);
  const model = useMemo(() => data && buildModel(data), [data]);
  if (error) return <DemoError retry={retry} />;
  if (!model) return <p className="demo-status" role="status">Loading network…</p>;
  return <TailnetChord model={model} sel={selection} onSelect={setSelection} />;
}

function App() {
  const [tab, setTab] = useState(getTab);
  const { data } = useDemoQuery(getHealth);
  useEffect(() => {
    const onHashChange = () => setTab(getTab());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  return (
    <main className="page">
      <nav className="nav" aria-label="OpenPrism">
        <a className="brand" href="./"><img src={logo} alt="" width="42" height="42" />OpenPrism</a>
        <div className="nav-links">
          <a href="https://github.com/luworks/openprism#docker-demo">Quick start</a>
          <a href="https://github.com/luworks/openprism">GitHub ↗</a>
        </div>
      </nav>
      <header className="intro">
        <h1>{tabs[tab].title}</h1>
        <p>{tabs[tab].description}</p>
        <p className="example-label"><span aria-hidden="true" />Synthetic demo{data ? ` · ${data.database === 'sqlite' ? 'SQLite' : 'Postgres'}` : fromDatabase ? '' : ' · Browser preview'}</p>
      </header>
      <nav className="demo-tabs" aria-label="Demo views">
        {Object.entries(tabs).map(([key, { label }]) =>
          <a key={key} href={`#${key}`} aria-current={tab === key ? 'page' : undefined}>{label}</a>
        )}
      </nav>
      {tab === 'network' ? <NetworkView /> : tab === 'activity' ? <ActivityView /> : <UsageView />}
    </main>
  );
}

const root = document.getElementById('root');
if (root) createRoot(root).render(<App />);
