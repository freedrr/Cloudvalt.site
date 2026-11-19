import React from 'react';
import ReactDOM from 'react-dom/client';
import CloudvaltApp from './app/page';
import SharedMediaPage from './components/shared-media-page';
import './app/globals.css';

const shareMatch = window.location.pathname.match(/^\/share\/([A-Za-z0-9_-]{43})\/?$/);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {shareMatch ? <SharedMediaPage shareId={shareMatch[1]} /> : <CloudvaltApp />}
  </React.StrictMode>
);
