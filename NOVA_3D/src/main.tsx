import React from 'react';
import ReactDOM from 'react-dom/client';
import { Manager } from './core/manager';
import { App } from './ui/App';
import './styles.css';

const manager = new Manager();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App manager={manager} />
  </React.StrictMode>
);
