import React from 'react';
import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import './index.css';

class StartupErrorBoundary extends React.Component<React.PropsWithChildren, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo) {
    console.error('[EduSwatt] Erreur React au démarrage', error, info.componentStack);
  }

  render() {
    if (this.state.error) {
      return (
        <main style={{ minHeight: '100vh', display: 'grid', placeItems: 'center', padding: 24, background: '#0b1120', color: '#e5e7eb', fontFamily: 'Segoe UI, Arial, sans-serif' }}>
          <section style={{ maxWidth: 720, padding: 32, borderRadius: 16, background: '#172033', border: '1px solid #334155' }}>
            <h1 style={{ color: '#fca5a5' }}>EduSwatt Studio a rencontré une erreur</h1>
            <p>L'interface n'a pas pu être affichée correctement. Fermez puis relancez le logiciel.</p>
            <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', color: '#cbd5e1' }}>{this.state.error.message}</pre>
            <button onClick={() => window.location.reload()} style={{ padding: '11px 16px', border: 0, borderRadius: 8, background: '#2563eb', color: 'white', cursor: 'pointer' }}>Recharger l'application</button>
          </section>
        </main>
      );
    }
    return this.props.children;
  }
}

const rootElement = document.getElementById('root');
if (!rootElement) {
  throw new Error('Élément racine #root introuvable dans index.html.');
}

createRoot(rootElement).render(
  <React.StrictMode>
    <StartupErrorBoundary>
      <App />
    </StartupErrorBoundary>
  </React.StrictMode>
);
