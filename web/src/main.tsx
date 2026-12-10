import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import logo from '../../assets/openprism.png';
import { TailnetChord } from './TailnetChord';
import { example, featuredNode } from './example';
import { buildModel } from './tailnetModel';
import './theme.css';

const model = buildModel(example);

function App() {
  const [selection, setSelection] = useState<string | null>(featuredNode);

  return (
    <main className="page">
      <nav className="nav" aria-label="OpenPrism">
        <a className="brand" href="./"><img src={logo} alt="" width="42" height="42" />OpenPrism</a>
        <div className="nav-links">
          <a href="https://github.com/luworks/openprism/releases">Install</a>
          <a href="https://github.com/luworks/openprism">GitHub ↗</a>
        </div>
      </nav>
      <header className="intro">
        <h1>See how your network connects.</h1>
        <p>Explore paths and traffic between devices in an interactive mesh.</p>
        <p className="example-label"><span aria-hidden="true" />Synthetic network demo</p>
      </header>
      <TailnetChord model={model} sel={selection} onSelect={setSelection} />
    </main>
  );
}

const root = document.getElementById('root');
if (root) createRoot(root).render(<App />);
