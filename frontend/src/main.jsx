import React from 'react';
import ReactDOM from 'react-dom/client';
import './i18n.js';
import App from './App.jsx';
import { DialogProvider } from './components/DialogProvider.jsx';
import { ErrorBoundary, NotFoundPage } from './components/ErrorPages.jsx';

// The app is a single page: any other address is "not found".
const isAppAddress = ['/', '/index.html'].includes(window.location.pathname);
import './index.css';

ReactDOM.createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <ErrorBoundary>
      {isAppAddress ? (
        <DialogProvider>
          <App />
        </DialogProvider>
      ) : (
        <NotFoundPage />
      )}
    </ErrorBoundary>
  </React.StrictMode>
);
